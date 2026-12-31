//! Jugadas y piezas escritas en el idioma del usuario.

use shakmaty::{san::SanPlus, Color, Position};

use crate::{line::Line, Language, PieceAt, Role, Side};

/// Inicial de una pieza en notación algebraica.
fn letter(language: Language, english: char) -> char {
    match (language, english) {
        (Language::En, c) => c,
        (Language::Es, 'K') => 'R',
        (Language::Es, 'Q') => 'D',
        (Language::Es, 'R') => 'T',
        (Language::Es, 'B') => 'A',
        (Language::Es, 'N') => 'C',
        (Language::Es, c) => c,
    }
}

/// La jugada `ply` (desde 0) de la variante, sin número: `Cxe5`.
pub fn san(line: &Line, ply: usize, language: Language) -> String {
    let position = line.positions[ply].clone();
    SanPlus::from_move(position, line.moves[ply])
        .to_string()
        .chars()
        .map(|c| letter(language, c))
        .collect()
}

/// Jugadas `from..to` con su numeración: `9.h3 e4 10.Ae2`.
pub fn sequence(line: &Line, from: usize, to: usize, language: Language) -> String {
    let mut text = String::new();
    for ply in from..to {
        let position = &line.positions[ply];
        if ply > from {
            text.push(' ');
        }
        match position.turn() {
            Color::White => text.push_str(&format!("{}.", position.fullmoves())),
            Color::Black if ply == from => text.push_str(&format!("{}...", position.fullmoves())),
            Color::Black => {}
        }
        text.push_str(&san(line, ply, language));
    }
    text
}

pub fn role_name(role: Role, language: Language) -> &'static str {
    match (language, role) {
        (Language::Es, Role::Pawn) => "peón",
        (Language::Es, Role::Knight) => "caballo",
        (Language::Es, Role::Bishop) => "alfil",
        (Language::Es, Role::Rook) => "torre",
        (Language::Es, Role::Queen) => "dama",
        (Language::Es, Role::King) => "rey",
        (Language::En, Role::Pawn) => "pawn",
        (Language::En, Role::Knight) => "knight",
        (Language::En, Role::Bishop) => "bishop",
        (Language::En, Role::Rook) => "rook",
        (Language::En, Role::Queen) => "queen",
        (Language::En, Role::King) => "king",
    }
}

fn is_feminine(role: Role) -> bool {
    matches!(role, Role::Rook | Role::Queen)
}

/// «tu alfil de d3» si es de quien juega; «el alfil de d3» si es del rival.
pub fn piece(piece: &PieceAt, mover: Side, language: Language) -> String {
    let name = role_name(piece.role, language);
    let square = piece.square.as_str();
    match (language, piece.side == mover, is_feminine(piece.role)) {
        (Language::Es, true, _) => format!("tu {name} de {square}"),
        (Language::Es, false, true) => format!("la {name} de {square}"),
        (Language::Es, false, false) => format!("el {name} de {square}"),
        (Language::En, true, _) => format!("your {name} on {square}"),
        (Language::En, false, _) => format!("the {name} on {square}"),
    }
}

/// «un caballo y dos peones».
pub fn count(roles: &[Role], language: Language) -> String {
    let mut parts = Vec::new();
    for role in [
        Role::Queen,
        Role::Rook,
        Role::Bishop,
        Role::Knight,
        Role::Pawn,
    ] {
        let amount = roles.iter().filter(|r| **r == role).count();
        let name = role_name(role, language);
        let plural = match (language, role) {
            (Language::Es, Role::Pawn) => "peones".to_owned(),
            (Language::Es, Role::Bishop) => "alfiles".to_owned(),
            _ => format!("{name}s"),
        };
        parts.extend(match (language, amount) {
            (_, 0) => None,
            (Language::Es, 1) if is_feminine(role) => Some(format!("una {name}")),
            (Language::Es, 1) => Some(format!("un {name}")),
            (Language::En, 1) => Some(format!("a {name}")),
            (Language::Es, 2) => Some(format!("dos {plural}")),
            (Language::En, 2) => Some(format!("two {plural}")),
            (_, n) => Some(format!("{n} {plural}")),
        });
    }
    join(&parts, language)
}

/// «a, b y c».
pub fn join(parts: &[String], language: Language) -> String {
    let and = match language {
        Language::Es => "y",
        Language::En => "and",
    };
    match parts {
        [] => String::new(),
        [only] => only.clone(),
        [first @ .., last] => format!("{} {and} {last}", first.join(", ")),
    }
}

/// «a» + «el alfil» = «al alfil».
pub fn to(object: &str) -> String {
    match object.strip_prefix("el ") {
        Some(rest) => format!("al {rest}"),
        None => format!("a {object}"),
    }
}

/// «de» + «el rey» = «del rey».
pub fn of(object: &str) -> String {
    match object.strip_prefix("el ") {
        Some(rest) => format!("del {rest}"),
        None => format!("de {object}"),
    }
}
