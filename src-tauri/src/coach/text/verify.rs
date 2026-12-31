//! Verificador: contrasta cada frase de la IA con los hechos que cita.
//!
//! Ante la duda rechaza. Una frase buena descartada cuesta un reintento o caer
//! en la plantilla; una falsa aceptada cuesta la confianza en la app.

use std::{collections::HashSet, sync::LazyLock};

use regex::Regex;

use super::{notation::san, phrases::Phrases};
use crate::{Fact, FactKind, Grade, Language, PieceAt, Role, Sentence, Verdict};

#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum Rejection {
    #[error("cites no known fact")]
    NoFact,
    #[error("{0} is not in any variation")]
    UnknownMove(String),
    #[error("there is no {0} in the cited facts")]
    WrongPiece(String),
    #[error("square {0} is not in the cited facts")]
    UnknownSquare(String),
    #[error("number {0} is not in the cited facts")]
    UnknownNumber(String),
    #[error("\"{0}\" does not match the verdict")]
    WrongTone(String),
    #[error("\"{0}\" is not supported by the cited facts")]
    Unsupported(String),
    #[error("\"{0}\" contradicts who benefits")]
    WrongSide(String),
}

/// Todo lo que está mal en la frase, para poder pedir una corrección concreta.
pub fn check(
    sentence: &Sentence,
    facts: &[&Fact],
    verdict: &Verdict,
    phrases: &Phrases,
) -> Vec<Rejection> {
    let cited: Vec<&Fact> = facts
        .iter()
        .copied()
        .filter(|f| sentence.fact_ids.contains(&f.id))
        .collect();
    if cited.is_empty() || cited.len() != sentence.fact_ids.len() {
        return vec![Rejection::NoFact];
    }
    let mut problems = Vec::new();
    let text = sentence.text.to_lowercase();
    let without_moves = moves(&sentence.text, phrases, &mut problems);
    pieces(&without_moves, &cited, phrases, &mut problems);
    numbers(&without_moves, &cited, &mut problems);
    tone(&text, verdict, phrases.language, &mut problems);
    concepts(&text, &cited, phrases.language, &mut problems);
    winners(&text, &cited, phrases, &mut problems);
    problems
}

static MOVE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?:\d+\s*\.(?:\s*\.\.|\s*…)?\s*|(?:\.\.\.|…)\s*)?\b(?:O-O(?:-O)?|0-0(?:-0)?|[KQRBNDTAC][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8](?:=[QRBNDTAC])?|[a-h][18]=[QRBNDTAC])[+#]?",
    )
    .expect("valid regex")
});

/// Peón que avanza escrito con su número o con puntos: `9...e4`, `9.e4`.
static NUMBERED_PAWN: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?:\d+\s*\.(?:\s*\.\.|\s*…)?\s*|(?:\.\.\.|…)\s*)([a-h][1-8])\b[+#]?")
        .expect("valid regex")
});

static LEADING_NUMBER: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^[\d\s.…]+").expect("valid regex"));

static SQUARE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\b[a-h][1-8]\b").expect("valid regex"));

static NUMBER: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\d+").expect("valid regex"));

/// Comprueba las jugadas y devuelve el texto sin ellas. Una jugada vale si el
/// motor la juega en alguna variante: así es legal en su posición.
fn moves(text: &str, phrases: &Phrases, problems: &mut Vec<Rejection>) -> String {
    let known: HashSet<String> = phrases
        .lines
        .iter()
        .flat_map(|line| (0..line.moves.len()).map(move |ply| (line, ply)))
        .map(|(line, ply)| bare(&san(line, ply, phrases.language)))
        .collect();
    let mut rest = text.to_owned();
    for pattern in [&*MOVE, &*NUMBERED_PAWN] {
        for found in pattern.find_iter(&rest.clone()) {
            let written = bare(found.as_str());
            if !known.contains(&written) {
                problems.push(Rejection::UnknownMove(written));
            }
        }
        rest = pattern.replace_all(&rest, " ").into_owned();
    }
    // Un avance suelto, como «e4», también puede ser una jugada conocida.
    // Pero si lo precede una pieza («alfil de e4») se deja para `pieces`.
    rest
}

/// La jugada sin número, jaque ni adornos.
fn bare(mv: &str) -> String {
    LEADING_NUMBER
        .replace(mv, "")
        .trim_end_matches(['+', '#'])
        .replace('0', "O")
}

static PIECE_ES: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)\b(pe[oó]n|caballo|alfil|torre|dama|reina|rey)(?:\s+\w+)?\s+(?:de|en)\s+([a-h][1-8])\b")
        .expect("valid regex")
});
static PIECE_EN: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?i)\b(?:(pawn|knight|bishop|rook|queen|king)\s+(?:on|at|from)\s+([a-h][1-8])|([a-h][1-8])[\s-](pawn|knight|bishop|rook|queen|king))\b",
    )
    .expect("valid regex")
});

fn pieces(text: &str, cited: &[&Fact], phrases: &Phrases, problems: &mut Vec<Rejection>) {
    let pattern = match phrases.language {
        Language::Es => &*PIECE_ES,
        Language::En => &*PIECE_EN,
    };
    for found in pattern.captures_iter(text) {
        let (name, square) = match (found.get(1), found.get(2), found.get(3), found.get(4)) {
            (Some(name), Some(square), _, _) => (name.as_str(), square.as_str()),
            (_, _, Some(square), Some(name)) => (name.as_str(), square.as_str()),
            _ => continue,
        };
        let stands_there = role(name)
            .is_some_and(|role| cited.iter().any(|fact| stands(fact, role, square, phrases)));
        if !stands_there {
            problems.push(Rejection::WrongPiece(format!("{name} {square}")));
        }
    }
    // Casillas sueltas: tienen que salir en un hecho citado o ser el destino de
    // una jugada de su línea.
    let rest = pattern.replace_all(text, " ");
    for square in SQUARE.find_iter(&rest) {
        let square = square.as_str();
        if !cited.iter().any(|fact| mentions(fact, square, phrases)) {
            problems.push(Rejection::UnknownSquare(square.into()));
        }
    }
}

fn role(name: &str) -> Option<Role> {
    Some(match name.to_lowercase().as_str() {
        "peón" | "peon" | "pawn" => Role::Pawn,
        "caballo" | "knight" => Role::Knight,
        "alfil" | "bishop" => Role::Bishop,
        "torre" | "rook" => Role::Rook,
        "dama" | "reina" | "queen" => Role::Queen,
        "rey" | "king" => Role::King,
        _ => return None,
    })
}

/// La pieza está en esa casilla en la posición del hecho o en la anterior, que
/// es desde donde se cuenta el movimiento.
fn stands(fact: &Fact, role: Role, square: &str, phrases: &Phrases) -> bool {
    let line = &phrases.lines[usize::from(fact.evidence.line)];
    let ply = usize::from(fact.evidence.ply);
    let Ok(square) = square.parse::<shakmaty::Square>() else {
        return false;
    };
    (ply.saturating_sub(1)..=ply)
        .any(|ply| line.board(ply).role_at(square).map(Role::from) == Some(role))
}

fn mentions(fact: &Fact, square: &str, phrases: &Phrases) -> bool {
    let line = &phrases.lines[usize::from(fact.evidence.line)];
    let ply = usize::from(fact.evidence.ply);
    fact_pieces(&fact.kind)
        .iter()
        .any(|piece| piece.square.as_str() == square)
        || matches!(&fact.kind, FactKind::PawnBreak { to, .. } if to.as_str() == square)
        || line.moves[..ply].iter().any(|mv| {
            crate::line::landing(*mv).to_string() == square
                || mv.from().is_some_and(|from| from.to_string() == square)
        })
}

fn fact_pieces(kind: &FactKind) -> Vec<&PieceAt> {
    match kind {
        FactKind::HangingPiece { piece, attackers } => {
            std::iter::once(piece).chain(attackers).collect()
        }
        FactKind::Fork { attacker, targets } => std::iter::once(attacker).chain(targets).collect(),
        FactKind::Pin {
            attacker,
            pinned,
            behind,
        } => vec![attacker, pinned, behind],
        FactKind::Skewer {
            attacker,
            target,
            behind,
        } => vec![attacker, target, behind],
        FactKind::Promotion { piece } => vec![piece],
        FactKind::Castling { king } => vec![king],
        FactKind::DiscoveredAttack {
            moved,
            attacker,
            target,
        } => vec![moved, attacker, target],
        FactKind::PawnBreak { pawn, targets, .. } => std::iter::once(pawn).chain(targets).collect(),
        FactKind::DoubledPawns { pawns } => pawns.iter().collect(),
        FactKind::IsolatedPawn { pawn }
        | FactKind::BackwardPawn { pawn }
        | FactKind::PassedPawn { pawn } => vec![pawn],
        FactKind::KingUnderAttack { king, attackers } => {
            std::iter::once(king).chain(attackers).collect()
        }
        FactKind::OpenFileNearKing { king, .. } | FactKind::MissingKingShield { king, .. } => {
            vec![king]
        }
        FactKind::Undeveloped { pieces } => pieces.iter().collect(),
        FactKind::Mobility { piece, .. }
        | FactKind::Outpost { piece }
        | FactKind::PieceOnOpenFile { piece } => vec![piece],
        FactKind::BadBishop { bishop, pawns } => std::iter::once(bishop).chain(pawns).collect(),
        FactKind::ForcedMate { .. }
        | FactKind::MaterialChange { .. }
        | FactKind::TablebaseResult { .. } => vec![],
    }
}

/// Fuera de jugadas y casillas, el único número con sentido es el del mate o el
/// de casillas disponibles. Evita evaluaciones y porcentajes inventados.
fn numbers(text: &str, cited: &[&Fact], problems: &mut Vec<Rejection>) {
    let text = SQUARE.replace_all(text, " ");
    for number in NUMBER.find_iter(&text) {
        let known = cited.iter().any(|fact| match &fact.kind {
            FactKind::ForcedMate { moves, .. } => moves.to_string() == number.as_str(),
            FactKind::Mobility { squares, .. } => squares.to_string() == number.as_str(),
            _ => false,
        });
        if !known {
            problems.push(Rejection::UnknownNumber(number.as_str().into()));
        }
    }
}

struct Lexicon {
    severe: Regex,
    mistake: Regex,
    praise: Regex,
    lose: Regex,
    win: Regex,
    concepts: Vec<(Regex, &'static [&'static str])>,
}

fn regex(pattern: &str) -> Regex {
    Regex::new(pattern).expect("valid regex")
}

/// Palabras que afirman algo concreto y los tipos de hecho que las respaldan.
/// Una lista vacía significa que ninguna regla de la app puede sostenerlas.
static ES: LazyLock<Lexicon> = LazyLock::new(|| Lexicon {
    severe: regex(
        r"error grave|desastr|catastr|garrafal|pierdes? la partida|partida perdida|posición perdida|decisiv",
    ),
    mistake: regex(r"\berror(?:es)?\b|\bmala jugada\b|\bfall[ao]\b|imprecisi|imprecis[ao]"),
    praise: regex(
        r"\bbuena jugada\b|\bmejor jugada\b|excelente|brillante|\bacierto\b|\bcorrecta\b|\bfuerte\b",
    ),
    lose: regex(r"\b(?:pierdes|perderás|perderías|pierdas|perder|has perdido)\b"),
    win: regex(r"\b(?:ganas|ganarás|ganarías|ganes|ganabas)\b"),
    concepts: vec![
        (
            regex(
                r"horquilla|tenedor|doble ataque|ataque doble|a la vez|al mismo tiempo|dos piezas",
            ),
            &["fork", "discovered"],
        ),
        (regex(r"\bclav(?:a|ada|ado|adas|ados|ar|ando)\b"), &["pin"]),
        (regex(r"descubiert"), &["discovered"]),
        (regex(r"\bmate\b"), &["mate"]),
        (regex(r"enfilad|rayos x"), &["skewer"]),
        (regex(r"\bcoron"), &["promotion", "passed"]),
        (regex(r"enro[cq]"), &["castling"]),
        (regex(r"aislad"), &["isolated"]),
        (regex(r"doblad"), &["doubled"]),
        (regex(r"retrasad"), &["backward"]),
        (regex(r"pasado"), &["passed"]),
        (regex(r"ruptura"), &["break"]),
        (regex(r"\btablas\b|juego perfecto"), &["tablebase"]),
        (
            regex(r"colgad|indefens|sin defensa|sin defender|desprotegid"),
            &["hanging"],
        ),
        (regex(r"desarroll"), &["undeveloped"]),
        (regex(r"columna"), &["file", "kingFile"]),
        (regex(r"casilla fuerte|puesto avanzado"), &["outpost"]),
        (regex(r"alfil malo"), &["badBishop"]),
        (
            regex(r"ataque al rey|rey expuesto|seguridad del rey|rey débil"),
            &["kingAttack", "kingShield", "kingFile"],
        ),
        (
            regex(
                r"sacrifi|zugzwang|iniciativa|compensaci|\bcentro\b|espacio|igualad|ventaja decisiva|sin compensación",
            ),
            &[],
        ),
    ],
});

static EN: LazyLock<Lexicon> = LazyLock::new(|| Lexicon {
    severe: regex(r"blunder|disast|catastroph|terrible|loses? the game|lost position|decisive"),
    mistake: regex(r"\bmistake\b|\berror\b|\bbad move\b|inaccura"),
    praise: regex(r"\bgood move\b|\bbest move\b|excellent|brilliant|\bstrong\b|\bcorrect\b"),
    lose: regex(r"\byou(?:'ll| will| would)? (?:lose|lost|end up losing)\b|\blosing\b"),
    win: regex(r"\byou(?:'ll| will| would| could)? (?:win|won|gain)\b"),
    concepts: vec![
        (
            regex(r"\bfork|double attack|at once|at the same time|simultaneously|both pieces"),
            &["fork", "discovered"],
        ),
        (regex(r"\bpin(?:s|ned|ning)?\b"), &["pin"]),
        (regex(r"discover|uncover"), &["discovered"]),
        (regex(r"\b(?:check)?mat(?:e|es|ing)\b"), &["mate"]),
        (regex(r"skewer|x-ray"), &["skewer"]),
        (regex(r"promot"), &["promotion", "passed"]),
        (regex(r"castl"), &["castling"]),
        (regex(r"isolated"), &["isolated"]),
        (regex(r"doubled"), &["doubled"]),
        (regex(r"backward"), &["backward"]),
        (regex(r"passed pawn"), &["passed"]),
        (regex(r"pawn break"), &["break"]),
        (regex(r"\bdraw|perfect play"), &["tablebase"]),
        (regex(r"hanging|undefended|unprotected"), &["hanging"]),
        (regex(r"develop"), &["undeveloped"]),
        (regex(r"[- ]file\b"), &["file", "kingFile"]),
        (regex(r"outpost"), &["outpost"]),
        (regex(r"bad bishop"), &["badBishop"]),
        (
            regex(r"attack on (?:the|your) king|exposed king|king safety"),
            &["kingAttack", "kingShield", "kingFile"],
        ),
        (
            regex(
                r"sacrific|zugzwang|initiative|compensation|\bcent(?:er|re)\b|\bspace\b|\bequal\b",
            ),
            &[],
        ),
    ],
});

fn lexicon(language: Language) -> &'static Lexicon {
    match language {
        Language::Es => &ES,
        Language::En => &EN,
    }
}

fn tag(kind: &FactKind) -> &'static str {
    match kind {
        FactKind::HangingPiece { .. } => "hanging",
        FactKind::Fork { .. } => "fork",
        FactKind::Pin { .. } => "pin",
        FactKind::Skewer { .. } => "skewer",
        FactKind::Promotion { .. } => "promotion",
        FactKind::Castling { .. } => "castling",
        FactKind::DiscoveredAttack { .. } => "discovered",
        FactKind::ForcedMate { .. } => "mate",
        FactKind::MaterialChange { .. } => "material",
        FactKind::TablebaseResult { .. } => "tablebase",
        FactKind::IsolatedPawn { .. } => "isolated",
        FactKind::DoubledPawns { .. } => "doubled",
        FactKind::BackwardPawn { .. } => "backward",
        FactKind::PassedPawn { .. } => "passed",
        FactKind::PawnBreak { .. } => "break",
        FactKind::OpenFileNearKing { .. } => "kingFile",
        FactKind::MissingKingShield { .. } => "kingShield",
        FactKind::KingUnderAttack { .. } => "kingAttack",
        FactKind::Undeveloped { .. } => "undeveloped",
        FactKind::Mobility { .. } => "mobility",
        FactKind::Outpost { .. } => "outpost",
        FactKind::BadBishop { .. } => "badBishop",
        FactKind::PieceOnOpenFile { .. } => "file",
    }
}

fn tone(text: &str, verdict: &Verdict, language: Language, problems: &mut Vec<Rejection>) {
    let words = lexicon(language);
    let mut reject = |pattern: &Regex| {
        if let Some(found) = pattern.find(text) {
            problems.push(Rejection::WrongTone(found.as_str().into()));
        }
    };
    match verdict.grade {
        Grade::Best | Grade::Good => {
            reject(&words.severe);
            reject(&words.mistake);
        }
        Grade::Inaccuracy | Grade::Mistake => reject(&words.severe),
        Grade::Blunder => {}
    }
    // Se puede elogiar la alternativa, así que solo se mira el juicio sobre la
    // jugada mala cuando la frase la llama buena sin compararla.
    if matches!(verdict.grade, Grade::Mistake | Grade::Blunder)
        && !words.mistake.is_match(text)
        && words.praise.is_match(text)
        && !text.contains("mejor")
        && !text.contains("better")
        && !text.contains("best")
    {
        reject(&words.praise);
    }
}

fn concepts(text: &str, cited: &[&Fact], language: Language, problems: &mut Vec<Rejection>) {
    for (pattern, backing) in &lexicon(language).concepts {
        let Some(found) = pattern.find(text) else {
            continue;
        };
        if !cited.iter().any(|fact| backing.contains(&tag(&fact.kind))) {
            problems.push(Rejection::Unsupported(found.as_str().into()));
        }
    }
}

/// «Pierdes» exige un hecho a favor del rival; «ganas», uno a favor propio.
/// Y lo que se gana o se pierde tiene que ser lo que dicen los hechos.
fn winners(text: &str, cited: &[&Fact], phrases: &Phrases, problems: &mut Vec<Rejection>) {
    let words = lexicon(phrases.language);
    for (pattern, wins) in [(&words.lose, false), (&words.win, true)] {
        let Some(found) = pattern.find(text) else {
            continue;
        };
        let supported = cited.iter().any(|fact| {
            (fact.favors == phrases.mover) == wins
                && matches!(
                    fact.kind,
                    FactKind::MaterialChange { .. }
                        | FactKind::HangingPiece { .. }
                        | FactKind::Fork { .. }
                        | FactKind::DiscoveredAttack { .. }
                        | FactKind::Skewer { .. }
                        | FactKind::Promotion { .. }
                        | FactKind::ForcedMate { .. }
                        | FactKind::TablebaseResult { .. }
                )
        });
        if !supported {
            problems.push(Rejection::WrongSide(found.as_str().into()));
            continue;
        }
        // La primera pieza nombrada tras el verbo es la que se gana o pierde.
        let after = &text[found.end()..];
        let named = after
            .split(|c: char| !c.is_alphabetic())
            .filter(|word| !word.is_empty())
            .take(4)
            .find_map(|word| {
                let singular = match word {
                    "peones" => "peón",
                    "alfiles" => "alfil",
                    other => other.trim_end_matches('s'),
                };
                role(singular)
            });
        if let Some(role) = named {
            if !cited
                .iter()
                .any(|fact| (fact.favors == phrases.mover) == wins && at_stake(fact, role, phrases))
            {
                problems.push(Rejection::WrongSide(format!("{} {role:?}", found.as_str())));
            }
        }
    }
}

/// El hecho pone en juego una pieza de ese tipo.
fn at_stake(fact: &Fact, role: Role, phrases: &Phrases) -> bool {
    match &fact.kind {
        FactKind::MaterialChange {
            captured_by_white,
            captured_by_black,
        } => {
            let gained = if fact.favors == crate::Side::White {
                captured_by_white
            } else {
                captured_by_black
            };
            gained.contains(&role)
        }
        FactKind::HangingPiece { piece, .. } => piece.role == role,
        FactKind::Fork { targets, .. } => targets.iter().any(|t| t.role == role),
        FactKind::DiscoveredAttack { target, .. } => target.role == role,
        _ => fact_pieces(&fact.kind)
            .iter()
            .any(|p| p.role == role && p.side != phrases.mover),
    }
}
