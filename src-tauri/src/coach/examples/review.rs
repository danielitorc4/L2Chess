//! Analiza una partida desde la terminal:
//! `STOCKFISH=ruta THREADS=4 cargo run -p coach --example review -- white|black e2e4 e7e5 ...`

use coach::{Coach, EngineSettings, GameToReview, Side};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let mut args = std::env::args().skip(1);
    let player = match args.next().as_deref() {
        Some("white") => Side::White,
        Some("black") => Side::Black,
        _ => return Err("usage: review white|black <uci>...".into()),
    };
    let engine = std::env::var("STOCKFISH").unwrap_or_else(|_| "stockfish".into());
    let threads = std::env::var("THREADS").map_or(Ok(4), |n| n.parse())?;
    let settings = EngineSettings {
        path: engine.into(),
        threads,
        memory_mb: 256,
    };
    let game = GameToReview {
        key: "example".into(),
        initial_fen: None,
        moves: args.collect(),
        clocks: vec![],
        player,
        middlegame_ply: None,
        endgame_ply: None,
        opening: None,
        assisted: false,
    };
    let start = std::time::Instant::now();
    let review = Coach::new(settings.into(), None).review(&game).await?;
    println!(
        "{}: {} moves in {:.1} s",
        review.engine,
        review.moves.len(),
        start.elapsed().as_secs_f32()
    );
    for mv in &review.moves {
        let verdict = &mv.verdict;
        println!(
            "{:3} {} (best {}) {:?} {:.0} -> {:.0} {}",
            mv.ply,
            mv.uci,
            mv.best,
            verdict.grade,
            verdict.win_chance_best,
            verdict.win_chance_played,
            mv.highlight.map_or(String::new(), |h| format!("{h:?}"))
        );
    }
    for mistake in &review.mistakes {
        println!(
            "{:3} {} {:?} moment={} missed={} {}",
            mistake.ply,
            mistake.uci,
            mistake.verdict.grade,
            mistake.moment,
            mistake.missed_opportunity,
            serde_json::to_string(&mistake.facts.first())?
        );
    }
    Ok(())
}
