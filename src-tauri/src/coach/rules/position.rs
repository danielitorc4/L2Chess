//! Rey y piezas. Son más orientativas que la táctica, así que pesan menos y
//! solo miran lo que cambia con la primera jugada de cada línea.

use shakmaty::{attacks, Bitboard, Board, Color, File, Position, Rank, Role, Square};

use super::Found;
use crate::{
    board::exchange,
    line::{landing, Line},
    FactKind, Grade, PieceAt,
};

/// Con menos piezas que estas (sin peones ni reyes) ya no es la apertura.
const OPENING_PIECES: usize = 12;
/// Casillas que tiene que ganar una pieza para que merezca la pena decirlo.
const MOBILITY_GAIN: u8 = 4;

pub fn find(index: usize, line: &Line, grade: Grade, found: &mut Vec<Found>) {
    let (before, after) = (line.board(0), line.board(1));
    let side = line.positions[0].turn();
    let moved = landing(line.moves[0]);

    if let Some(piece) = piece_at(after, moved) {
        if on_open_file(after, moved) {
            let kind = FactKind::PieceOnOpenFile {
                piece: piece.clone(),
            };
            found.push(Found::new(kind, side.into(), 0.35, index, 1));
        }
        if is_outpost(after, moved, side) {
            let kind = FactKind::Outpost {
                piece: piece.clone(),
            };
            found.push(Found::new(kind, side.into(), 0.38, index, 1));
        }
        if line.moves[0].is_castle() {
            let kind = FactKind::Castling { king: piece.clone() };
            found.push(Found::new(kind, side.into(), 0.32, index, 1));
        }
        mobility(index, line, piece, found);
    }
    // Solo se reprocha no desarrollar si la jugada ha costado algo.
    let costly = matches!(grade, Grade::Inaccuracy | Grade::Mistake | Grade::Blunder);
    if index == 0 && costly && is_opening(before) {
        let pieces = undeveloped(after, side);
        if pieces.len() > 1 && pieces.len() == undeveloped(before, side).len() {
            let kind = FactKind::Undeveloped { pieces };
            found.push(Found::new(kind, (!side).into(), 0.3, index, 1));
        }
    }
    if line.moves[0].is_castle() || line.moves[0].role() == Role::Pawn || line.moves[0].is_capture()
    {
        for color in Color::ALL {
            king_shelter(index, before, after, color, found);
        }
    }
}

fn on_open_file(board: &Board, square: Square) -> bool {
    matches!(board.role_at(square), Some(Role::Rook | Role::Queen))
        && (board.pawns() & Bitboard::from_file(square.file())).is_empty()
}

/// Caballo o alfil en campo rival, defendido por un peón y al que ningún peón
/// enemigo podrá ya echar.
fn is_outpost(board: &Board, square: Square, side: Color) -> bool {
    let minor = matches!(board.role_at(square), Some(Role::Knight | Role::Bishop));
    let first = side.fold_wb(Rank::First, Rank::Eighth);
    let advanced = (3..=5).contains(&square.rank().distance(first));
    let own_pawns = board.pawns() & board.by_color(side);
    let enemy_pawns = board.pawns() & board.by_color(!side);
    let defended = (attacks::pawn_attacks(!side, square) & own_pawns).any();
    let can_be_chased = enemy_pawns.into_iter().any(|pawn| {
        pawn.file().distance(square.file()) == 1
            && pawn.rank().distance(first) > square.rank().distance(first)
    });
    minor && advanced && defended && !can_be_chased
}

/// Casillas a las que puede ir la pieza sin que la capturen con ganancia.
pub fn safe_squares(board: &Board, from: Square) -> u8 {
    let Some(piece) = board.piece_at(from) else {
        return 0;
    };
    let safe = (board.attacks_from(from) & !board.by_color(piece.color))
        .into_iter()
        .filter(|to| {
            let mut after = board.clone();
            after.discard_piece_at(from);
            after.set_piece_at(*to, piece);
            exchange(&after, *to, !piece.color).is_none_or(|gain| gain <= 0)
        })
        .count();
    safe as u8
}

fn mobility(index: usize, line: &Line, piece: PieceAt, found: &mut Vec<Found>) {
    let mv = line.moves[0];
    let (Some(from), Role::Knight | Role::Bishop | Role::Rook | Role::Queen) =
        (mv.from(), mv.role())
    else {
        return;
    };
    let was = safe_squares(line.board(0), from);
    let squares = safe_squares(line.board(1), mv.to());
    if squares >= was + MOBILITY_GAIN {
        let side = line.positions[0].turn();
        let kind = FactKind::Mobility { piece, squares };
        found.push(Found::new(kind, side.into(), 0.22, index, 1));
    }
}

fn is_opening(board: &Board) -> bool {
    (board.occupied() & !board.pawns() & !board.kings()).count() >= OPENING_PIECES
}

/// Caballos y alfiles que siguen en su casilla inicial.
fn undeveloped(board: &Board, side: Color) -> Vec<PieceAt> {
    let rank = side.fold_wb(Rank::First, Rank::Eighth);
    [
        (File::B, Role::Knight),
        (File::C, Role::Bishop),
        (File::F, Role::Bishop),
        (File::G, Role::Knight),
    ]
    .into_iter()
    .map(|(file, role)| (Square::from_coords(file, rank), role))
    .filter(|(square, role)| board.piece_at(*square) == Some(role.of(side)))
    .map(|(square, role)| PieceAt::new(role.of(side), square))
    .collect()
}

/// Peones que dejan de cubrir a un rey enrocado o en el flanco.
fn king_shelter(index: usize, before: &Board, after: &Board, color: Color, found: &mut Vec<Found>) {
    let (Some(old), Some(new)) = (missing_shield(before, color), missing_shield(after, color))
    else {
        return;
    };
    let Some(king) = after.king_of(color).and_then(|sq| piece_at(after, sq)) else {
        return;
    };
    let squares: Vec<Square> = new.into_iter().filter(|sq| !old.contains(sq)).collect();
    if squares.is_empty() || attackers_left(after, color) < 2 {
        return;
    }
    for square in &squares {
        if (after.pawns() & Bitboard::from_file(square.file())).is_empty() {
            let kind = FactKind::OpenFileNearKing {
                king: king.clone(),
                file: square.file().char().to_string(),
            };
            found.push(Found::new(kind, (!color).into(), 0.35, index, 1));
        }
    }
    let kind = FactKind::MissingKingShield {
        king,
        squares: squares.into_iter().map(Into::into).collect(),
    };
    found.push(Found::new(kind, (!color).into(), 0.32, index, 1));
}

/// Casillas de segunda fila junto al rey sin peón ni ahí ni un paso delante.
/// `None` si el rey no está resguardado en un flanco de su primera fila.
fn missing_shield(board: &Board, color: Color) -> Option<Vec<Square>> {
    let king = board.king_of(color)?;
    let home = color.fold_wb(Rank::First, Rank::Eighth);
    if king.rank() != home || matches!(king.file(), File::D | File::E) {
        return None;
    }
    let own_pawns = board.pawns() & board.by_color(color);
    let step = color.fold_wb(8, -8);
    let missing = [-1, 0, 1]
        .into_iter()
        .filter_map(|delta| king.file().offset(delta))
        .filter_map(|file| Square::from_coords(file, home).offset(step))
        .filter(|square| {
            let pushed = square.offset(step);
            !own_pawns.contains(*square) && !pushed.is_some_and(|sq| own_pawns.contains(sq))
        })
        .collect();
    Some(missing)
}

/// Piezas pesadas rivales: sin ellas, un rey destapado no corre peligro.
fn attackers_left(board: &Board, king: Color) -> usize {
    let enemy = board.by_color(!king);
    (enemy & board.queens()).count() * 2 + (enemy & board.rooks()).count()
}

fn piece_at(board: &Board, square: Square) -> Option<PieceAt> {
    board
        .piece_at(square)
        .map(|piece| PieceAt::new(piece, square))
}
