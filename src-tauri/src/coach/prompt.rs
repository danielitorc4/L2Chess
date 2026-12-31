//! Lo que se le pide a la IA. Corto a propósito: cada token de más retrasa la
//! respuesta en todas las consultas.

use crate::{
    text::{phrases::Phrases, template},
    Fact, Language, Level, Verdict,
};

pub fn instructions(language: Language, level: Level) -> String {
    let style = match (language, level) {
        (Language::Es, Level::Beginner) => {
            "Quien lee es principiante: una sola idea, palabras corrientes, sin tecnicismos."
        }
        (Language::Es, Level::Intermediate) => {
            "Quien lee tiene nivel medio: dos ideas, con los términos habituales."
        }
        (Language::Es, Level::Advanced) => {
            "Quien lee es avanzado: relaciona los hechos entre sí, con precisión."
        }
        (Language::En, Level::Beginner) => {
            "The reader is a beginner: a single idea, everyday words, no jargon."
        }
        (Language::En, Level::Intermediate) => {
            "The reader is intermediate: two ideas, using common terms."
        }
        (Language::En, Level::Advanced) => {
            "The reader is advanced: relate the facts to each other, precisely."
        }
    };
    match language {
        Language::Es => format!(
            "Eres entrenador de ajedrez. Conviertes una lista de hechos comprobados en una explicación breve y natural, en castellano y tuteando a quien ha jugado.\n\
             {style}\n\
             Reglas:\n\
             - Usa solo los hechos de la lista. No añadas jugadas, casillas, planes ni opiniones.\n\
             - Copia las jugadas tal como están escritas.\n\
             - Cada frase indica en factIds los hechos que usa.\n\
             - Respeta el veredicto: ni lo suavices ni lo exageres.\n\
             - La primera frase dice el veredicto y el motivo principal. Si hay una jugada mejor, la última dice qué conseguía."
        ),
        Language::En => format!(
            "You are a chess coach. You turn a list of verified facts into a short, natural explanation in English, addressing the player as \"you\".\n\
             {style}\n\
             Rules:\n\
             - Use only the facts listed. Do not add moves, squares, plans or opinions.\n\
             - Copy moves exactly as written.\n\
             - Each sentence lists in factIds the facts it uses.\n\
             - Match the verdict: neither soften nor exaggerate it.\n\
             - The first sentence gives the verdict and the main reason. If there was a better move, the last one says what it achieved."
        ),
    }
}

pub fn request(facts: &[&Fact], verdict: &Verdict, phrases: &Phrases) -> String {
    let mut text = match phrases.language {
        Language::Es => format!("Veredicto: {}\n", template::judgement(verdict, phrases)),
        Language::En => format!("Verdict: {}\n", template::judgement(verdict, phrases)),
    };
    if facts.iter().any(|f| f.evidence.line == 1) {
        text.push_str(match phrases.language {
            Language::Es => "Alternativa: ",
            Language::En => "Alternative: ",
        });
        text.push_str(&template::alternative(verdict, phrases));
        text.push('\n');
    }
    text.push_str(match phrases.language {
        Language::Es => "Hechos:\n",
        Language::En => "Facts:\n",
    });
    for fact in facts {
        text.push_str(&format!("{}: {}.\n", fact.id, phrases.fact(fact)));
    }
    text
}

/// Segunda petición, con lo que el verificador ha encontrado mal.
pub fn retry(request: &str, problems: &[String], language: Language) -> String {
    let intro = match language {
        Language::Es => "Tu respuesta anterior tenía errores. Corrígelos ciñéndote a los hechos:",
        Language::En => "Your previous answer had errors. Fix them by sticking to the facts:",
    };
    format!("{request}\n{intro}\n- {}\n", problems.join("\n- "))
}
