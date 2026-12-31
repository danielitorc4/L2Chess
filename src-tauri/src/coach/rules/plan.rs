//! Planes: qué ha mejorado de forma duradera unas jugadas después. Lo que se
//! consigue igual con cualquiera de las mejores jugadas no explica ninguna.

use shakmaty::{Board, Color, File, Move, Role, Square};

use super::{
    position::{is_outpost, on_open_file, piece_at},
    Found,
};
use crate::{board::exchange, line::Line, FactKind};

/// Hasta dónde se sigue la variante. Más allá es demasiado especulativa.
const PLAN_PLIES: usize = 12;
/// Medias jugadas que la mejora tiene que durar dentro de ese tramo.
const LASTING_PLIES: usize = 2;

/// Compara las primeras `compared` líneas con todas las que dio el motor.
pub fn find(lines: &[Line], compared: usize, found: &mut Vec<Found>) {
    let plans: Vec<Vec<Found>> = lines
        .iter()
        .enumerate()
        .map(|(index, line)| improvements(index, line))
        .collect();
    let repeated = |fact: &Found| {
        plans
            .iter()
            .flatten()
            .any(|other| other.evidence.line != fact.evidence.line && other.kind == fact.kind)
    };
    let own: Vec<bool> = plans.iter().flatten().map(|f| !repeated(f)).collect();
    let facts = plans.into_iter().flatten().zip(own);
    found.extend(
        facts
            .filter(|(fact, own)| *own && usize::from(fact.evidence.line) < compared)
            .map(|(fact, _)| fact),
    );
}

fn improvements(index: usize, line: &Line) -> Vec<Found> {
    let mut found = Vec::new();
    let end = line.moves.len().min(PLAN_PLIES);
    for journey in journeys(&line.moves[..end]) {
        if journey.arrived + LASTING_PLIES <= end {
            better_placed(index, line, &journey, end, &mut found);
        }
    }
    bishop_pair(index, line, end, &mut found);
    bad_bishop_traded(index, line, &mut found);
    found
}

/// Recorrido de una pieza a lo largo de la variante.
struct Journey {
    from: Square,
    to: Square,
    /// Medias jugadas hasta su última jugada.
    arrived: usize,
}

/// Piezas que se han movido y siguen en el tablero.
fn journeys(moves: &[Move]) -> Vec<Journey> {
    let mut all: Vec<Journey> = Vec::new();
    for (ply, mv) in moves.iter().enumerate() {
        // Tras enrocar, rey y torre cambian de sitio sin ser una maniobra.
        let (false, Some(from)) = (mv.is_castle(), mv.from()) else {
            continue;
        };
        let to = mv.to();
        all.retain(|journey| journey.to != to);
        match all.iter_mut().find(|journey| journey.to == from) {
            Some(journey) => {
                journey.to = to;
                journey.arrived = ply + 1;
            }
            None => all.push(Journey {
                from,
                to,
                arrived: ply + 1,
            }),
        }
    }
    all
}

fn better_placed(index: usize, line: &Line, journey: &Journey, end: usize, found: &mut Vec<Found>) {
    let (start, arrival, last) = (line.board(0), line.board(journey.arrived), line.board(end));
    // Si la casilla de salida es de otra pieza, es que se enrocó por medio.
    let (Some(origin), Some(now)) = (start.piece_at(journey.from), last.piece_at(journey.to))
    else {
        return;
    };
    let Some(piece) = piece_at(arrival, journey.to).filter(|_| origin == now) else {
        return;
    };
    let side = now.color;
    let is_safe = |board: &Board| exchange(board, journey.to, !side).is_none_or(|gain| gain <= 0);
    if !is_safe(arrival) || !is_safe(last) {
        return;
    }
    let mut add = |kind, weight| {
        found.push(Found::new(
            kind,
            side.into(),
            weight,
            index,
            journey.arrived,
        ));
    };
    if is_outpost(arrival, journey.to, side) && is_outpost(last, journey.to, side) {
        add(FactKind::Outpost { piece }, 0.36);
    } else if now.role == Role::Rook
        && on_open_file(arrival, journey.to)
        && on_open_file(last, journey.to)
        && !on_open_file(start, journey.from)
    {
        add(FactKind::PieceOnOpenFile { piece }, 0.3);
    }
}

/// Un bando se queda con los dos alfiles y el otro no.
fn bishop_pair(index: usize, line: &Line, end: usize, found: &mut Vec<Found>) {
    let owner = |ply: usize| {
        let board = line.board(ply);
        let bishops = |color: Color| (board.bishops() & board.by_color(color)).count();
        Color::ALL
            .into_iter()
            .find(|color| bishops(*color) == 2 && bishops(!*color) < 2)
    };
    let Some(color) = owner(end).filter(|color| owner(0) != Some(*color)) else {
        return;
    };
    // El momento en el que se consigue y ya no se pierde.
    let ply = (1..=end)
        .rev()
        .take_while(|ply| owner(*ply) == Some(color))
        .last();
    if let Some(ply) = ply.filter(|ply| ply + LASTING_PLIES <= end) {
        let side = color.into();
        found.push(Found::new(
            FactKind::BishopPair { side },
            side,
            0.27,
            index,
            ply,
        ));
    }
}

/// La jugada, o la respuesta, cambia un alfil encerrado por sus peones por una
/// pieza menor rival.
fn bad_bishop_traded(index: usize, line: &Line, found: &mut Vec<Found>) {
    for ply in 0..line.moves.len().min(3).saturating_sub(1) {
        let (first, second) = (line.moves[ply], line.moves[ply + 1]);
        let minor = |mv: Move| {
            mv.capture()
                .filter(|role| matches!(role, Role::Knight | Role::Bishop))
        };
        let (Some(_), Some(_), true) = (minor(first), minor(second), first.to() == second.to())
        else {
            continue;
        };
        // La primera captura entrega la pieza que captura; la segunda recobra.
        let board = line.board(0);
        let still = |square| line.board(ply).piece_at(square) == board.piece_at(square);
        let (Some(from), taken) = (first.from(), first.to()) else {
            continue;
        };
        if !still(from) || !still(taken) {
            continue;
        }
        for (given, other) in [(from, taken), (taken, from)] {
            let (Some(piece), Some(rival)) = (piece_at(board, given), piece_at(board, other))
            else {
                continue;
            };
            if is_bad_bishop(board, given) && !is_bad_bishop(board, other) {
                let favors = piece.side;
                let kind = FactKind::BadBishopTraded {
                    given: piece,
                    taken: rival,
                };
                found.push(Found::new(kind, favors, 0.3, index, ply + 2));
            }
        }
    }
}

/// Alfil con la mayoría de sus peones, y al menos dos centrales, en casillas de
/// su color.
fn is_bad_bishop(board: &Board, square: Square) -> bool {
    let Some(piece) = board.piece_at(square).filter(|p| p.role == Role::Bishop) else {
        return false;
    };
    let pawns = board.pawns() & board.by_color(piece.color);
    let same: Vec<Square> = pawns
        .into_iter()
        .filter(|pawn| pawn.is_light() == square.is_light())
        .collect();
    let central = same
        .iter()
        .filter(|pawn| matches!(pawn.file(), File::C | File::D | File::E | File::F))
        .count();
    same.len() >= 4 && same.len() * 2 > pawns.count() && central >= 2
}
