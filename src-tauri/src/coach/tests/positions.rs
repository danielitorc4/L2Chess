//! Las 60 posiciones de la fase 0 encajan con el contrato. El formato y el
//! criterio de corrección están en `positions/README.md`.

use std::collections::HashSet;

use coach::{Evidence, ExplainRequest, FactKind, Grade, Language, Level, Score, Side, Verdict};
use serde::Deserialize;
use shakmaty::{uci::UciMove, Position as _};

#[derive(Deserialize)]
struct Suite {
    positions: Vec<Case>,
}

#[derive(Deserialize)]
struct Case {
    id: String,
    fen: String,
    #[serde(rename = "move")]
    uci: String,
    verdict: ExpectedVerdict,
    lines: Vec<Line>,
    facts: Vec<ExpectedFact>,
}

#[derive(Deserialize)]
struct ExpectedVerdict {
    grade: Grade,
    accepted: Vec<Grade>,
}

#[derive(Deserialize)]
struct Line {
    moves: Vec<String>,
    score: Score,
}

#[derive(Deserialize)]
struct ExpectedFact {
    essential: bool,
    // Leerlos ya comprueba que siguen el contrato.
    #[serde(rename = "kind")]
    _kind: FactKind,
    #[serde(rename = "favors")]
    _favors: Side,
    evidence: Evidence,
}

#[test]
fn positions_follow_the_contract() {
    let suite: Suite = serde_json::from_str(include_str!("positions/positions.json")).unwrap();
    assert_eq!(suite.positions.len(), 60);
    let ids: HashSet<_> = suite.positions.iter().map(|case| &case.id).collect();
    assert_eq!(ids.len(), 60);

    for case in &suite.positions {
        let id = &case.id;
        let request = ExplainRequest {
            fen: case.fen.clone(),
            uci: case.uci.clone(),
            level: Level::Intermediate,
            language: Language::Es,
        };
        let (start, _) = request.parse().unwrap_or_else(|e| panic!("{id}: {e}"));

        assert_eq!(case.lines[0].moves[0], case.uci, "{id}");
        for line in &case.lines {
            let mut position = start.clone();
            for uci in &line.moves {
                let mv = uci.parse::<UciMove>().unwrap().to_move(&position);
                position.play_unchecked(mv.unwrap_or_else(|e| panic!("{id}: {uci}: {e}")));
            }
        }

        let best = case.lines.last().unwrap().score;
        let verdict = Verdict::new(best, case.lines[0].score, case.lines.len() == 1);
        assert_eq!(verdict.grade, case.verdict.grade, "{id}");
        assert!(case.verdict.accepted.contains(&verdict.grade), "{id}");

        assert!(case.facts.iter().any(|fact| fact.essential), "{id}");
        for Evidence { line, ply } in case.facts.iter().map(|fact| fact.evidence) {
            assert!(usize::from(ply) <= case.lines[usize::from(line)].moves.len());
        }
    }
}
