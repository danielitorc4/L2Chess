//! Lo que se le pide a la IA: reescribir frases ya comprobadas. Corto a
//! propósito, porque cada token de más retrasa todas las respuestas.

use crate::{Language, Level, Sentence};

pub fn instructions(language: Language, level: Level) -> String {
    let reader = match (language, level) {
        (Language::Es, Level::Beginner) => "principiante: usa palabras corrientes",
        (Language::Es, Level::Intermediate) => "de nivel medio",
        (Language::Es, Level::Advanced) => "avanzado: sé preciso",
        (Language::En, Level::Beginner) => "a beginner: use everyday words",
        (Language::En, Level::Intermediate) => "an intermediate player",
        (Language::En, Level::Advanced) => "an advanced player: be precise",
    };
    match language {
        Language::Es => format!(
            "Eres entrenador de ajedrez y hablas de tú a un jugador {reader}. Recibes frases numeradas y ciertas sobre su jugada. Reescribe cada una para que el conjunto suene natural, como si lo contaras en voz alta.\n\
             - Cada frase nueva dice exactamente lo mismo que la original: no añadas motivos, consejos ni consecuencias.\n\
             - Conserva todas las jugadas, las piezas con su casilla y su orden.\n\
             - Puedes unir oraciones con «y», «pero» o «entonces», y quitar repeticiones. No añadas «porque» si no estaba."
        ),
        Language::En => format!(
            "You are a chess coach talking to {reader}. You get numbered, true sentences about their move. Rewrite each one so that together they sound natural, as if said aloud.\n\
             - Each new sentence says exactly what the original says: add no reasons, advice or consequences.\n\
             - Keep every move, every piece with its square, and their order.\n\
             - You may join clauses with \"and\", \"but\" or \"then\", and drop repetition. Do not add \"because\" where it was not."
        ),
    }
}

pub fn request(sentences: &[Sentence]) -> String {
    sentences
        .iter()
        .enumerate()
        .map(|(i, sentence)| format!("{}: {}\n", i + 1, sentence.text))
        .collect()
}
