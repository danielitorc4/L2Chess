//! Redactor sin IA. Es también la red de seguridad cuando la IA no está, tarda
//! o escribe algo que el verificador no acepta.

use std::mem::discriminant;

use super::{notation::sequence, phrases::Phrases};
use crate::{
    board::loose_pieces, Evidence, Fact, FactKind, Grade, Language, Level, Sentence, Verdict,
};

/// Por debajo de este peso, un hecho distrae más de lo que explica.
const MIN_WEIGHT: f32 = 0.2;

/// Con una razón de peso delante, los matices sobran.
const MIN_SHARE: f32 = 0.5;

/// Los hechos que se cuentan, en el orden en que se cuentan: primero lo que
/// pasa con la jugada consultada y después lo que ofrecía la mejor.
pub fn choose(facts: &[Fact], level: Level) -> Vec<&Fact> {
    let limit = match level {
        Level::Beginner => 2,
        Level::Intermediate => 3,
        Level::Advanced => 4,
    };
    let useful = || facts.iter().filter(|f| f.weight >= MIN_WEIGHT);
    let heaviest = facts.iter().map(|f| f.weight).fold(0.0, f32::max);
    // Lo principal de cada línea va siempre; el resto, por peso.
    let mut chosen: Vec<&Fact> = (0..2)
        .filter_map(|line| useful().find(|f| f.evidence.line == line))
        .collect();
    for fact in useful().filter(|f| f.weight >= heaviest * MIN_SHARE) {
        // Con dos motivos mejores, que además desarrolle se da por sabido.
        let limit = if develops(fact) { 2 } else { limit };
        if chosen.len() < limit && !chosen.iter().any(|c| c.id == fact.id) {
            chosen.push(fact);
        }
    }
    chosen.sort_by_key(|f| (f.evidence.line, develops(f), f.evidence.ply));
    chosen
}

/// Una frase por hecho. La primera da el veredicto, y la primera de la mejor
/// línea, la jugada que se debía haber hecho. `all` son todos los hechos, para
/// saber si el primero es de verdad la causa del veredicto.
pub fn write(facts: &[&Fact], all: &[Fact], verdict: &Verdict, phrases: &Phrases) -> Vec<Sentence> {
    let mut sentences: Vec<Sentence> = Vec::new();
    // Línea que se está contando y jugadas de ella ya escritas.
    let mut told: Option<(u8, usize)> = None;
    let mut previous = None;
    for fact in facts {
        let line = fact.evidence.line;
        let mut text = String::new();
        let causal = sentences.is_empty() && line == 0 && is_cause(fact, all, verdict, phrases);
        if sentences.is_empty() {
            text.push_str(&judgement(verdict, phrases));
            told = Some((0, 1));
            if !causal {
                text.push_str(". ");
            }
        }
        if line == 1 && told.is_none_or(|(current, _)| current != 1) {
            text.push_str(&alternative(verdict, phrases));
            text.push(' ');
            told = Some((1, 1));
        }
        // Lo que la mejor jugada también cuesta no es la razón para elegirla.
        let is_cost = fact.evidence.ply > 0 && fact.favors != phrases.mover;
        let but = line == 1 && is_cost;
        let known = told.map_or(0, |(_, ply)| ply);
        let more = previous == Some(fact.evidence)
            || develops(fact) && previous.is_some_and(|p: Evidence| p.line == line);
        previous = Some(fact.evidence);
        let phrase = phrases.fact(fact, known, more);
        // Detrás de la jugada va en la misma frase; detrás de una razón, aparte.
        let joined = text.ends_with(". ");
        let phrase = if but && !joined {
            // Tras «eso sí» sobra el otro enlace.
            ["así, ", "además, ", "with that, ", "also, "]
                .into_iter()
                .find_map(|link| phrase.strip_prefix(link))
                .unwrap_or(&phrase)
                .to_owned()
        } else {
            phrase
        };
        let phrase = match (but, joined, phrases.language) {
            (false, ..) => phrase,
            (true, true, Language::Es) => format!("aunque {phrase}"),
            (true, true, Language::En) => format!("though {phrase}"),
            (true, false, Language::Es) => format!("eso sí, {phrase}"),
            (true, false, Language::En) => format!("however, {phrase}"),
        };
        if causal {
            text.push_str(&as_cause(&phrase, phrases.language));
        } else if but && joined {
            text.truncate(text.len() - 2);
            text.push_str(", ");
            text.push_str(&phrase);
        } else {
            text.push_str(&capitalize(&phrase));
        }
        text.push('.');
        told = Some((line, known.max(usize::from(fact.evidence.ply))));
        sentences.push(Sentence {
            text,
            fact_ids: vec![fact.id.clone()],
        });
    }
    sentences
}

/// Desarrollar una pieza acompaña a cualquier otro motivo, pero no lo sustituye:
/// se cuenta al final.
fn develops(fact: &Fact) -> bool {
    fact.evidence.ply == 0 && matches!(fact.kind, FactKind::Undeveloped { .. })
}

/// La frase puesta detrás de «porque».
fn as_cause(phrase: &str, language: Language) -> String {
    match language {
        Language::Es => match phrase.strip_prefix("así, ") {
            Some(rest) => format!(" porque así {rest}"),
            None if phrase.starts_with("tras ") => format!(" porque, {phrase}"),
            None => format!(" porque {phrase}"),
        },
        Language::En => {
            let phrase = phrase.strip_prefix("with that, ").unwrap_or(phrase);
            format!(" because {phrase}")
        }
    }
}

/// Si el hecho explica el veredicto: lo trae la jugada, no estaba ya en el
/// tablero y con la mejor no pasa lo mismo.
fn is_cause(fact: &Fact, all: &[Fact], verdict: &Verdict, phrases: &Phrases) -> bool {
    let good = matches!(verdict.grade, Grade::Best | Grade::Good);
    // La ruptura solo es la causa cuando es la propia jugada; disponible más
    // tarde, ya lo estaba antes.
    let is_break = matches!(fact.kind, FactKind::PawnBreak { .. });
    if (fact.evidence.ply == 0) != is_break || (fact.favors == phrases.mover) != good {
        return false;
    }
    let same_with_best = all.iter().any(|other| {
        other.evidence.line == 1
            && other.favors == fact.favors
            && discriminant(&other.kind) == discriminant(&fact.kind)
    });
    if same_with_best {
        return false;
    }
    match &fact.kind {
        FactKind::HangingPiece { piece, .. } => {
            let before = loose_pieces(phrases.lines[0].board(0), piece.side.into());
            !before
                .iter()
                .any(|loose| loose.square == (&piece.square).into())
        }
        _ => true,
    }
}

/// «9.h3 es un error grave», sin el punto.
fn judgement(verdict: &Verdict, phrases: &Phrases) -> String {
    let played = sequence(&phrases.lines[0], 0, 1, phrases.language);
    let grade = grade_name(verdict.grade, phrases.language);
    match phrases.language {
        Language::Es => format!("{played} es {grade}"),
        Language::En => format!("{played} is {grade}"),
    }
}

fn alternative(verdict: &Verdict, phrases: &Phrases) -> String {
    let best = sequence(&phrases.lines[1], 0, 1, phrases.language);
    match (phrases.language, verdict.grade) {
        (Language::Es, Grade::Good | Grade::Best) => format!("También sirve {best}."),
        (Language::En, Grade::Good | Grade::Best) => format!("{best} works too."),
        (Language::Es, _) => format!("Era mejor {best}."),
        (Language::En, _) => format!("{best} was better."),
    }
}

fn grade_name(grade: Grade, language: Language) -> &'static str {
    match (language, grade) {
        (Language::Es, Grade::Best) => "la mejor jugada",
        (Language::Es, Grade::Good) => "una buena jugada",
        (Language::Es, Grade::Inaccuracy) => "una imprecisión",
        (Language::Es, Grade::Mistake) => "un error",
        (Language::Es, Grade::Blunder) => "un error grave",
        (Language::En, Grade::Best) => "the best move",
        (Language::En, Grade::Good) => "a good move",
        (Language::En, Grade::Inaccuracy) => "an inaccuracy",
        (Language::En, Grade::Mistake) => "a mistake",
        (Language::En, Grade::Blunder) => "a blunder",
    }
}

fn capitalize(text: &str) -> String {
    let mut chars = text.chars();
    match chars.next() {
        Some(first) => first.to_uppercase().chain(chars).collect(),
        None => String::new(),
    }
}
