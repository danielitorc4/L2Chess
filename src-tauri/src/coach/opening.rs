//! Valora las jugadas que enseña el explorador de aperturas.

use std::time::Duration;

use shakmaty::CastlingMode;

use crate::{
    engine::{Engine, SearchLimit},
    Coach, CoachError, EngineLine, ExplainRequest, Language, Level,
};

/// Las que propone el motor, estén o no entre las pedidas.
const OWN_MOVES: usize = 3;

/// Se aplica dos veces: a la posición y a las jugadas pedidas que falten.
const LIMIT: SearchLimit = SearchLimit::Time(Duration::from_millis(1200));

impl Coach {
    /// Valora `moves` (UCI) y las mejores jugadas de la posición, de mejor a peor.
    pub async fn evaluate_moves(
        &self,
        fen: &str,
        moves: &[String],
    ) -> Result<Vec<EngineLine>, CoachError> {
        let mut pending = moves
            .iter()
            .map(|uci| standard_uci(fen, uci))
            .collect::<Result<Vec<_>, _>>()?;
        let mut engine = Engine::start(&self.engine).await?;
        let mut lines = engine.search(fen, OWN_MOVES, None, LIMIT).await?;
        pending.retain(|uci| lines.iter().all(|line| line.moves[0] != *uci));
        if !pending.is_empty() {
            let only = pending.join(" ");
            lines.extend(
                engine
                    .search(fen, pending.len(), Some(&only), LIMIT)
                    .await?,
            );
        }
        let chance = |line: &EngineLine| line.score.win_chance();
        lines.sort_by(|a, b| chance(b).total_cmp(&chance(a)));
        Ok(lines)
    }
}

/// Como la escribe el motor: la interfaz anota el enroque de otra forma.
fn standard_uci(fen: &str, uci: &str) -> Result<String, CoachError> {
    let (_, played) = ExplainRequest {
        fen: fen.into(),
        uci: uci.into(),
        level: Level::Beginner,
        language: Language::Es,
    }
    .parse()?;
    Ok(played.to_uci(CastlingMode::Standard).to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn moves_are_compared_as_the_engine_writes_them() {
        let fen = "r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4";
        assert_eq!(standard_uci(fen, "e1h1").unwrap(), "e1g1");
        assert_eq!(standard_uci(fen, "c2c3").unwrap(), "c2c3");
        assert!(matches!(
            standard_uci(fen, "e1e3"),
            Err(CoachError::IllegalMove(_))
        ));
    }
}
