//! Rey y piezas. Son más orientativas que la táctica, así que pesan menos y
//! solo miran lo que cambia con la primera jugada de cada línea.

use shakmaty::{attacks, Bitboard, Board, Chess, Color, File, Move, Position, Rank, Role, Square};

use super::{
    pawns::{blockaded, weak_pawns},
    Found,
};
use crate::{
    board::{attackers, exchange, exchange_from, value},
    line::{landing, Line},
    FactKind, Grade, PieceAt,
};

/// Con menos piezas que estas (sin peones ni reyes) ya no es la apertura.
const OPENING_PIECES: usize = 12;
/// Con estas piezas o menos (sin peones ni reyes) y sin damas es un final.
const ENDGAME_PIECES: usize = 4;
/// Casillas que tiene que ganar una pieza para que merezca la pena decirlo.
const MOBILITY_GAIN: u8 = 4;
/// Con menos peones casi todas las columnas están abiertas y no significa nada.
const OPEN_FILE_PAWNS: usize = 8;
/// Medias jugadas que se esperan a que un peón apoye a la pieza avanzada.
const OUTPOST_PLIES: usize = 5;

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
        // El apoyo del peón puede llegar un par de jugadas después.
        let outpost = (1..=line.moves.len().min(OUTPOST_PLIES)).find(|ply| {
            let board = line.board(*ply);
            board.piece_at(moved) == after.piece_at(moved) && is_outpost(board, moved, side)
        });
        if let Some(ply) = outpost {
            let kind = FactKind::Outpost {
                piece: piece.clone(),
            };
            found.push(Found::new(kind, side.into(), 0.38, index, ply));
        }
        blockade(index, line, moved, found);
        opening_threats(index, line, moved, found);
        castling_ready(index, line, found);
        weak_targets(index, line, moved, found);
        new_influence(index, line, moved, found);
        king_attack(index, line, found);
        if line.moves[0].is_castle() {
            let kind = FactKind::Castling {
                king: piece.clone(),
            };
            found.push(Found::new(kind, side.into(), 0.32, index, 1));
        }
        mobility(index, line, piece, found);
        active_king(index, line, moved, found);
    }
    if is_opening(before) {
        let pieces = undeveloped(before, side);
        if pieces.len() > undeveloped(after, side).len() {
            let kind = FactKind::Undeveloped { pieces };
            found.push(Found::new(kind, (!side).into(), 0.22, index, 0));
        }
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
            king_shelter(index, before, after, 1, color, found);
        }
    }
    let Some(reply) = line.moves.get(1) else {
        return;
    };
    if reply.role() == Role::Pawn {
        // Recapturar con un peón del enroque también lo abre.
        if line.moves[0].is_capture() && reply.is_capture() && reply.to() == moved {
            king_shelter(index, before, line.board(2), 2, !side, found);
        }
        // Permitir que el rival gane espacio es un motivo del error.
        if index == 0 && costly {
            space(index, line, 2, found);
        }
    }
}

/// La pieza se planta delante de un peón débil o pasado.
fn blockade(index: usize, line: &Line, moved: Square, found: &mut Vec<Found>) {
    let after = line.board(1);
    let side = line.positions[0].turn();
    let safe = exchange(after, moved, !side).is_none_or(|gain| gain <= 0);
    let minor = matches!(line.moves[0].role(), Role::Knight | Role::Bishop);
    if !minor || !safe || can_be_chased(after, moved, side) {
        return;
    }
    let pawn = blockaded(after, !side, moved).and_then(|pawn| piece_at(after, pawn));
    if let (Some(blocker), Some(pawn)) = (piece_at(after, moved), pawn) {
        let kind = FactKind::Blockade { blocker, pawn };
        found.push(Found::new(kind, side.into(), 0.37, index, 1));
    }
}

/// El caballo o el alfil pasa a atacar un peón sin defensa, o la pieza que
/// defiende algo que ya se atacaba.
fn opening_threats(index: usize, line: &Line, moved: Square, found: &mut Vec<Found>) {
    let (before, after) = (line.board(0), line.board(1));
    let side = line.positions[0].turn();
    let minor = matches!(line.moves[0].role(), Role::Knight | Role::Bishop);
    let safe = exchange(after, moved, !side).is_none_or(|gain| gain <= 0);
    let (true, true, Some(from), Some(attacker)) =
        (minor, safe, line.moves[0].from(), piece_at(after, moved))
    else {
        return;
    };
    let wins = |board: &Board, square| exchange(board, square, side).is_some_and(|gain| gain > 0);
    let enemy = after.by_color(!side) & !after.kings();
    for square in after.attacks_from(moved) & !before.attacks_from(from) & enemy {
        let Some(target) = piece_at(after, square) else {
            continue;
        };
        if after.pawns().contains(square) {
            let falls = exchange_from(after, moved, square).is_some_and(|gain| gain > 0);
            if falls && !wins(before, square) {
                let kind = FactKind::HangingPiece {
                    piece: target,
                    attackers: attackers(after, square, side)
                        .into_iter()
                        .filter_map(|sq| piece_at(after, sq))
                        .collect(),
                };
                found.push(Found::new(kind, side.into(), 0.3, index, 1));
            }
            continue;
        }
        let mut without = after.clone();
        without.discard_piece_at(square);
        // Lo que se pierde sin la pieza atacada, y no con ella. Si hay varias
        // cosas, basta con la de más valor.
        let defended = (after.attacks_from(square) & enemy)
            .into_iter()
            .filter(|sq| !wins(after, *sq) && wins(&without, *sq))
            .filter(|sq| exchange(after, *sq, side).is_some())
            .max_by_key(|sq| after.role_at(*sq).map(value));
        if let Some(defends) = defended.and_then(|sq| piece_at(after, sq)) {
            let kind = FactKind::AttackedDefender {
                attacker: attacker.clone(),
                target,
                defends,
            };
            found.push(Found::new(kind, side.into(), 0.34, index, 1));
        }
    }
}

/// La jugada quita el último obstáculo para enrocar.
fn castling_ready(index: usize, line: &Line, found: &mut Vec<Found>) {
    let side = line.positions[0].turn();
    let options = |position: &Chess| -> Vec<(Square, Square)> {
        position
            .legal_moves()
            .iter()
            .filter_map(|mv| match mv {
                Move::Castle { king, rook } => Some((*king, *rook)),
                _ => None,
            })
            .collect()
    };
    // Con el rival en jaque no se puede pasar el turno para mirarlo.
    let Ok(mine) = line.positions[1].clone().swap_turn() else {
        return;
    };
    let before = options(&line.positions[0]);
    for (king, rook) in options(&mine) {
        if before.contains(&(king, rook)) {
            continue;
        }
        let board = line.board(1);
        if let (Some(king), Some(rook)) = (piece_at(board, king), piece_at(board, rook)) {
            let kind = FactKind::CastlingReady { king, rook };
            found.push(Found::new(kind, side.into(), 0.24, index, 1));
        }
    }
}

/// La pieza pasa a atacar un peón rival con un defecto de estructura.
fn weak_targets(index: usize, line: &Line, moved: Square, found: &mut Vec<Found>) {
    let (before, after) = (line.board(0), line.board(1));
    let side = line.positions[0].turn();
    let Some(from) = line.moves[0].from() else {
        return;
    };
    if after.role_at(moved) == Some(Role::Pawn) {
        return;
    }
    let attacked = after.attacks_from(moved) & !before.attacks_from(from);
    for kind in weak_pawns(after, !side, attacked) {
        found.push(Found::new(kind, side.into(), 0.3, index, 1));
    }
}

/// Lo que la pieza movida defiende, ataca o controla y antes no.
fn new_influence(index: usize, line: &Line, moved: Square, found: &mut Vec<Found>) {
    let (before, after) = (line.board(0), line.board(1));
    let side = line.positions[0].turn();
    let (Some(from), Some(piece)) = (line.moves[0].from(), piece_at(after, moved)) else {
        return;
    };
    let gained = after.attacks_from(moved) & !before.attacks_from(from);
    let mut without = after.clone();
    without.discard_piece_at(moved);
    for square in gained & after.by_color(side) & !after.kings() {
        // Solo cuenta defender lo que sin esa pieza se perdería, o reforzar un
        // peón central atacado.
        let falls = |board: &Board| exchange(board, square, !side).is_some_and(|gain| gain > 0);
        let central =
            matches!(square.file(), File::D | File::E) && after.role_at(square) == Some(Role::Pawn);
        // Tapar la línea de ataque no es defender: la pieza ya no está atacada.
        let attacked = exchange(after, square, !side).is_some();
        let helps = attacked && !falls(after) && (falls(&without) || central);
        if let (true, Some(target)) = (helps, piece_at(after, square)) {
            let defender = piece.clone();
            let kind = FactKind::Defense { defender, target };
            found.push(Found::new(kind, side.into(), 0.26, index, 1));
        }
    }
    if after.role_at(moved) == Some(Role::Pawn) {
        space(index, line, 1, found);
        return;
    }
    // La dama y las torres atacan peones defendidos sin que signifique nada.
    if matches!(line.moves[0].role(), Role::Knight | Role::Bishop) {
        let wins = |square| exchange_from(after, moved, square).is_some_and(|gain| gain > 0);
        let targets: Vec<PieceAt> = (gained & after.by_color(!side) & after.pawns())
            .into_iter()
            .filter(|square| !wins(*square))
            .filter_map(|square| piece_at(after, square))
            .collect();
        if !targets.is_empty() {
            let attacker = piece.clone();
            let kind = FactKind::Pressure { attacker, targets };
            found.push(Found::new(kind, side.into(), 0.22, index, 1));
        }
    }
    // Controlar una casilla que ya se controlaba, o la que se acaba de dejar, no
    // es una mejora.
    let is_new = |square: Square| {
        Some(square) != line.moves[0].from()
            && after.piece_at(square).is_none()
            && before
                .attacks_to(square, side, before.occupied())
                .is_empty()
    };
    for square in gained
        .into_iter()
        .filter(|sq| is_weak(after, *sq, !side) && is_new(*sq))
    {
        let kind = FactKind::WeakSquare {
            square: square.into(),
            controllers: vec![piece.clone()],
        };
        let central = matches!(square.file(), File::C | File::D | File::E | File::F);
        let weight = if central { 0.27 } else { 0.22 };
        found.push(Found::new(kind, side.into(), weight, index, 1));
    }
}

/// Casilla de campo rival delante de un peón de `owner` que ningún otro peón suyo
/// puede ya defender.
fn is_weak(board: &Board, square: Square, owner: Color) -> bool {
    let depth = |sq: Square| sq.rank().distance(owner.fold_wb(Rank::First, Rank::Eighth));
    let pawns = board.pawns() & board.by_color(owner);
    let behind = |distance: u32| {
        pawns.into_iter().any(|pawn| {
            pawn.file().distance(square.file()) == distance && depth(pawn) < depth(square)
        })
    };
    matches!(depth(square), 2 | 3) && behind(0) && !behind(1)
}

/// El peón que mueve en la jugada `ply` queda a salvo en campo rival.
fn space(index: usize, line: &Line, ply: usize, found: &mut Vec<Found>) {
    let (mv, after) = (line.moves[ply - 1], line.board(ply));
    let (moved, side) = (mv.to(), line.positions[ply - 1].turn());
    let Some(pawn) = piece_at(after, moved) else {
        return;
    };
    let first = side.fold_wb(Rank::First, Rank::Eighth);
    let safe = exchange(after, moved, !side).is_none_or(|gain| gain <= 0);
    let advanced = matches!(moved.rank().distance(first), 4 | 5);
    if mv.is_capture() || !advanced || !safe {
        return;
    }
    let squares = attacks::pawn_attacks(side, moved)
        .into_iter()
        .map(Into::into)
        .collect();
    let kind = FactKind::SpaceGain { pawn, squares };
    found.push(Found::new(kind, side.into(), 0.3, index, ply));
}

/// La jugada, o la respuesta, suma una pieza al ataque contra el rey. Hacen
/// falta al menos dos y que una sea la dama.
fn king_attack(index: usize, line: &Line, found: &mut Vec<Found>) {
    for ply in 1..=line.moves.len().min(2) {
        let board = line.board(ply);
        let side = !line.positions[ply].turn();
        let Some(king) = board.king_of(!side) else {
            continue;
        };
        let ring = attacks::king_attacks(king) | Bitboard::from_square(king);
        let pressing = |board: &Board, square: Square| (board.attacks_from(square) & ring).any();
        let moved = landing(line.moves[ply - 1]);
        let joined = line.moves[ply - 1]
            .from()
            .is_some_and(|from| !pressing(line.board(ply - 1), from));
        let pieces = board.by_color(side) & !board.pawns() & !board.kings();
        let attackers: Bitboard = pieces
            .into_iter()
            .filter(|sq| pressing(board, *sq))
            .collect();
        let strong = attackers.count() >= 2 && (attackers & board.queens()).any();
        let (true, true, true, Some(king)) = (
            joined,
            strong,
            attackers.contains(moved),
            piece_at(board, king),
        ) else {
            continue;
        };
        let kind = FactKind::KingUnderAttack {
            king,
            attackers: attackers
                .into_iter()
                .filter_map(|sq| piece_at(board, sq))
                .collect(),
        };
        found.push(Found::new(kind, side.into(), 0.36, index, ply));
    }
}

pub fn on_open_file(board: &Board, square: Square) -> bool {
    matches!(board.role_at(square), Some(Role::Rook | Role::Queen))
        && board.pawns().count() >= OPEN_FILE_PAWNS
        && (board.pawns() & Bitboard::from_file(square.file())).is_empty()
}

/// Caballo o alfil en campo rival, defendido por un peón y al que ningún peón
/// enemigo podrá ya echar.
pub fn is_outpost(board: &Board, square: Square, side: Color) -> bool {
    let minor = matches!(board.role_at(square), Some(Role::Knight | Role::Bishop));
    let first = side.fold_wb(Rank::First, Rank::Eighth);
    let advanced = (4..=5).contains(&square.rank().distance(first));
    let own_pawns = board.pawns() & board.by_color(side);
    let defended = (attacks::pawn_attacks(!side, square) & own_pawns).any();
    minor && advanced && defended && !can_be_chased(board, square, side)
}

/// Un peón rival puede llegar a atacar la casilla.
fn can_be_chased(board: &Board, square: Square, side: Color) -> bool {
    let first = side.fold_wb(Rank::First, Rank::Eighth);
    let enemy_pawns = board.pawns() & board.by_color(!side);
    enemy_pawns.into_iter().any(|pawn| {
        pawn.file().distance(square.file()) == 1
            && pawn.rank().distance(first) > square.rank().distance(first)
    })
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

/// Sin damas ni muchas piezas, el rey deja de esconderse.
fn active_king(index: usize, line: &Line, moved: Square, found: &mut Vec<Found>) {
    let after = line.board(1);
    let pieces = after.occupied() & !after.pawns() & !after.kings();
    let (Role::King, Some(from)) = (line.moves[0].role(), line.moves[0].from()) else {
        return;
    };
    let is_endgame = after.queens().is_empty() && pieces.count() <= ENDGAME_PIECES;
    if !is_endgame || line.moves[0].is_castle() || to_center(moved) >= to_center(from) {
        return;
    }
    if let Some(king) = piece_at(after, moved) {
        let side = line.positions[0].turn().into();
        let kind = FactKind::ActiveKing { king };
        found.push(Found::new(kind, side, 0.24, index, 1));
    }
}

/// Pasos de rey hasta la casilla central más cercana.
fn to_center(square: Square) -> u32 {
    [Square::D4, Square::E4, Square::D5, Square::E5]
        .into_iter()
        .map(|center| square.distance(center))
        .min()
        .unwrap_or_default()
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
fn king_shelter(
    index: usize,
    before: &Board,
    after: &Board,
    ply: usize,
    color: Color,
    found: &mut Vec<Found>,
) {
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
            found.push(Found::new(kind, (!color).into(), 0.35, index, ply));
        }
    }
    let kind = FactKind::MissingKingShield {
        king,
        squares: squares.into_iter().map(Into::into).collect(),
    };
    found.push(Found::new(kind, (!color).into(), 0.32, index, ply));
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

pub fn piece_at(board: &Board, square: Square) -> Option<PieceAt> {
    board
        .piece_at(square)
        .map(|piece| PieceAt::new(piece, square))
}
