//! Qué se gana o se pierde cuando la variante se calma.

use shakmaty::{Color, Position, Role};

use super::Found;
use crate::{
    board::{balance, exchange, loose_pieces, value},
    line::Line,
    FactKind, Grade, PieceAt, Score, Side,
};

/// Más allá, la variante del motor es demasiado especulativa para contarla.
const MAX_PLY: usize = 12;

/// Primera jugada en la que el material deja de estar en el aire. Si la
/// evaluación dice que un bando sale mejor, prefiere el primer momento de calma
/// en el que eso ya se ve en el tablero.
pub fn settled_ply(line: &Line, score: Score, mover: Color) -> usize {
    let last = line.moves.len().min(MAX_PLY);
    let start = balance(line.board(0), mover);
    let winning = match score {
        Score::Cp(cp) if cp.abs() < 100 => 0,
        Score::Cp(cp) => cp.signum(),
        Score::Mate(moves) => moves.signum(),
    };
    let agrees = |ply: &usize| {
        winning != 0
            && !has_pending_capture(line, *ply)
            && (balance(line.board(*ply), mover) - start).signum() == winning
    };
    let calm: Vec<usize> = (1..=last).filter(|ply| is_calm(line, *ply)).collect();
    calm.iter()
        .copied()
        .find(agrees)
        // En posiciones vivas siempre queda algo atacado: basta con que el
        // motor deje de capturar.
        .or_else(|| (1..=last).filter(|ply| is_pause(line, *ply)).find(agrees))
        .or_else(|| (1..=last).find(|ply| is_lasting(line, *ply, last) && agrees(ply)))
        .or(calm.first().copied())
        .unwrap_or(last)
}

/// Si quien juega aún puede capturar con ganancia. Entonces no hay saldo que
/// contar: una pieza que se recaptura enseguida no está ganada.
fn has_pending_capture(line: &Line, ply: usize) -> bool {
    !loose_pieces(line.board(ply), !line.positions[ply].turn()).is_empty()
}

/// Desde aquí hasta el final, la diferencia de material ya no baja de lo que
/// hay, y la siguiente jugada no recaptura.
fn is_lasting(line: &Line, ply: usize, last: usize) -> bool {
    let side = Color::White;
    let start = balance(line.board(0), side);
    let now = balance(line.board(ply), side) - start;
    let recaptured = line.moves.get(ply).map(|mv| mv.to()) == Some(line.moves[ply - 1].to());
    !recaptured
        && (ply..=last)
            .all(|later| (balance(line.board(later), side) - start).signum() == now.signum())
}

/// Ni la siguiente jugada ni la respuesta son capturas.
fn is_pause(line: &Line, ply: usize) -> bool {
    let next = line.moves.get(ply..ply + 2);
    next.is_some_and(|moves| moves.iter().all(|mv| !mv.is_capture()))
}

fn is_calm(line: &Line, ply: usize) -> bool {
    let position = &line.positions[ply];
    let recaptures = line.moves.get(ply).is_some_and(|mv| mv.is_capture());
    !position.is_check()
        && !recaptures
        && Color::ALL
            .into_iter()
            .all(|side| loose_pieces(position.board(), side).is_empty())
}

pub fn find(
    index: usize,
    line: &Line,
    score: Score,
    grade: Grade,
    end: usize,
    found: &mut Vec<Found>,
) {
    let (mut by_white, mut by_black) = (Vec::new(), Vec::new());
    for ply in 0..end {
        promotion(index, line, ply, found);
        if let Some(role) = line.moves[ply].capture() {
            match line.positions[ply].turn() {
                Color::White => by_white.push(role),
                Color::Black => by_black.push(role),
            }
        }
    }
    let total = |roles: &[Role]| roles.iter().copied().map(value).sum::<i32>();
    let captured = total(&by_white) - total(&by_black);
    // El saldo real incluye las coronaciones. Si contradice a las capturas,
    // contar solo estas engañaría.
    let net = balance(line.board(end), Color::White) - balance(line.board(0), Color::White);
    // Un cambio igualado no explica por qué una jugada es mejor que otra. Y un
    // peón de diferencia que el motor no valora suele recuperarse después.
    let even = matches!(score, Score::Cp(cp) if cp.abs() < 100);
    if net == 0 && captured == 0 {
        // Un cambio que un error permite le viene bien al rival, aunque quien
        // mueve siga mejor.
        let allowed = index == 0 && !matches!(grade, Grade::Best | Grade::Good);
        let worse = matches!(score, Score::Cp(n) | Score::Mate(n) if n < 0);
        let mover = line.positions[0].turn();
        let favors = if allowed || worse { !mover } else { mover };
        equal_trade(index, line, favors, end, by_white, by_black, found);
        return;
    }
    if has_pending_capture(line, end) || is_recovered(line, end, net) {
        return;
    }
    if net.signum() != captured.signum() || net == 0 || (even && net.abs() <= value(Role::Pawn)) {
        return;
    }
    let favors = if net > 0 { Side::White } else { Side::Black };
    let weight = 0.45 + 0.5 * (net.abs() as f32 / 900.0).min(1.0);
    let to_contract = |roles: Vec<Role>| roles.into_iter().map(Into::into).collect();
    let kind = FactKind::MaterialChange {
        captured_by_white: to_contract(by_white),
        captured_by_black: to_contract(by_black),
    };
    found.push(Found::new(kind, favors, weight, index, end));
}

/// Más adelante en la variante, con el tablero en calma, esa diferencia ya no está.
fn is_recovered(line: &Line, end: usize, net: i32) -> bool {
    let start = balance(line.board(0), Color::White);
    (end + 1..=line.moves.len()).any(|ply| {
        let now = balance(line.board(ply), Color::White) - start;
        now.signum() != net.signum() && (is_calm(line, ply) || is_pause(line, ply))
    })
}

/// Cambio igualado que empieza la propia jugada o la respuesta. No decide nada,
/// pero en una jugada tranquila suele ser lo que ocurre.
fn equal_trade(
    index: usize,
    line: &Line,
    favors: Color,
    end: usize,
    by_white: Vec<Role>,
    by_black: Vec<Role>,
    found: &mut Vec<Found>,
) {
    let starts_now = line.moves.iter().take(2).any(|mv| mv.is_capture());
    let one_each = by_white.len() == 1 && by_black.len() == 1;
    if !starts_now || !one_each || by_white[0] == Role::Pawn {
        return;
    }
    let kind = FactKind::MaterialChange {
        captured_by_white: by_white.into_iter().map(Into::into).collect(),
        captured_by_black: by_black.into_iter().map(Into::into).collect(),
    };
    found.push(Found::new(kind, favors.into(), 0.24, index, end));
}

fn promotion(index: usize, line: &Line, ply: usize, found: &mut Vec<Found>) {
    let mv = line.moves[ply];
    let (Some(role), side) = (mv.promotion(), line.positions[ply].turn()) else {
        return;
    };
    // Si la capturan enseguida, no se ha coronado nada que contar.
    if exchange(line.board(ply + 1), mv.to(), !side).is_some() {
        return;
    }
    let kind = FactKind::Promotion {
        piece: PieceAt::new(role.of(side), mv.to()),
    };
    let weight = 0.9 * 0.97_f32.powi(ply as i32);
    found.push(Found::new(kind, side.into(), weight, index, ply + 1));
}
