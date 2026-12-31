//! Redactor sin IA. Es también la red de seguridad cuando la IA no está, tarda
//! o escribe algo que el verificador no acepta.

use super::{notation::sequence, phrases::Phrases};
use crate::{Fact, Grade, Language, Level, Sentence, Verdict};

/// Por debajo de este peso, un hecho distrae más de lo que explica.
const MIN_WEIGHT: f32 = 0.2;

/// Los hechos que se cuentan, en el orden en que se cuentan: primero lo que
/// pasa con la jugada consultada y después lo que ofrecía la mejor.
pub fn choose(facts: &[Fact], level: Level) -> Vec<&Fact> {
    let limit = match level {
        Level::Beginner => 2,
        Level::Intermediate => 3,
        Level::Advanced => 4,
    };
    let useful = || facts.iter().filter(|f| f.weight >= MIN_WEIGHT);
    // Lo principal de cada línea va siempre; el resto, por peso.
    let mut chosen: Vec<&Fact> = (0..2)
        .filter_map(|line| useful().find(|f| f.evidence.line == line))
        .collect();
    for fact in useful() {
        if chosen.len() < limit && !chosen.iter().any(|c| c.id == fact.id) {
            chosen.push(fact);
        }
    }
    chosen.sort_by_key(|f| (f.evidence.line, f.evidence.ply));
    chosen
}

/// Una frase por hecho. La primera de cada línea la presenta.
pub fn write(facts: &[&Fact], verdict: &Verdict, phrases: &Phrases) -> Vec<Sentence> {
    let mut sentences: Vec<Sentence> = Vec::new();
    let mut introduced = [false; 2];
    for fact in facts {
        let line = usize::from(fact.evidence.line);
        let mut text = String::new();
        if sentences.is_empty() {
            text.push_str(&judgement(verdict, phrases));
            text.push(' ');
        }
        if line == 1 && !introduced[1] {
            text.push_str(&alternative(verdict, phrases));
            text.push(' ');
        }
        introduced[line.min(1)] = true;
        text.push_str(&capitalize(&phrases.fact(fact)));
        text.push('.');
        sentences.push(Sentence {
            text,
            fact_ids: vec![fact.id.clone()],
        });
    }
    sentences
}

/// «9.h3 es un error grave.»
pub fn judgement(verdict: &Verdict, phrases: &Phrases) -> String {
    let played = sequence(&phrases.lines[0], 0, 1, phrases.language);
    let grade = grade_name(verdict.grade, phrases.language);
    match phrases.language {
        Language::Es => format!("{played} es {grade}."),
        Language::En => format!("{played} is {grade}."),
    }
}

pub fn alternative(verdict: &Verdict, phrases: &Phrases) -> String {
    let best = sequence(&phrases.lines[1], 0, 1, phrases.language);
    match (phrases.language, verdict.grade) {
        (Language::Es, Grade::Good | Grade::Best) => format!("También sirve {best}."),
        (Language::En, Grade::Good | Grade::Best) => format!("{best} works too."),
        (Language::Es, _) => format!("Era mejor {best}."),
        (Language::En, _) => format!("{best} was better."),
    }
}

pub fn grade_name(grade: Grade, language: Language) -> &'static str {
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
