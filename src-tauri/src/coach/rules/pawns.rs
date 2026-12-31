//! Estructura de peones: aislado, doblado, retrasado, pasado y ruptura.

use shakmaty::{attacks, Bitboard, Board, Color, File, Piece, Position, Rank, Role, Square};

use super::Found;
use crate::{board::exchange, line::Line, FactKind, PieceAt};

/// Jugadas iniciales de la variante en las que una ruptura aún es relevante.
const BREAK_PLIES: usize = 3;
/// Medias jugadas que tiene que durar un cambio de estructura.
const LASTING_PLIES: usize = 6;

pub fn find(index: usize, line: &Line, end: usize, found: &mut Vec<Found>) {
    for ply in 0..line.moves.len().min(BREAK_PLIES) {
        pawn_break(index, line, ply, found);
    }
    // La estructura se compara cuando la variante se calma: a mitad de un
    // cambio, un peón puede parecer aislado y dejar de serlo al recapturar.
    // Y tiene que seguir ahí unas jugadas después.
    let later = line.moves.len().min(end + LASTING_PLIES);
    let (before, after) = (features(line.board(0)), features(line.board(end)));
    let lasting = features(line.board(later));
    for feature in after {
        let is_in = |all: &[Feature]| all.iter().any(|other| other.same_file(&feature));
        if !is_in(&before) && is_in(&lasting) {
            let (favors, weight) = feature.value();
            found.push(Found::new(
                feature.kind(line.board(end)),
                favors.into(),
                weight,
                index,
                end,
            ));
        }
    }
    pushed_passer(index, line, found);
    minority_attack(index, line, found);
}

/// La propia jugada es una ruptura en un flanco donde el rival tiene más peones
/// y no está su rey: busca dejarle uno débil.
fn minority_attack(index: usize, line: &Line, found: &mut Vec<Found>) {
    let (mv, board) = (line.moves[0], line.board(1));
    let side = line.positions[0].turn();
    let wings = [[File::A, File::B, File::C], [File::F, File::G, File::H]];
    let Some(wing) = wings.iter().find(|wing| wing.contains(&mv.to().file())) else {
        return;
    };
    let on_wing = |color| -> Vec<PieceAt> {
        pawns(board, color)
            .into_iter()
            .filter(|pawn| wing.contains(&pawn.file()))
            .map(|pawn| PieceAt::new(Color::pawn(color), pawn))
            .collect()
    };
    let (own, rivals) = (on_wing(side), on_wing(!side));
    let hits = (attacks::pawn_attacks(side, mv.to()) & pawns(board, !side))
        .into_iter()
        .any(|target| wing.contains(&target.file()));
    let rival_king = board
        .king_of(!side)
        .is_some_and(|king| wing.contains(&king.file()));
    if mv.role() != Role::Pawn || mv.is_capture() || !hits || rival_king {
        return;
    }
    if own.len() >= 2 && own.len() < rivals.len() {
        let kind = FactKind::MinorityAttack { own, rivals };
        found.push(Found::new(kind, side.into(), 0.34, index, 1));
    }
}

/// Peón de `color` aislado, retrasado o pasado que tiene `square` justo delante.
pub fn blockaded(board: &Board, color: Color, square: Square) -> Option<Square> {
    let pawn = square.offset(color.fold_wb(-8, 8))?;
    features(board)
        .into_iter()
        .any(|f| f.color == color && f.shape != Shape::Doubled && f.square == pawn)
        .then_some(pawn)
}

/// La variante avanza un peón que ataca a otro rival.
fn pawn_break(index: usize, line: &Line, ply: usize, found: &mut Vec<Found>) {
    let mv = line.moves[ply];
    let (Role::Pawn, false, Some(from)) = (mv.role(), mv.is_capture(), mv.from()) else {
        return;
    };
    let board = line.board(ply);
    let side = line.positions[ply].turn();
    let targets: Vec<PieceAt> = (attacks::pawn_attacks(side, mv.to()) & pawns(board, !side))
        .into_iter()
        .map(|sq| PieceAt::new((!side).pawn(), sq))
        .collect();
    if targets.is_empty() {
        return;
    }
    let kind = FactKind::PawnBreak {
        pawn: PieceAt::new(side.pawn(), from),
        to: mv.to().into(),
        targets,
    };
    found.push(Found::new(kind, side.into(), 0.35, index, ply));
}

/// La propia jugada adelanta un peón que ya era pasado. No es un cambio de
/// estructura, pero en un final suele ser la idea.
fn pushed_passer(index: usize, line: &Line, found: &mut Vec<Found>) {
    let mv = line.moves[0];
    let side = line.positions[0].turn();
    let board = line.board(1);
    if mv.role() == Role::Pawn
        && !mv.is_promotion()
        && is_passed(board, mv.to(), side)
        && exchange(board, mv.to(), !side).is_none()
    {
        let kind = FactKind::PassedPawn {
            pawn: PieceAt::new(side.pawn(), mv.to()),
        };
        found.push(Found::new(
            kind,
            side.into(),
            passer_weight(mv.to(), side),
            index,
            1,
        ));
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Shape {
    Isolated,
    Doubled,
    Backward,
    Passed,
}

#[derive(Clone, Copy)]
struct Feature {
    shape: Shape,
    color: Color,
    square: Square,
}

impl Feature {
    fn same_file(&self, other: &Self) -> bool {
        self.shape == other.shape
            && self.color == other.color
            && self.square.file() == other.square.file()
    }

    /// A quién beneficia y cuánto pesa.
    fn value(self) -> (Color, f32) {
        match self.shape {
            Shape::Passed => (self.color, passer_weight(self.square, self.color)),
            // Dice más que sus peones aislados, que suelen venir a la vez.
            Shape::Doubled => (!self.color, 0.27),
            _ => (!self.color, 0.25),
        }
    }

    fn kind(self, board: &Board) -> FactKind {
        let pawn = PieceAt::new(self.color.pawn(), self.square);
        match self.shape {
            Shape::Isolated => FactKind::IsolatedPawn { pawn },
            Shape::Backward => FactKind::BackwardPawn { pawn },
            Shape::Passed => FactKind::PassedPawn { pawn },
            Shape::Doubled => FactKind::DoubledPawns {
                pawns: (pawns(board, self.color) & Bitboard::from_file(self.square.file()))
                    .into_iter()
                    .map(|sq| PieceAt::new(self.color.pawn(), sq))
                    .collect(),
            },
        }
    }
}

/// Peones de `color` aislados, doblados o retrasados entre los de `squares`.
pub fn weak_pawns(board: &Board, color: Color, squares: Bitboard) -> Vec<FactKind> {
    features(board)
        .into_iter()
        .filter(|f| f.color == color && f.shape != Shape::Passed && squares.contains(f.square))
        .map(|f| f.kind(board))
        .collect()
}

fn features(board: &Board) -> Vec<Feature> {
    let mut found = Vec::new();
    for color in Color::ALL {
        let own = pawns(board, color);
        for square in own {
            let mut add = |shape| {
                found.push(Feature {
                    shape,
                    color,
                    square,
                })
            };
            if (own & neighbours(square.file())).is_empty() {
                add(Shape::Isolated);
            } else if is_backward(board, square, color) {
                add(Shape::Backward);
            }
            if is_passed(board, square, color) {
                add(Shape::Passed);
            }
        }
        for file in File::ALL {
            let stacked = own & Bitboard::from_file(file);
            if let (true, Some(square)) = (stacked.more_than_one(), stacked.first()) {
                found.push(Feature {
                    shape: Shape::Doubled,
                    color,
                    square,
                });
            }
        }
    }
    found
}

/// Ningún peón vecino puede ya defenderlo y un peón rival domina la casilla a
/// la que tendría que avanzar.
fn is_backward(board: &Board, square: Square, color: Color) -> bool {
    let supporters = pawns(board, color) & neighbours(square.file());
    let ahead_of_all = supporters
        .into_iter()
        .all(|other| advance(other, color) > advance(square, color));
    let Some(stop) = square.offset(color.fold_wb(8, -8)) else {
        return false;
    };
    let stop_is_controlled = (attacks::pawn_attacks(color, stop) & pawns(board, !color)).any();
    ahead_of_all && stop_is_controlled
}

/// Ningún peón rival delante, ni en su columna ni en las vecinas, y ningún
/// peón propio que lo tape.
fn is_passed(board: &Board, square: Square, color: Color) -> bool {
    let file = Bitboard::from_file(square.file());
    let ahead = |bb: Bitboard| {
        bb.into_iter()
            .any(|other| advance(other, color) > advance(square, color))
    };
    !ahead(pawns(board, !color) & (file | neighbours(square.file())))
        && !ahead(pawns(board, color) & file)
}

fn passer_weight(square: Square, color: Color) -> f32 {
    0.3 + 0.08 * advance(square, color).saturating_sub(2) as f32
}

/// Filas recorridas desde la primera propia: 1 en la inicial, 6 en séptima.
fn advance(square: Square, color: Color) -> u32 {
    let first = color.fold_wb(Rank::First, Rank::Eighth);
    square.rank().distance(first)
}

fn neighbours(file: File) -> Bitboard {
    [file.offset(-1), file.offset(1)]
        .into_iter()
        .flatten()
        .fold(Bitboard::EMPTY, |all, file| all | Bitboard::from_file(file))
}

fn pawns(board: &Board, color: Color) -> Bitboard {
    board.by_piece(Piece {
        color,
        role: Role::Pawn,
    })
}
