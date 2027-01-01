//! Comprueba la respuesta a un ejercicio.

use std::time::Duration;

use shakmaty::CastlingMode;

use crate::{
    engine::{Engine, SearchLimit},
    Attempt, Coach, CoachError, EngineLine, ExplainRequest, Language, Level, Verdict,
};

/// Lo que puede perder una respuesta, en puntos de probabilidad de ganar, sin
/// llegar a este número.
const ACCEPTED_DROP: f32 = 3.0;

/// El mismo tiempo que tuvieron las líneas guardadas: con menos, no se pueden
/// comparar.
const LIMIT: SearchLimit = SearchLimit::Time(Duration::from_millis(2500));

impl Coach {
    /// Dice si `uci` resuelve el ejercicio. `lines` son las del fallo, como en
    /// `Explanation`: solo hace falta el motor si la jugada no está en ellas.
    pub async fn check_move(
        &self,
        fen: &str,
        uci: &str,
        lines: &[EngineLine],
    ) -> Result<Attempt, CoachError> {
        let (_, played) = ExplainRequest {
            fen: fen.into(),
            uci: uci.into(),
            level: Level::Beginner,
            language: Language::Es,
        }
        .parse()?;
        let uci = played.to_uci(CastlingMode::Standard).to_string();
        // La 0 es el fallo; las demás van de mejor a peor.
        let best = lines
            .get(1)
            .ok_or_else(|| CoachError::Engine("the exercise has no solution".into()))?;
        let known = lines.iter().find(|line| line.moves[0] == uci);
        let score = match known {
            Some(line) => line.score,
            None => {
                Engine::start(&self.engine)
                    .await?
                    .search(fen, 1, Some(&uci), LIMIT)
                    .await?
                    .swap_remove(0)
                    .score
            }
        };
        let verdict = Verdict::new(best.score, score, uci == best.moves[0]);
        Ok(Attempt {
            accepted: verdict.win_chance_best - verdict.win_chance_played < ACCEPTED_DROP,
            verdict,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{EngineConfig, Score};

    /// Las blancas pueden enrocar.
    const FEN: &str = "r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4";

    fn lines() -> Vec<EngineLine> {
        [("f3g5", -200), ("c2c3", 40), ("e1g1", 20), ("h2h4", 0)]
            .map(|(uci, cp)| EngineLine {
                moves: vec![uci.into()],
                score: Score::Cp(cp),
                depth: 20,
            })
            .into()
    }

    #[tokio::test]
    async fn accepts_any_move_close_to_the_best() {
        // Sin motor: todas están en las líneas guardadas.
        let coach = Coach::new(EngineConfig::new("missing".into()), None);
        for (uci, accepted) in [
            ("c2c3", true),
            ("e1g1", true),
            // La interfaz también escribe así el enroque.
            ("e1h1", true),
            ("h2h4", false),
            ("f3g5", false),
        ] {
            let attempt = coach.check_move(FEN, uci, &lines()).await.unwrap();
            assert_eq!(attempt.accepted, accepted, "{uci}");
        }
        assert!(matches!(
            coach.check_move(FEN, "a2a3", &lines()).await,
            Err(CoachError::Engine(_))
        ));
    }
}
