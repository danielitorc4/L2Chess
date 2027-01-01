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
/// Jugadas en las que una amenaza todavía es consecuencia de la primera.
const THREAT_PLIES: usize = 4;

pub fn find(index: usize, line: &Line, score: Score, end: usize, found: &mut Vec<Found>) {
    let mover = line.positions[0].turn();
    mate(index, score, mover, found);
    let last = line.moves.len().min(MAX_PLY).min(end.max(2));
    for ply in 0..=last {
        // Cuanto más tarde aparece el motivo, menos explica la jugada.
        let fading = 0.93_f32.powi(ply as i32);
        hanging(index, line, ply, fading, found);
        if ply > 0 {
            threats(index, line, ply, fading, found);
            double_attack(index, line, ply, fading, found);
            discovered_attack(index, line, ply, fading, found);
            alignments(index, line, ply, fading, found);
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
    let weight = if moves <= SHORT_MATE { 1.0 } else { 0.6 };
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

/// Piezas que quedan amenazadas por la jugada y antes no lo estaban. Le toca al
/// rival, así que aún puede salvarlas.
fn threats(index: usize, line: &Line, ply: usize, fading: f32, found: &mut Vec<Found>) {
    if ply > THREAT_PLIES {
        return;
    }
    let board = line.board(ply);
    let side = !line.positions[ply].turn();
    let before = loose_pieces(line.board(ply - 1), !side);
    for loose in loose_pieces(board, !side) {
        let is_new = !before.iter().any(|old| old.square == loose.square);
        if loose.role == Role::Pawn || !is_new {
            continue;
        }
        let falls = line.moves[ply..]
            .iter()
            .take(4)
            .any(|mv| mv.is_capture() && mv.to() == loose.square);
        // En un cambio, la pieza que amenaza desaparece con la recaptura.
        let trade = is_trade(line, ply);
        let weight = match (falls, trade) {
            (true, _) => 0.6,
            (false, false) => 0.36,
            (false, true) => 0.15,
        };
        let Some(piece) = at(board, loose.square) else {
            continue;
        };
        let kind = FactKind::HangingPiece {
            piece,
            attackers: attackers(board, loose.square, side)
                .into_iter()
                .filter_map(|sq| at(board, sq))
                .collect(),
        };
        found.push(Found::new(kind, side.into(), weight * fading, index, ply));
    }
}

/// La última jugada cambia una pieza por otra de su valor o más.
fn is_trade(line: &Line, ply: usize) -> bool {
    let mv = line.moves[ply - 1];
    let recaptured = line.moves.get(ply).map(|next| next.to()) == Some(mv.to());
    recaptured
        && mv.role() != Role::Pawn
        && mv
            .capture()
            .is_some_and(|taken| value(taken) >= value(mv.role()))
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
    // Un peón cuenta como objetivo solo si hay algo más.
    let targets = real_targets(board, square);
    let big = big_targets(board, square).len();
    if targets.len() < 2 || big == 0 {
        return;
    }
    let cashed_in = line.moves.get(ply + 1).is_some_and(|mv| {
        mv.is_capture() && mv.from() == Some(square) && targets.contains(&mv.to())
    });
    let weight = match (cashed_in, big) {
        (true, _) => 0.9,
        (false, 1) => 0.4,
        (false, _) => 0.55,
    };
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

/// Clavadas y enfiladas que crea la jugada, no las que ya estaban.
fn alignments(index: usize, line: &Line, ply: usize, fading: f32, found: &mut Vec<Found>) {
    let board = line.board(ply);
    let side = !line.positions[ply].turn();
    let before = xrays(line.board(ply - 1), !side);
    for xray in xrays(board, !side) {
        if before.contains(&xray) {
            continue;
        }
        let (Some(attacker), Some(front), Some(behind)) = (
            at(board, xray.slider),
            at(board, xray.front),
            at(board, xray.back),
        ) else {
            continue;
        };
        let (kind, weight) = if is_pin(board, xray) {
            let to_king = board.role_at(xray.back) == Some(Role::King);
            let kind = FactKind::Pin {
                attacker,
                pinned: front,
                behind,
            };
            (kind, if to_king { 0.5 } else { 0.4 })
        } else if is_skewer(board, xray) {
            let kind = FactKind::Skewer {
                attacker,
                target: front,
                behind,
            };
            (kind, 0.7)
        } else {
            continue;
        };
        found.push(Found::new(kind, side.into(), weight * fading, index, ply));
    }
}

fn is_pin(board: &Board, xray: Xray) -> bool {
    let (Some(front), Some(back)) = (board.piece_at(xray.front), board.piece_at(xray.back)) else {
        return false;
    };
    // Un peón clavado casi nunca importa. Y si la pieza puede comerse a la que
    // la clava, no está inmovilizada.
    front.role != Role::Pawn
        && value(back.role) > value(front.role)
        && !board.attacks_from(xray.front).contains(xray.slider)
        && falls_if_exposed(board, xray, back)
}

/// La pieza de delante está amenazada y vale más: tiene que irse, y entonces
/// cae la de detrás.
fn is_skewer(board: &Board, xray: Xray) -> bool {
    let (Some(front), Some(back)) = (board.piece_at(xray.front), board.piece_at(xray.back)) else {
        return false;
    };
    back.role != Role::Pawn
        && value(front.role) > value(back.role)
        && real_targets(board, xray.slider).contains(&xray.front)
        && falls_if_exposed(board, xray, back)
}

/// Quien amenaza está a salvo y la pieza de detrás se perdería sin la de
/// delante.
fn falls_if_exposed(board: &Board, xray: Xray, back: Piece) -> bool {
    let Some(slider) = board.role_at(xray.slider) else {
        return false;
    };
    let worth_it = back.role == Role::King
        || value(back.role) > value(slider)
        || !defended(board, xray.back, back);
    let slider_is_safe = exchange(board, xray.slider, back.color).is_none_or(|gain| gain <= 0);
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
