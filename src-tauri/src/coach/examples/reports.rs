//! Agrupa los textos marcados como dudosos y repite cada explicación con las reglas actuales,
//! sobre las líneas que vio quien la marcó: `cargo run -p coach --example reports -- reports.json`

use std::collections::BTreeMap;

use coach::{
    Analysis, Coach, EngineConfig, EngineLine, ExplainRequest, Explanation, Grade, Language, Level,
};
use serde::Deserialize;

/// `Report` en `src/features/coach/reports/reports.ts`, con la fecha que pone el servicio.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Report {
    received_at: String,
    kind: String,
    fen: String,
    #[serde(rename = "move")]
    uci: Option<String>,
    language: Language,
    text: String,
    comment: String,
    app_version: String,
    level: Option<Level>,
    grade: Option<Grade>,
    lines: Option<Vec<EngineLine>>,
}

impl Report {
    /// Nulo en los textos de aperturas, que no salen de las reglas.
    async fn explain_again(&self, coach: &Coach) -> Option<Result<Explanation, String>> {
        let (uci, level, grade, lines) = (
            self.uci.clone()?,
            self.level?,
            self.grade?,
            self.lines.clone()?,
        );
        // Lo envía cualquiera: sin líneas no hay nada que repetir.
        if lines.is_empty() || lines.iter().any(|line| line.moves.is_empty()) {
            return Some(Err("no engine lines".into()));
        }
        let request = ExplainRequest {
            fen: self.fen.clone(),
            uci,
            level,
            language: self.language,
        };
        let analysis = Analysis {
            lines,
            played_is_best: grade == Grade::Best,
        };
        let explained = coach.explain_analysis(&request, analysis).await;
        Some(explained.map_err(|e| e.to_string()))
    }
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let path = std::env::args().nth(1).ok_or("usage: reports <file>")?;
    let reports: Vec<Report> = serde_json::from_str(&std::fs::read_to_string(path)?)?;
    let mut groups: BTreeMap<_, Vec<&Report>> = BTreeMap::new();
    for report in &reports {
        let key = (&report.fen, &report.uci, &report.text);
        groups.entry(key).or_default().push(report);
    }
    let mut groups: Vec<_> = groups.into_values().collect();
    groups.sort_by_key(|group| std::cmp::Reverse(group.len()));

    // Con el análisis ya hecho no se llama al motor.
    let coach = Coach::new(EngineConfig::new("stockfish".into()), None);
    for group in groups {
        let first = group[0];
        let uci = first.uci.as_deref().unwrap_or("-");
        println!("{} x {} | {} | {uci}", group.len(), first.kind, first.fen);
        println!("  text: {:?}", first.text);
        match first.explain_again(&coach).await {
            Some(Ok(now)) => {
                let text = now.sentences.iter().map(|s| s.text.as_str());
                let text = text.collect::<Vec<_>>().join(" ");
                if text == first.text {
                    println!("  now:  same");
                } else {
                    println!("  now:  {text:?}");
                }
                for fact in &now.facts {
                    println!("    {} {:.2} {:?}", fact.id, fact.weight, fact.kind);
                }
            }
            Some(Err(error)) => println!("  now:  {error:?}"),
            None => {}
        }
        for report in group {
            // `{:?}`: un comentario no puede escribir códigos de control en la terminal.
            println!(
                "  {:?} {:?}: {:?}",
                report.received_at, report.app_version, report.comment
            );
        }
    }
    Ok(())
}
