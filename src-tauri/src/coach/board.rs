//! Primitivas sobre el tablero que comparten las reglas y el verificador.
//!
//! Trabajan con [`Board`] y no con la posición completa para poder preguntar
//! «¿qué pasaría si capturase este bando?» sin importar a quién le toque ni si
//! hay un jaque de por medio.

use shakmaty::{attacks, Bitboard, Board, Color, Rank, Role, Square};

/// Valor clásico de las piezas, en centésimas de peón. El rey vale más que
/// todo lo demás junto para que nunca salga rentable cambiarlo.
pub const fn value(role: Role) -> i32 {
    match role {
        Role::Pawn => 100,
        Role::Knight | Role::Bishop => 300,
        Role::Rook => 500,
        Role::Queen => 900,
        Role::King => 20_000,
    }
}

/// Material total de un bando, sin contar el rey.
pub fn material(board: &Board, color: Color) -> i32 {
    board
        .by_color(color)
        .into_iter()
        .filter_map(|sq| board.role_at(sq))
        .filter(|role| *role != Role::King)
        .map(value)
        .sum()
}

/// Ventaja material de `color`.
pub fn balance(board: &Board, color: Color) -> i32 {
    material(board, color) - material(board, !color)
}

/// Si la pieza de `from` está clavada contra su rey y `to` la saca del rayo.
fn leaves_king_exposed(board: &Board, from: Square, to: Square, color: Color) -> bool {
    let Some(king) = board.king_of(color) else {
        return false;
    };
    if from == king {
        return false;
    }
    let mut occupied = board.occupied();
    occupied.discard(from);
    occupied.add(to);
    let mut attackers = attackers_with(board, king, !color, occupied);
    attackers.discard(to);
    // Un jaque que ya existía no lo provoca esta jugada.
    let before = board.attacks_to(king, !color, board.occupied());
    (attackers & !before).any()
}

fn attackers_with(board: &Board, sq: Square, color: Color, occupied: Bitboard) -> Bitboard {
    board.attacks_to(sq, color, occupied) & occupied
}

/// Piezas de `color` que pueden capturar de verdad en `sq`.
pub fn attackers(board: &Board, sq: Square, color: Color) -> Bitboard {
    let mut result = Bitboard::EMPTY;
    let defended = board.attacks_to(sq, !color, board.occupied()).any();
    for from in board.attacks_to(sq, color, board.occupied()) {
        let is_king = board.role_at(from) == Some(Role::King);
        if (is_king && defended) || leaves_king_exposed(board, from, sq, color) {
            continue;
        }
        result.add(from);
    }
    result
}

/// Saldo para `color` de capturar en `sq` con la pieza de `from`, si después
/// ambos bandos recapturan solo mientras les conviene.
pub fn exchange_from(board: &Board, from: Square, sq: Square) -> Option<i32> {
    let piece = board.piece_at(from)?;
    let victim = board.piece_at(sq).filter(|v| v.color != piece.color)?;
    if !attackers(board, sq, piece.color).contains(from) {
        return None;
    }
    let mut after = board.clone();
    after.discard_piece_at(from);
    let promotes =
        piece.role == Role::Pawn && sq.rank() == piece.color.fold_wb(Rank::Eighth, Rank::First);
    let landed = if promotes {
        Role::Queen.of(piece.color)
    } else {
        piece
    };
    after.set_piece_at(sq, landed);
    let promotion_gain = if promotes {
        value(Role::Queen) - value(Role::Pawn)
    } else {
        0
    };
    let reply = exchange(&after, sq, !piece.color).map_or(0, |gain| gain.max(0));
    Some(value(victim.role) + promotion_gain - reply)
}

/// Saldo de la secuencia de cambios en `sq` que empieza `color` con su
/// atacante menos valioso. `None` si no puede capturar; puede ser negativo.
pub fn exchange(board: &Board, sq: Square, color: Color) -> Option<i32> {
    let from = attackers(board, sq, color)
        .into_iter()
        .min_by_key(|from| board.role_at(*from).map_or(i32::MAX, value))?;
    exchange_from(board, from, sq)
}

/// Una pieza que el rival puede capturar ganando material.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Loose {
    pub square: Square,
    pub role: Role,
    /// Lo que gana el rival, en centésimas de peón.
    pub gain: i32,
}

/// Piezas de `color` que el rival capturaría con ganancia, de más a menos.
/// El rey no entra: un jaque no es una pieza colgada.
pub fn loose_pieces(board: &Board, color: Color) -> Vec<Loose> {
    let mut loose: Vec<Loose> = board
        .by_color(color)
        .into_iter()
        .filter_map(|square| {
            let role = board.role_at(square).filter(|r| *r != Role::King)?;
            let gain = exchange(board, square, !color).filter(|g| *g > 0)?;
            Some(Loose { square, role, gain })
        })
        .collect();
    loose.sort_by_key(|l| std::cmp::Reverse(l.gain));
    loose
}

/// Objetivos que la pieza de `from` amenaza de verdad: el rey, o piezas cuya
/// captura gana material.
pub fn real_targets(board: &Board, from: Square) -> Vec<Square> {
    let Some(piece) = board.piece_at(from) else {
        return Vec::new();
    };
    (board.attacks_from(from) & board.by_color(!piece.color))
        .into_iter()
        .filter(|sq| {
            board.role_at(*sq) == Some(Role::King)
                || exchange_from(board, from, *sq).is_some_and(|gain| gain > 0)
        })
        .collect()
}

/// Una pieza de línea que mira a través de otra hacia una tercera.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Xray {
    pub slider: Square,
    pub front: Square,
    pub back: Square,
}

/// Pares de piezas de `victim` alineadas ante una pieza de línea rival, con
/// solo la primera de por medio.
pub fn xrays(board: &Board, victim: Color) -> Vec<Xray> {
    let mut found = Vec::new();
    for slider in board.by_color(!victim) & board.sliders() {
        let direct = board.attacks_from(slider);
        for front in direct & board.by_color(victim) {
            let mut occupied = board.occupied();
            occupied.discard(front);
            let Some(piece) = board.piece_at(slider) else {
                continue;
            };
            let through = attacks::attacks(slider, piece, occupied) & !direct;
            for back in through & board.by_color(victim) {
                if attacks::aligned(slider, front, back) {
                    found.push(Xray {
                        slider,
                        front,
                        back,
                    });
                }
            }
        }
    }
    found
}
