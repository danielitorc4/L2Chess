//! Verificador: compara lo que escribe la IA con la frase comprobada de la que
//! parte.
//!
//! La IA solo puede cambiar la forma. Las jugadas, las piezas y sus dueños, los
//! números y quién gana tienen que ser los mismos y en el mismo orden, y ninguna
//! palabra puede traer una idea nueva. Ante la duda rechaza: una frase buena
//! descartada cuesta caer en la plantilla; una falsa aceptada, la confianza.

use std::{collections::HashSet, sync::LazyLock};

use regex::Regex;

use crate::Language;

#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum Rejection {
    #[error("the moves must be exactly: {0}")]
    Moves(String),
    #[error("the pieces must be, in this order: {0}")]
    Pieces(String),
    #[error("the numbers must be the same")]
    Numbers,
    #[error("\"{0}\" is missing")]
    Missing(String),
    #[error("\"{0}\" adds something that is not in the original")]
    Added(String),
}

/// Todo lo que `text` cambia respecto a `source`. Vacío si dice lo mismo.
pub fn check(text: &str, source: &str, language: Language) -> Vec<Rejection> {
    let mut problems = Vec::new();
    let (text_moves, text) = take_moves(text);
    let (moves, source) = take_moves(source);
    if text_moves != moves {
        problems.push(Rejection::Moves(moves.join(" ")));
    }
    let (text, source) = (text.to_lowercase(), source.to_lowercase());
    let expected = pieces(&source, language);
    if pieces(&text, language) != expected {
        problems.push(Rejection::Pieces(expected.join(", ")));
    }
    // Sin casilla también importa el orden: «una torre a cambio de un alfil».
    let nouns = all(&ROLE, &source);
    if all(&ROLE, &text) != nouns {
        problems.push(Rejection::Pieces(nouns.join(", ")));
    }
    if all(&NUMBER, &text) != all(&NUMBER, &source) {
        problems.push(Rejection::Numbers);
    }

    // «Es un error, así que pierdes» invierte la causa.
    if let Some(found) = CONSEQUENCE.find(&text) {
        problems.push(Rejection::Added(found.as_str().into()));
    }

    let (known, words) = (words(&source), words(&text));
    let vocabulary = vocabulary(language);
    for key in vocabulary.keys {
        // Van en los dos textos o en ninguno: cambian el sentido.
        let (before, after) = (known.contains(key), words.contains(key));
        if before && !after {
            problems.push(Rejection::Missing((*key).into()));
        } else if after && !before {
            problems.push(Rejection::Added((*key).into()));
        }
    }
    let mut unknown: Vec<&str> = words
        .iter()
        .copied()
        .filter(|word| {
            !vocabulary.keys.contains(word)
                && !vocabulary.neutral.contains(word)
                && !known.iter().any(|other| same_root(word, other))
        })
        .collect();
    unknown.sort_unstable();
    problems.extend(unknown.into_iter().map(|w| Rejection::Added(w.into())));
    problems
}

static MOVE: LazyLock<Regex> = LazyLock::new(|| {
    // Con número o puntos delante también es jugada un avance de peón: «9.e4».
    // Sin ellos, una casilla suelta es solo una casilla.
    Regex::new(concat!(
        r"\d+\s*(?:\.\s*\.\s*\.|\.|…)\s*(?P<numbered>[KQRBNDTAC]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBNDTAC])?|[O0]-[O0](?:-[O0])?)[+#]?",
        r"|\b(?P<bare>[KQRBNDTAC][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8](?:=[QRBNDTAC])?|[a-h][18]=[QRBNDTAC]|[O0]-[O0](?:-[O0])?)[+#]?",
    ))
    .expect("valid regex")
});
/// Respuesta de las negras dentro de una secuencia: «9.h3 e4».
static REPLY: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^\s+(?P<reply>[a-h][1-8])[+#]?(?:$|[\s,.;:)])").expect("valid regex")
});
static SQUARE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\b[a-h][1-8]\b").expect("valid regex"));
static ROLE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(concat!(
        r"\b(?:peón|peones|caballos?|alfil|alfiles|torres?|damas?|rey",
        r"|pawns?|knights?|bishops?|rooks?|queens?|king)\b",
    ))
    .expect("valid regex")
});
static CONSEQUENCE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\b(?:así que|por lo que|so)\b").expect("valid regex"));
static NUMBER: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\b\d+\b").expect("valid regex"));
static WORD: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\p{L}+").expect("valid regex"));

/// Separa las jugadas, en orden, del resto del texto.
fn take_moves(text: &str) -> (Vec<String>, String) {
    let (mut moves, mut rest) = (Vec::new(), String::new());
    let mut from = 0;
    while let Some(found) = MOVE.captures_at(text, from) {
        let Some(whole) = found.get(0) else { break };
        let written = found.name("numbered").or(found.name("bare"));
        rest.push_str(&text[from..whole.start()]);
        rest.push(' ');
        moves.extend(written.map(|m| m.as_str().replace('0', "O")));
        from = whole.end();
        if let Some(reply) = REPLY.captures(&text[from..]).and_then(|c| c.name("reply")) {
            moves.push(reply.as_str().to_owned());
            from += reply.end();
        }
    }
    rest.push_str(&text[from..]);
    (moves, rest)
}

static PIECE_ES: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?:\b(?P<own>tu|tus)\s+)?\b(?P<name>pe[oó]n|caballo|alfil|torre|dama|rey)\s+(?:de|en)\s+(?P<square>[a-h][1-8])\b")
        .expect("valid regex")
});
static PIECE_EN: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?:\b(?P<own>your)\s+)?\b(?P<name>pawn|knight|bishop|rook|queen|king)\s+(?:on|at)\s+(?P<square>[a-h][1-8])\b")
        .expect("valid regex")
});

/// Piezas con dueño y casilla, en orden de aparición. El orden dice quién ataca
/// a quién. Las casillas sueltas se añaden al final.
fn pieces(text: &str, language: Language) -> Vec<String> {
    let pattern = match language {
        Language::Es => &*PIECE_ES,
        Language::En => &*PIECE_EN,
    };
    let mut found: Vec<String> = pattern
        .captures_iter(text)
        .map(|c| {
            let own = c.name("own").map_or("", |_| match language {
                Language::Es => "tu ",
                Language::En => "your ",
            });
            format!(
                "{own}{} {}",
                c["name"].replace("peon", "peón"),
                &c["square"]
            )
        })
        .collect();
    found.extend(all(&SQUARE, &pattern.replace_all(text, " ")));
    found
}

fn all(pattern: &Regex, text: &str) -> Vec<String> {
    pattern
        .find_iter(text)
        .map(|m| m.as_str().to_owned())
        .collect()
}

fn words(text: &str) -> HashSet<&str> {
    WORD.find_iter(text).map(|m| m.as_str()).collect()
}

/// Misma palabra con otra terminación: «amenaza» y «amenazando».
fn same_root(a: &str, b: &str) -> bool {
    const ROOT: usize = 5;
    a == b || (a.chars().count() >= ROOT && a.chars().take(ROOT).eq(b.chars().take(ROOT)))
}

struct Vocabulary {
    /// Cambian el sentido: tienen que estar en los dos textos o en ninguno.
    keys: &'static [&'static str],
    /// Se pueden añadir sin afirmar nada nuevo sobre la posición.
    neutral: &'static [&'static str],
}

fn vocabulary(language: Language) -> &'static Vocabulary {
    match language {
        Language::Es => &ES,
        Language::En => &EN,
    }
}

const ES: Vocabulary = Vocabulary {
    keys: &[
        "no",
        "sin",
        "porque",
        "aunque",
        "ganas",
        "pierdes",
        "cambias",
        "rival",
        "mejor",
        "buena",
        "error",
        "grave",
        "imprecisión",
        "ganado",
        "perdido",
        "tablas",
        "amenaza",
        "amenazan",
        "también",
        "aislado",
        "doblados",
        "retrasado",
        "pasado",
        "clava",
        "descubierta",
        "mate",
        "coronas",
        "corona",
        "enrocado",
        "peón",
        "peones",
        "caballo",
        "caballos",
        "alfil",
        "alfiles",
        "torre",
        "torres",
        "dama",
        "damas",
        "rey",
        "un",
        "una",
        "dos",
        "tres",
    ],
    neutral: &[
        "a", "ahí", "ahora", "al", "además", "así", "aquí", "con", "cuando", "de", "del",
        "después", "e", "el", "ella", "ello", "en", "entonces", "era", "es", "esa", "ese", "eso",
        "esta", "este", "esto", "está", "están", "fue", "ha", "había", "hay", "jugada", "jugadas",
        "la", "las", "le", "lo", "los", "luego", "más", "mientras", "o", "partir", "pero", "por",
        "que", "queda", "quedan", "se", "sería", "su", "sus", "te", "tenías", "tienes", "tras",
        "tu", "tus", "tú", "vez", "y", "ya",
    ],
};

const EN: Vocabulary = Vocabulary {
    keys: &[
        "no",
        "not",
        "because",
        "since",
        "though",
        "cannot",
        "without",
        "win",
        "lose",
        "trade",
        "opponent",
        "better",
        "best",
        "good",
        "mistake",
        "blunder",
        "inaccuracy",
        "won",
        "lost",
        "draw",
        "threatens",
        "threaten",
        "too",
        "isolated",
        "doubled",
        "backward",
        "passed",
        "pins",
        "discovered",
        "mate",
        "checkmate",
        "promote",
        "promotes",
        "castled",
        "pawn",
        "pawns",
        "knight",
        "knights",
        "bishop",
        "bishops",
        "rook",
        "rooks",
        "queen",
        "queens",
        "king",
        "two",
        "three",
    ],
    neutral: &[
        "a", "after", "also", "an", "and", "are", "as", "at", "be", "been", "being", "both", "but",
        "by", "can", "from", "had", "has", "have", "here", "if", "in", "is", "it", "its", "move",
        "moves", "now", "of", "on", "once", "so", "that", "the", "their", "then", "there", "this",
        "to", "was", "were", "when", "which", "while", "with", "would", "you", "your",
    ],
};
