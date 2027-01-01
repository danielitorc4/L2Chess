//! Análisis de una partida: una pasada rápida por todas las posiciones y otra
//! profunda solo donde el jugador pudo equivocarse.

use std::{cmp::Ordering, time::Duration};

use shakmaty::{
    fen::Fen, uci::UciMove, CastlingMode, Chess, EnPassantMode, Move, Outcome, Position,
};
use shakmaty_syzygy::Tablebase;

use crate::{
    engine::{Analysis, Engine, SearchLimit},
    explain::judge,
    highlight::{highlight, is_candidate, still_deserved},
    Coach, CoachError, GamePhase, GameReview, GameToReview, Grade, Mistake, ReviewedMove, Score,
    Side, Verdict,
};

const FAST: SearchLimit = SearchLimit::Time(Duration::from_millis(300));
/// Son dos búsquedas si la jugada no está entre las mejores: 5 s como mucho.
const DEEP: SearchLimit = SearchLimit::Time(Duration::from_millis(2500));

/// Para comparar las dos mejores jugadas de las que pueden destacar.
const PAIR: SearchLimit = SearchLimit::Time(Duration::from_millis(600));

/// Caída de la pasada rápida que merece una segunda mirada. Es menor que la de
/// una imprecisión porque esa pasada se equivoca en algunos puntos.
const DEEP_FROM: f32 = 3.0;

/// Lo que regala un rival que falla: el mismo umbral que un error.
const OPPORTUNITY: f32 = 10.0;

const MAX_MOMENTS: usize = 5;

impl Coach {
    /// Analiza una partida terminada. Tarda alrededor de un minuto.
    pub async fn review(&self, game: &GameToReview) -> Result<GameReview, CoachError> {
        self.review_with(game, FAST, DEEP, PAIR).await
    }

    /// Como [`Coach::review`], con otros límites. Sirve para que las pruebas
    /// con motor se puedan repetir.
    pub async fn review_with(
        &self,
        game: &GameToReview,
        fast: SearchLimit,
        deep: SearchLimit,
        pair: SearchLimit,
    ) -> Result<GameReview, CoachError> {
        let played = Played::replay(game)?;
        let mut engine = Engine::start(&self.engine).await?;

        let mut evaluations = Vec::with_capacity(played.positions.len());
        for ply in 0..played.positions.len() {
            evaluations.push(match played.final_score(ply) {
                Some(score) => Evaluation { score, best: None },
                None => {
                    let line = engine
                        .search(&played.uci_position(ply), 1, None, fast)
                        .await?
                        .swap_remove(0);
                    Evaluation {
                        score: line.score,
                        best: line.moves.into_iter().next(),
                    }
                }
            });
        }
        let mut review = GameReview {
            key: game.key.clone(),
            player: game.player,
            opening: game.opening.clone(),
            assisted: game.assisted,
            engine: engine.name.clone(),
            moves: compare(&played.uci, &evaluations),
            mistakes: vec![],
        };

        for ply in 0..review.moves.len() {
            let position = &played.positions[ply];
            if Side::from(position.turn()) != game.player
                || !is_suspicious(&review.moves[ply].verdict)
            {
                continue;
            }
            let analysis = engine
                .analyze(&played.uci_position(ply), played.moves[ply], deep)
                .await?;
            adopt(
                &mut review,
                game,
                ply,
                position,
                analysis,
                self.tables.as_ref(),
            )?;
        }

        for ply in 0..review.moves.len() {
            let (position, mv) = (&played.positions[ply], played.moves[ply]);
            let previous = ply.checked_sub(1).map(|ply| &played.moves[ply]);
            if is_candidate(position, previous, mv, &review.moves[ply].verdict) {
                let lines = engine
                    .search(&played.uci_position(ply), 2, None, pair)
                    .await?;
                review.moves[ply].highlight = highlight(position, mv, &played.uci[ply], &lines);
            }
        }

        Ok(review)
    }
}

/// Cambia lo que el análisis dice de la jugada `ply` por lo que dice `analysis`,
/// que es una búsqueda más profunda: su clase, su evaluación y, si es del
/// usuario, su sitio entre los fallos.
pub(crate) fn adopt(
    review: &mut GameReview,
    game: &GameToReview,
    ply: usize,
    position: &Chess,
    analysis: Analysis,
    tables: Option<&Tablebase<Chess>>,
) -> Result<(), CoachError> {
    let (verdict, _, facts) = judge(&analysis, position, tables)?;
    let best = usize::from(!analysis.played_is_best);
    let reviewed = &mut review.moves[ply];
    if let Some(line) = analysis.lines.get(best) {
        reviewed.best = line.moves[0].clone();
    }
    reviewed.score = analysis.lines[0].score;
    reviewed.highlight = reviewed.highlight.filter(|h| still_deserved(*h, &verdict));
    reviewed.verdict = verdict.clone();
    if Side::from(position.turn()) != review.player {
        return Ok(());
    }

    let uci = reviewed.uci.clone();
    review.mistakes.retain(|m| usize::from(m.ply) != ply);
    if !matches!(verdict.grade, Grade::Best | Grade::Good) {
        review.mistakes.push(Mistake {
            ply: ply as u16,
            fen: Fen::from_position(position, EnPassantMode::Legal).to_string(),
            uci,
            phase: phase(game, ply),
            clock: game.clocks.get(ply).copied().flatten(),
            missed_opportunity: ply > 0
                && is_missed_opportunity(&review.moves[ply - 1].verdict, &verdict),
            verdict,
            moment: false,
            lines: analysis.lines,
            facts,
        });
        review.mistakes.sort_by_key(|m| m.ply);
    }
    mark_moments(&mut review.mistakes);
    Ok(())
}

/// Las posiciones de la partida antes de cada jugada.
pub(crate) fn positions(game: &GameToReview) -> Result<Vec<Chess>, CoachError> {
    let mut positions = Played::replay(game)?.positions;
    positions.pop();
    Ok(positions)
}

/// La partida reproducida. `positions[n]` es la posición tras `n` jugadas.
struct Played {
    start: String,
    positions: Vec<Chess>,
    moves: Vec<Move>,
    /// En UCI estándar: la app también escribe el enroque como `e1h1`, que el
    /// motor no entiende.
    uci: Vec<String>,
}

impl Played {
    fn replay(game: &GameToReview) -> Result<Self, CoachError> {
        let invalid = |e: String| CoachError::InvalidPosition(e);
        let mut position: Chess = match &game.initial_fen {
            Some(fen) => fen
                .parse::<Fen>()
                .map_err(|e| invalid(e.to_string()))?
                .into_position(CastlingMode::Standard)
                .map_err(|e| invalid(e.to_string()))?,
            None => Chess::default(),
        };
        let start = Fen::from_position(&position, EnPassantMode::Legal).to_string();
        let mut positions = vec![position.clone()];
        let mut moves = Vec::with_capacity(game.moves.len());
        let mut normalized = Vec::with_capacity(game.moves.len());
        for uci in &game.moves {
            let mv = uci
                .parse::<UciMove>()
                .ok()
                .and_then(|uci| uci.to_move(&position).ok())
                .ok_or_else(|| CoachError::IllegalMove(uci.clone()))?;
            position.play_unchecked(mv);
            positions.push(position.clone());
            moves.push(mv);
            normalized.push(mv.to_uci(CastlingMode::Standard).to_string());
        }
        Ok(Self {
            start,
            positions,
            moves,
            uci: normalized,
        })
    }

    fn uci_position(&self, ply: usize) -> String {
        if ply == 0 {
            return self.start.clone();
        }
        format!("{} moves {}", self.start, self.uci[..ply].join(" "))
    }

    /// Evaluación, para quien tendría que mover, si la partida acaba ahí por las
    /// reglas. La repetición y las 50 jugadas solo cuentan en la última
    /// posición: antes, nadie reclamó las tablas.
    fn final_score(&self, ply: usize) -> Option<Score> {
        let position = &self.positions[ply];
        match position.outcome() {
            Outcome::Known(shakmaty::KnownOutcome::Decisive { .. }) => return Some(Score::Mate(0)),
            Outcome::Known(shakmaty::KnownOutcome::Draw) => return Some(Score::Cp(0)),
            Outcome::Unknown => {}
        }
        let is_last = ply + 1 == self.positions.len();
        // `Chess` no compara los contadores de jugadas, solo la posición.
        let repeated = || self.positions.iter().filter(|p| *p == position).count() >= 3;
        (is_last && (position.halfmoves() >= 100 || repeated())).then_some(Score::Cp(0))
    }
}

/// Lo que dice la pasada rápida de una posición, para quien mueve en ella.
struct Evaluation {
    score: Score,
    /// Nula si la partida ha terminado.
    best: Option<String>,
}

/// Califica cada jugada comparando la posición anterior con la siguiente.
fn compare(moves: &[String], evaluations: &[Evaluation]) -> Vec<ReviewedMove> {
    moves
        .iter()
        .zip(evaluations.windows(2))
        .enumerate()
        .map(|(ply, (uci, pair))| {
            let score = after_move(pair[1].score);
            let best = pair[0].best.clone().unwrap_or_else(|| uci.clone());
            let played_is_best = best == *uci;
            // Si es la misma jugada, la posición siguiente la evalúa mejor.
            let best_score = if played_is_best { score } else { pair[0].score };
            ReviewedMove {
                ply: ply as u16,
                uci: uci.clone(),
                best,
                verdict: Verdict::new(best_score, score, played_is_best),
                score,
                highlight: None,
            }
        })
        .collect()
}

/// Pasa la evaluación del rival, que mueve ahora, a la de quien acaba de mover.
/// Un mate a favor cuenta la jugada recién hecha, como en `lines`.
fn after_move(reply: Score) -> Score {
    match reply {
        Score::Cp(cp) => Score::Cp(-cp),
        Score::Mate(moves) if moves <= 0 => Score::Mate(1 - moves),
        Score::Mate(moves) => Score::Mate(-moves),
    }
}

fn is_suspicious(verdict: &Verdict) -> bool {
    verdict.grade != Grade::Best && verdict.win_chance_best - verdict.win_chance_played >= DEEP_FROM
}

/// Compara lo que tenía el rival antes de fallar con lo que dejó al jugador.
fn is_missed_opportunity(rival: &Verdict, own: &Verdict) -> bool {
    own.win_chance_best - (100.0 - rival.win_chance_best) >= OPPORTUNITY
}

fn phase(game: &GameToReview, ply: usize) -> GamePhase {
    let reached = |start: Option<u16>| start.is_some_and(|start| ply >= usize::from(start));
    if reached(game.endgame_ply) {
        GamePhase::Endgame
    } else if reached(game.middlegame_ply) {
        GamePhase::Middlegame
    } else {
        GamePhase::Opening
    }
}

/// Señala los fallos más caros.
fn mark_moments(mistakes: &mut [Mistake]) {
    let drop = |m: &Mistake| m.verdict.win_chance_best - m.verdict.win_chance_played;
    let mut order: Vec<&mut Mistake> = mistakes.iter_mut().collect();
    for mistake in &mut order {
        mistake.moment = false;
    }
    order.sort_by(|a, b| drop(b).partial_cmp(&drop(a)).unwrap_or(Ordering::Equal));
    for mistake in order.into_iter().take(MAX_MOMENTS) {
        mistake.moment = true;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn game(moves: &str) -> GameToReview {
        GameToReview {
            key: "k".into(),
            initial_fen: None,
            moves: moves.split(' ').map(str::to_owned).collect(),
            clocks: vec![],
            player: Side::White,
            middlegame_ply: Some(10),
            endgame_ply: Some(40),
            opening: None,
            assisted: false,
        }
    }

    fn evaluations(scores: &[(Score, Option<&str>)]) -> Vec<Evaluation> {
        scores
            .iter()
            .map(|(score, best)| Evaluation {
                score: *score,
                best: best.map(str::to_owned),
            })
            .collect()
    }

    fn mistake(ply: u16, best: f32, played: f32) -> Mistake {
        Mistake {
            ply,
            fen: String::new(),
            uci: String::new(),
            verdict: Verdict {
                grade: Grade::from_drop(best - played),
                win_chance_best: best,
                win_chance_played: played,
            },
            phase: GamePhase::Opening,
            clock: None,
            missed_opportunity: false,
            moment: false,
            lines: vec![],
            facts: vec![],
        }
    }

    #[test]
    fn grades_both_sides_from_their_own_point_of_view() {
        // 1.f3 e5 2.g4 Qh4#: el mate del loco.
        let game = game("f2f3 e7e5 g2g4 d8h4");
        let played = Played::replay(&game).unwrap();
        assert_eq!(played.final_score(3), None);
        assert_eq!(played.final_score(4), Some(Score::Mate(0)));
        let reviewed = compare(
            &game.moves,
            &evaluations(&[
                (Score::Cp(30), Some("e2e4")),
                (Score::Cp(80), Some("e7e5")),
                (Score::Cp(-90), Some("b1c3")),
                (Score::Mate(1), Some("d8h4")),
                (Score::Mate(0), None),
            ]),
        );
        let grades: Vec<Grade> = reviewed.iter().map(|m| m.verdict.grade).collect();
        assert_eq!(
            grades,
            [Grade::Mistake, Grade::Best, Grade::Blunder, Grade::Best]
        );
        assert_eq!(reviewed[0].score, Score::Cp(-80));
        assert_eq!(reviewed[2].score, Score::Mate(-1));
        assert_eq!(reviewed[3].score, Score::Mate(1));
        // Mate en tres desde la jugada hecha: quedan dos tras ella.
        assert_eq!(after_move(Score::Mate(-2)), Score::Mate(3));
    }

    #[test]
    fn repetition_is_a_draw_only_when_the_game_ends_there() {
        let shuffle = "g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8";
        let ended = game(shuffle);
        assert_eq!(
            Played::replay(&ended).unwrap().final_score(8),
            Some(Score::Cp(0))
        );
        let went_on = game(&format!("{shuffle} e2e4"));
        let played = Played::replay(&went_on).unwrap();
        assert_eq!(played.final_score(8), None);
        assert_eq!(played.final_score(9), None);
        assert!(played.uci_position(2).ends_with("0 1 moves g1f3 g8f6"));
    }

    #[test]
    fn castling_is_sent_as_the_engine_expects() {
        let game = game("e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 e1h1");
        let played = Played::replay(&game).unwrap();
        assert!(played.uci_position(7).ends_with(" e1g1"));
    }

    #[test]
    fn rejects_illegal_moves() {
        assert!(matches!(
            Played::replay(&game("e2e4 e2e4")),
            Err(CoachError::IllegalMove(_))
        ));
    }

    #[test]
    fn missed_opportunity_needs_a_gift_from_the_rival() {
        let verdict = |best, played| mistake(0, best, played).verdict;
        // El rival pasa de 50 a 20 y el jugador deja escapar lo ganado.
        assert!(is_missed_opportunity(
            &verdict(50.0, 20.0),
            &verdict(80.0, 55.0)
        ));
        // El rival no había fallado.
        assert!(!is_missed_opportunity(
            &verdict(50.0, 48.0),
            &verdict(52.0, 30.0)
        ));
    }

    #[test]
    fn marks_the_five_most_costly_mistakes() {
        let mut mistakes: Vec<Mistake> = [6.0, 30.0, 8.0, 12.0, 50.0, 7.0, 20.0]
            .iter()
            .enumerate()
            .map(|(ply, drop)| mistake(ply as u16, 60.0, 60.0 - drop))
            .collect();
        mark_moments(&mut mistakes);
        let moments: Vec<u16> = mistakes
            .iter()
            .filter(|m| m.moment)
            .map(|m| m.ply)
            .collect();
        assert_eq!(moments, [1, 2, 3, 4, 6]);
    }

    #[test]
    fn phase_follows_the_limits_of_the_game() {
        let game = game("e2e4");
        assert_eq!(phase(&game, 9), GamePhase::Opening);
        assert_eq!(phase(&game, 10), GamePhase::Middlegame);
        assert_eq!(phase(&game, 40), GamePhase::Endgame);
    }
}
