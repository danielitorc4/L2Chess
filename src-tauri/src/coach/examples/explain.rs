//! Explica una jugada desde la terminal, con la plantilla:
//! `STOCKFISH=ruta cargo run -p coach --example explain -- "<FEN>" h2h3 [es|en]`

use coach::{Coach, EngineConfig, ExplainRequest, Language, Level};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let mut args = std::env::args().skip(1);
    let (Some(fen), Some(uci)) = (args.next(), args.next()) else {
        return Err("usage: explain \"<FEN>\" <uci> [es|en]".into());
    };
    let language = match args.next().as_deref() {
        Some("en") => Language::En,
        _ => Language::Es,
    };
    let engine = std::env::var("STOCKFISH").unwrap_or_else(|_| "stockfish".into());
    let coach = Coach::new(EngineConfig::new(engine.into()), None);
    let request = ExplainRequest {
        fen,
        uci,
        level: Level::Advanced,
        language,
    };
    let (explanation, trace) = coach.explain_traced(&request).await?;
    let verdict = &explanation.verdict;
    println!(
        "{:?}: {:.0} % -> {:.0} % ({:.1} s)",
        verdict.grade,
        verdict.win_chance_best,
        verdict.win_chance_played,
        trace.total.as_secs_f32()
    );
    for line in &explanation.lines {
        println!("  {:?} {}", line.score, line.moves.join(" "));
    }
    for fact in &explanation.facts {
        println!(
            "  {} {:.2} {}",
            fact.id,
            fact.weight,
            serde_json::to_string(&fact)?
        );
    }
    for sentence in &explanation.sentences {
        println!("{} {:?}", sentence.text, sentence.fact_ids);
    }
    Ok(())
}
