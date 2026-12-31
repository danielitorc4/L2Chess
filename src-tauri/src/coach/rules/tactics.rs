//! Pieza colgada, ataque doble, clavada, ataque a la descubierta y mate.

use shakmaty::{attacks, Board, Color, Piece, Position, Role, Square};

use super::Found;
use crate::{
    board::{attackers, balance, exchange, loose_pieces, real_targets, value, xrays, Xray},
    line::{landing, Line},
    FactKind, PieceAt, Score,
};

/// Jugadas de la variante en las que se buscan motivos. Más allá, la línea del
/// motor ya no es algo que ninguno de los dos bandos tenga a la vista.
const MAX_PLY: usize = 5;
/// Un mate más largo es cierto, pero no es la razón que ve una persona.
pub const SHORT_MATE: u8 = 5;

pub fn find(index: usize, line: &Line, score: Score, end: usize, found: &mut Vec<Found>) {
    let mover = line.positions[0].turn();
    mate(index, score, mover, found);
    let last = line.moves.len().min(MAX_PLY).min(end.max(2));
    for ply in 0..=last {
        // Cuanto más tarde aparece el motivo, menos explica la jugada.
        let fading = 0.93_f32.powi(ply as i32);
        hanging(index, line, ply, fading, found);
        if ply > 0 {
            double_attack(index, line, ply, fading, found);
            discovered_attack(index, line, ply, fading, found);
            pins(index, line, ply, fading, found);
        }
    }
}

fn mate(index: usize, score: Score, mover: Color, found: &mut Vec<Found>) {
    let Score::Mate(moves) = score else { return };
    // El motor cuenta desde antes de la primera jugada; el hecho, desde después.
    let (winner, left) = if moves > 0 {
        (mover, moves - 1)
    } else {
        (!mover, -moves)
    };
    let moves = u8::try_from(left).unwrap_or(u8::MAX);
    let weight = if moves <= SHORT_MATE { 1.0 } else { 0.3 };
    let kind = FactKind::ForcedMate {
        winner: winner.into(),
        moves,
    };
    found.push(Found::new(kind, winner.into(), weight, index, 1));
}

/// Pieza que el bando al que le toca captura en la propia variante. Exigir que
/// el motor la capture descarta las que parecen colgadas y son una trampa.
fn hanging(index: usize, line: &Line, ply: usize, fading: f32, found: &mut Vec<Found>) {
    let Some(next) = line.moves.get(ply).filter(|mv| mv.is_capture()) else {
        return;
    };
    let position = &line.positions[ply];
    let (board, side) = (position.board(), position.turn());
    let Some(loose) = loose_pieces(board, !side)
        .into_iter()
        .find(|loose| loose.square == next.to())
    else {
        return;
    };
    // Recuperar lo que se había entregado no es ganar una pieza.
    let given = balance(line.board(0), side) - balance(board, side);
    let gain = loose.gain - given.max(0);
    if gain <= 0 {
        return;
    }
    let by = attackers(board, loose.square, side)
        .into_iter()
        .filter_map(|sq| at(board, sq))
        .collect();
    let Some(piece) = at(board, loose.square) else {
        return;
    };
    let kind = FactKind::HangingPiece {
        piece,
        attackers: by,
    };
    let weight = 0.4 + 0.5 * (gain as f32 / 900.0).min(1.0);
    found.push(Found::new(kind, side.into(), weight * fading, index, ply));
}

/// La pieza que acaba de mover amenaza a la vez al rey o a dos piezas, y no se
/// la puede quitar de encima capturándola.
fn double_attack(index: usize, line: &Line, ply: usize, fading: f32, found: &mut Vec<Found>) {
    let board = line.board(ply);
    let side = !line.positions[ply].turn();
    let square = landing(line.moves[ply - 1]);
    if exchange(board, square, !side).is_some_and(|gain| gain >= 0) {
        return;
    }
    let targets = big_targets(board, square);
    if targets.len() < 2 {
        return;
    }
    let cashed_in = line.moves.get(ply + 1).is_some_and(|mv| {
        mv.is_capture() && mv.from() == Some(square) && targets.contains(&mv.to())
    });
    let weight = if cashed_in { 0.9 } else { 0.55 };
    let Some(attacker) = at(board, square) else {
        return;
    };
    let kind = FactKind::Fork {
        attacker,
        targets: targets.iter().filter_map(|sq| at(board, *sq)).collect(),
    };
    found.push(Found::new(kind, side.into(), weight * fading, index, ply));
}

fn discovered_attack(index: usize, line: &Line, ply: usize, fading: f32, found: &mut Vec<Found>) {
    let mv = line.moves[ply - 1];
    let (Some(from), false) = (mv.from(), mv.is_castle()) else {
        return;
    };
    let (before, board) = (line.board(ply - 1), line.board(ply));
    let side = !line.positions[ply].turn();
    let moved = landing(mv);
    for slider in board.by_color(side) & board.sliders() {
        if slider == moved || !before.attacks_from(slider).contains(from) {
            continue;
        }
        for target in big_targets(board, slider) {
            if !attacks::between(slider, target).contains(from) {
                continue;
            }
            let (Some(moved), Some(attacker), Some(target)) =
                (at(board, moved), at(board, slider), at(board, target))
            else {
                continue;
            };
            let kind = FactKind::DiscoveredAttack {
                moved,
                attacker,
                target,
            };
            found.push(Found::new(kind, side.into(), 0.65 * fading, index, ply));
        }
    }
}

/// Clavadas que crea la jugada, no las que ya estaban.
fn pins(index: usize, line: &Line, ply: usize, fading: f32, found: &mut Vec<Found>) {
    let board = line.board(ply);
    let side = !line.positions[ply].turn();
    let before = xrays(line.board(ply - 1), !side);
    for xray in xrays(board, !side) {
        if before.contains(&xray) || !is_pin(board, xray) {
            continue;
        }
        let (Some(attacker), Some(pinned), Some(behind)) = (
            at(board, xray.slider),
            at(board, xray.front),
            at(board, xray.back),
        ) else {
            continue;
        };
        let to_king = board.role_at(xray.back) == Some(Role::King);
        let weight = if to_king { 0.5 } else { 0.4 };
        let kind = FactKind::Pin {
            attacker,
            pinned,
            behind,
        };
        found.push(Found::new(kind, side.into(), weight * fading, index, ply));
    }
}

fn is_pin(board: &Board, xray: Xray) -> bool {
    let (Some(slider), Some(front), Some(back)) = (
        board.piece_at(xray.slider),
        board.piece_at(xray.front),
        board.piece_at(xray.back),
    ) else {
        return false;
    };
    if front.role == Role::Pawn || value(back.role) <= value(front.role) {
        return false;
    }
    // Si la pieza puede comerse a la que la clava, no está inmovilizada.
    if board.attacks_from(xray.front).contains(xray.slider) {
        return false;
    }
    let worth_it = back.role == Role::King
        || value(back.role) > value(slider.role)
        || !defended(board, xray.back, back);
    let slider_is_safe = exchange(board, xray.slider, front.color).is_none_or(|gain| gain <= 0);
    worth_it && slider_is_safe
}

fn defended(board: &Board, square: Square, piece: Piece) -> bool {
    board
        .attacks_to(square, piece.color, board.occupied())
        .any()
}

/// Objetivos que merecen contarse: el rey o una pieza, no un peón.
fn big_targets(board: &Board, from: Square) -> Vec<Square> {
    real_targets(board, from)
        .into_iter()
        .filter(|sq| board.role_at(*sq) != Some(Role::Pawn))
        .collect()
}

fn at(board: &Board, square: Square) -> Option<PieceAt> {
    board
        .piece_at(square)
        .map(|piece| PieceAt::new(piece, square))
}
