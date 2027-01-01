//! `coach.db`: análisis de partidas, explicaciones ya hechas y cola de repaso.

mod study;

use std::{
    path::Path,
    sync::{Mutex, MutexGuard},
};

use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{de::DeserializeOwned, Serialize};
use shakmaty::{fen::Fen, CastlingMode, EnPassantMode};

use crate::{
    CoachError, EngineLine, ExplainRequest, Explanation, Fact, GameReview, Language, Level,
    Mistake, ReviewSummary, StoredExplanation, Verdict,
};

/// Hay que subirla cuando cambien las reglas o las frases: las explicaciones
/// guardadas con otra versión se dejan de usar, pero no se borran.
const RULES_VERSION: u32 = 2;

/// Hay que subirla cuando el análisis de partidas añada algo que merezca
/// repetir los guardados.
const REVIEW_VERSION: u32 = 2;

/// Cada paso lleva la base de una versión a la siguiente. Los publicados no se
/// editan: los cambios de esquema se añaden al final.
const MIGRATIONS: [&str; 4] = [
    include_str!("schema.sql"),
    "ALTER TABLE game_review ADD COLUMN review_version INTEGER NOT NULL DEFAULT 1;",
    include_str!("study.sql"),
    "CREATE TABLE reading (book TEXT PRIMARY KEY, status TEXT, notes TEXT NOT NULL) STRICT;",
];

mod reading;

pub struct Store {
    connection: Mutex<Connection>,
}

/// Análisis guardado de una jugada, suficiente para redactar su explicación en
/// cualquier idioma y nivel sin volver a llamar al motor.
#[derive(Debug, Clone, PartialEq)]
pub struct StoredAnalysis {
    pub verdict: Verdict,
    pub lines: Vec<EngineLine>,
    pub facts: Vec<Fact>,
}

impl Store {
    pub fn open(path: &Path) -> Result<Self, CoachError> {
        Self::new(Connection::open(path)?)
    }

    fn new(mut connection: Connection) -> Result<Self, CoachError> {
        connection.pragma_update(None, "foreign_keys", true)?;
        let version: u32 = connection.pragma_query_value(None, "user_version", |r| r.get(0))?;
        let pending = MIGRATIONS
            .get(version as usize..)
            .ok_or(CoachError::NewerDatabase(version))?;
        let transaction = connection.transaction()?;
        for migration in pending {
            transaction.execute_batch(migration)?;
        }
        transaction.pragma_update(None, "user_version", MIGRATIONS.len() as u32)?;
        transaction.commit()?;
        Ok(Self {
            connection: Mutex::new(connection),
        })
    }

    fn connection(&self) -> MutexGuard<'_, Connection> {
        // Si otro hilo falló a medias, su transacción ya se ha deshecho.
        self.connection.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn find_explanation(
        &self,
        request: &ExplainRequest,
    ) -> Result<Option<StoredExplanation>, CoachError> {
        let (fen, uci) = position_key(request)?;
        let row = self
            .connection()
            .query_row(
                "SELECT id, explanation, reason_found, doubtful FROM explanation
                 WHERE fen = ?1 AND move = ?2 AND level = ?3 AND language = ?4
                   AND rules_version = ?5",
                params![
                    fen,
                    uci,
                    name(&request.level)?,
                    name(&request.language)?,
                    RULES_VERSION
                ],
                |r| Ok((r.get(0)?, r.get::<_, String>(1)?, r.get(2)?, r.get(3)?)),
            )
            .optional()?;
        row.map(|(id, explanation, reason_found, doubtful)| {
            Ok(StoredExplanation {
                id,
                explanation: serde_json::from_str(&explanation)?,
                reason_found,
                doubtful,
            })
        })
        .transpose()
    }

    /// Guarda una explicación. Las que no encuentran motivo quedan apuntadas
    /// con `reason_found` a 0, para mejorar las reglas.
    pub fn save_explanation(
        &self,
        explanation: &Explanation,
    ) -> Result<StoredExplanation, CoachError> {
        let request = &explanation.request;
        let (fen, uci) = position_key(request)?;
        let reason_found = !explanation.sentences.is_empty();
        // Dos consultas iguales a la vez guardan lo mismo: vale la última, y se
        // respeta la marca de dudosa.
        let (id, doubtful) = self.connection().query_row(
            "INSERT INTO explanation
               (fen, move, level, language, rules_version, explanation, reason_found, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, strftime('%Y-%m-%dT%H:%M:%SZ'))
             ON CONFLICT (fen, move, level, language, rules_version) DO UPDATE SET
               explanation = excluded.explanation, reason_found = excluded.reason_found
             RETURNING id, doubtful",
            params![
                fen,
                uci,
                name(&request.level)?,
                name(&request.language)?,
                RULES_VERSION,
                serde_json::to_string(explanation)?,
                reason_found
            ],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;
        Ok(StoredExplanation {
            id,
            explanation: explanation.clone(),
            reason_found,
            doubtful,
        })
    }

    /// Pone o quita la marca de texto dudoso.
    pub fn flag_explanation(&self, id: u32, doubtful: bool) -> Result<(), CoachError> {
        let changed = self.connection().execute(
            "UPDATE explanation SET doubtful = ?2 WHERE id = ?1",
            params![id, doubtful],
        )?;
        if changed == 0 {
            return Err(rusqlite::Error::QueryReturnedNoRows.into());
        }
        Ok(())
    }

    /// Guarda el análisis de una partida. Si ya había uno, lo sustituye.
    pub fn save_review(&self, review: &GameReview) -> Result<(), CoachError> {
        let mut connection = self.connection();
        let transaction = connection.transaction()?;
        transaction.execute("DELETE FROM game_review WHERE key = ?1", [&review.key])?;
        transaction.execute(
            "INSERT INTO game_review
               (key, player, opening, assisted, engine, moves, rules_version,
                review_version, reviewed_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, strftime('%Y-%m-%dT%H:%M:%SZ'))",
            params![
                review.key,
                name(&review.player)?,
                review.opening,
                review.assisted,
                review.engine,
                serde_json::to_string(&review.moves)?,
                RULES_VERSION,
                REVIEW_VERSION
            ],
        )?;
        for mistake in &review.mistakes {
            let (fen, uci) = position_key(&ExplainRequest {
                fen: mistake.fen.clone(),
                uci: mistake.uci.clone(),
                level: Level::Beginner,
                language: Language::Es,
            })?;
            transaction.execute(
                "INSERT INTO mistake
                   (game_key, ply, fen, move, grade, win_chance_best, win_chance_played,
                    phase, clock, missed_opportunity, moment, lines, facts)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
                params![
                    review.key,
                    mistake.ply,
                    fen,
                    uci,
                    name(&mistake.verdict.grade)?,
                    mistake.verdict.win_chance_best,
                    mistake.verdict.win_chance_played,
                    name(&mistake.phase)?,
                    mistake.clock,
                    mistake.missed_opportunity,
                    mistake.moment,
                    serde_json::to_string(&mistake.lines)?,
                    serde_json::to_string(&mistake.facts)?
                ],
            )?;
        }
        transaction.commit()?;
        Ok(())
    }

    pub fn find_review(&self, key: &str) -> Result<Option<GameReview>, CoachError> {
        let connection = self.connection();
        let row = connection
            .query_row(
                "SELECT player, opening, assisted, engine, moves FROM game_review WHERE key = ?1",
                [key],
                |r| {
                    Ok((
                        r.get::<_, String>(0)?,
                        r.get(1)?,
                        r.get(2)?,
                        r.get(3)?,
                        r.get::<_, String>(4)?,
                    ))
                },
            )
            .optional()?;
        let Some((player, opening, assisted, engine, moves)) = row else {
            return Ok(None);
        };
        let mut statement = connection.prepare(
            "SELECT grade, win_chance_best, win_chance_played, lines, facts,
                    ply, fen, move, phase, clock, missed_opportunity, moment
             FROM mistake WHERE game_key = ?1 ORDER BY ply",
        )?;
        let mut rows = statement.query([key])?;
        let mut mistakes = Vec::new();
        while let Some(row) = rows.next()? {
            let analysis = read_analysis(row)?;
            mistakes.push(Mistake {
                ply: row.get(5)?,
                fen: row.get(6)?,
                uci: row.get(7)?,
                verdict: analysis.verdict,
                phase: from_name(row.get(8)?)?,
                clock: row.get(9)?,
                missed_opportunity: row.get(10)?,
                moment: row.get(11)?,
                lines: analysis.lines,
                facts: analysis.facts,
            });
        }
        Ok(Some(GameReview {
            key: key.to_owned(),
            player: from_name(player)?,
            opening,
            assisted,
            engine,
            moves: serde_json::from_str(&moves)?,
            mistakes,
        }))
    }

    pub fn reviewed_games(&self) -> Result<Vec<ReviewSummary>, CoachError> {
        let connection = self.connection();
        let mut statement = connection.prepare(
            "SELECT key, reviewed_at, assisted, count(ply), coalesce(sum(moment), 0),
                    review_version < ?1, opening
             FROM game_review LEFT JOIN mistake ON game_key = key
             GROUP BY key ORDER BY reviewed_at DESC, key",
        )?;
        let rows = statement.query_map([REVIEW_VERSION], |r| {
            Ok(ReviewSummary {
                key: r.get(0)?,
                reviewed_at: r.get(1)?,
                assisted: r.get(2)?,
                mistakes: r.get(3)?,
                moments: r.get(4)?,
                outdated: r.get(5)?,
                opening: r.get(6)?,
            })
        })?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    /// Busca la jugada entre los fallos ya analizados a fondo, que son los que
    /// tienen hechos.
    pub fn find_analysis(
        &self,
        request: &ExplainRequest,
    ) -> Result<Option<StoredAnalysis>, CoachError> {
        let (fen, uci) = position_key(request)?;
        let connection = self.connection();
        let mut statement = connection.prepare(
            "SELECT grade, win_chance_best, win_chance_played, lines, facts
             FROM mistake JOIN game_review ON key = game_key
             WHERE fen = ?1 AND move = ?2 AND facts <> '[]' AND rules_version = ?3
             ORDER BY reviewed_at DESC LIMIT 1",
        )?;
        let mut rows = statement.query(params![fen, uci, RULES_VERSION])?;
        rows.next()?.map(read_analysis).transpose()
    }
}

/// Lee las cinco primeras columnas: calificación, probabilidades, líneas y hechos.
fn read_analysis(row: &Row) -> Result<StoredAnalysis, CoachError> {
    Ok(StoredAnalysis {
        verdict: Verdict {
            grade: from_name(row.get(0)?)?,
            win_chance_best: row.get(1)?,
            win_chance_played: row.get(2)?,
        },
        lines: serde_json::from_str(&row.get::<_, String>(3)?)?,
        facts: serde_json::from_str(&row.get::<_, String>(4)?)?,
    })
}

/// FEN y jugada en su forma canónica. El FEN conserva el número de jugada,
/// porque aparece en los textos.
fn position_key(request: &ExplainRequest) -> Result<(String, String), CoachError> {
    let (position, played) = request.parse()?;
    Ok((
        Fen::from_position(&position, EnPassantMode::Legal).to_string(),
        played.to_uci(CastlingMode::Standard).to_string(),
    ))
}

/// Nombre de una variante sin datos, igual que en el contrato.
fn name(value: &impl Serialize) -> Result<String, CoachError> {
    Ok(serde_json::from_value(serde_json::to_value(value)?)?)
}

fn from_name<T: DeserializeOwned>(name: String) -> Result<T, CoachError> {
    Ok(serde_json::from_value(name.into())?)
}

#[cfg(test)]
mod tests;
