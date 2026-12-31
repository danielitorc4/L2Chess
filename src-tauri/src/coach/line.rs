//! Una variante del motor reproducida sobre el tablero.

use shakmaty::{uci::UciMove, Board, CastlingMode, Chess, Move, Position, Square};

use crate::{CoachError, EngineLine};

/// `positions[n]` es la posición tras `n` jugadas, la misma cuenta que `ply`.
#[derive(Debug, Clone)]
pub struct Line {
    pub positions: Vec<Chess>,
    pub moves: Vec<Move>,
}

impl Line {
    pub fn replay(start: &Chess, line: &EngineLine) -> Result<Self, CoachError> {
        let mut positions = vec![start.clone()];
        let mut moves = Vec::with_capacity(line.moves.len());
        for uci in &line.moves {
            let position = &positions[positions.len() - 1];
            let mv = uci
                .parse::<UciMove>()
                .ok()
                .and_then(|uci| uci.to_move(position).ok())
                .ok_or_else(|| CoachError::Engine(format!("illegal move in variation: {uci}")))?;
            let next = position
                .clone()
                .play(mv)
                .map_err(|e| CoachError::Engine(e.to_string()))?;
            positions.push(next);
            moves.push(mv);
        }
        Ok(Self { positions, moves })
    }

    pub fn board(&self, ply: usize) -> &Board {
        self.positions[ply].board()
    }
}

/// Casilla donde queda la pieza que mueve. En el enroque, la del rey.
pub fn landing(mv: Move) -> Square {
    match mv.to_uci(CastlingMode::Standard) {
        UciMove::Normal { to, .. } => to,
        _ => mv.to(),
    }
}
