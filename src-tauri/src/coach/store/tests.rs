use super::*;
use crate::{Evidence, FactKind, GamePhase, ReviewedMove, Score, Sentence, Side, Writer};

const START: &str = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

fn store() -> Store {
    Store::new(Connection::open_in_memory().unwrap()).unwrap()
}

fn request(language: Language) -> ExplainRequest {
    ExplainRequest {
        fen: START.into(),
        uci: "g2g4".into(),
        level: Level::Intermediate,
        language,
    }
}

fn verdict() -> Verdict {
    Verdict::new(Score::Cp(30), Score::Cp(-120), false)
}

fn lines() -> Vec<EngineLine> {
    vec![EngineLine {
        moves: vec!["g2g4".into(), "d7d5".into()],
        score: Score::Cp(-120),
        depth: 20,
    }]
}

fn facts() -> Vec<Fact> {
    vec![Fact {
        id: "f1".into(),
        kind: FactKind::BishopPair { side: Side::Black },
        favors: Side::Black,
        weight: 0.7,
        evidence: Evidence { line: 0, ply: 2 },
    }]
}

fn explanation(language: Language, sentences: Vec<Sentence>) -> Explanation {
    Explanation {
        request: request(language),
        verdict: verdict(),
        lines: lines(),
        facts: facts(),
        sentences,
        writer: Writer::Template,
    }
}

fn sentence() -> Sentence {
    Sentence {
        text: "1.g4 es un error.".into(),
        fact_ids: vec!["f1".into()],
    }
}

fn mistake(ply: u16, fen: &str, uci: &str, moment: bool) -> Mistake {
    Mistake {
        ply,
        fen: fen.into(),
        uci: uci.into(),
        verdict: verdict(),
        phase: GamePhase::Opening,
        clock: Some(178.5),
        missed_opportunity: false,
        moment,
        lines: lines(),
        facts: if moment { facts() } else { vec![] },
    }
}

pub fn review(key: &str) -> GameReview {
    GameReview {
        key: key.into(),
        player: Side::White,
        opening: Some("Grob Opening".into()),
        assisted: true,
        engine: "Stockfish 19".into(),
        moves: vec![ReviewedMove {
            ply: 0,
            uci: "g2g4".into(),
            best: "e2e4".into(),
            verdict: verdict(),
            score: Score::Cp(-120),
            highlight: None,
        }],
        mistakes: vec![
            mistake(0, START, "g2g4", true),
            mistake(
                2,
                "rnbqkbnr/ppp1pppp/8/3p4/6P1/8/PPPPPP1P/RNBQKBNR w KQkq - 0 2",
                "a2a3",
                false,
            ),
        ],
    }
}

#[test]
fn explanations_are_reused_for_the_same_request() {
    let store = store();
    assert!(store
        .find_explanation(&request(Language::Es))
        .unwrap()
        .is_none());
    let saved = store
        .save_explanation(&explanation(Language::Es, vec![sentence()]))
        .unwrap();
    assert!(saved.reason_found && !saved.doubtful);
    let found = store.find_explanation(&request(Language::Es)).unwrap();
    assert_eq!(found, Some(saved));
    assert!(store
        .find_explanation(&request(Language::En))
        .unwrap()
        .is_none());
}

#[test]
fn explanations_without_reason_are_recorded() {
    let store = store();
    let saved = store
        .save_explanation(&explanation(Language::Es, vec![]))
        .unwrap();
    assert!(!saved.reason_found);
}

#[test]
fn doubtful_flag_can_be_toggled_and_survives_saving_again() {
    let store = store();
    let explanation = explanation(Language::Es, vec![sentence()]);
    let id = store.save_explanation(&explanation).unwrap().id;
    store.flag_explanation(id, true).unwrap();
    let again = store.save_explanation(&explanation).unwrap();
    assert!(again.doubtful);
    assert_eq!(again.id, id);
    store.flag_explanation(id, false).unwrap();
    let found = store
        .find_explanation(&explanation.request)
        .unwrap()
        .unwrap();
    assert!(!found.doubtful);
    assert!(store.flag_explanation(id + 1, true).is_err());
}

#[test]
fn reviews_are_read_back_and_replaced() {
    let store = store();
    let mut review = review("ana|luis|2027-01-01");
    store.save_review(&review).unwrap();
    assert_eq!(
        store.find_review(&review.key).unwrap(),
        Some(review.clone())
    );
    review.mistakes.pop();
    store.save_review(&review).unwrap();
    assert_eq!(store.find_review(&review.key).unwrap(), Some(review));
    assert_eq!(store.find_review("otra").unwrap(), None);
}

#[test]
fn lists_reviewed_games_even_without_mistakes() {
    let store = store();
    store.save_review(&review("a")).unwrap();
    let clean = GameReview {
        mistakes: vec![],
        ..review("b")
    };
    store.save_review(&clean).unwrap();
    let mut counts: Vec<_> = store
        .reviewed_games()
        .unwrap()
        .into_iter()
        .map(|g| (g.key, g.mistakes, g.moments, g.opening))
        .collect();
    counts.sort();
    let opening = review("a").opening;
    assert_eq!(
        counts,
        [
            ("a".into(), 2, 1, opening.clone()),
            ("b".into(), 0, 0, opening)
        ]
    );
}

#[test]
fn reviews_from_the_first_version_are_kept_but_outdated() {
    let path = std::env::temp_dir().join(format!("coach-v1-{}.db", std::process::id()));
    let _ = std::fs::remove_file(&path);
    let old = Connection::open(&path).unwrap();
    old.execute_batch(MIGRATIONS[0]).unwrap();
    old.pragma_update(None, "user_version", 1).unwrap();
    old.execute_batch(
        r#"INSERT INTO game_review VALUES ('a', 'white', NULL, 0, 'Stockfish 19',
             '[{"ply":0,"move":"g2g4","best":"e2e4","score":{"type":"cp","value":-120},
                "verdict":{"grade":"mistake","winChanceBest":53,"winChancePlayed":40}}]',
             1, '2027-01-01T00:00:00Z')"#,
    )
    .unwrap();
    drop(old);

    let store = Store::open(&path).unwrap();
    assert!(store.reviewed_games().unwrap()[0].outdated);
    let kept = store.find_review("a").unwrap().unwrap();
    assert_eq!(kept.moves[0].highlight, None);
    store.save_review(&review("a")).unwrap();
    assert!(!store.reviewed_games().unwrap()[0].outdated);
    drop(store);
    std::fs::remove_file(&path).unwrap();
}

#[test]
fn only_deep_analysis_is_offered_to_explain() {
    let store = store();
    store.save_review(&review("a")).unwrap();
    let analysis = store
        .find_analysis(&request(Language::En))
        .unwrap()
        .unwrap();
    assert_eq!(analysis.facts, facts());
    let shallow = &review("a").mistakes[1];
    let request = ExplainRequest {
        fen: shallow.fen.clone(),
        uci: shallow.uci.clone(),
        ..request(Language::En)
    };
    assert_eq!(store.find_analysis(&request).unwrap(), None);
}

#[test]
fn reopening_keeps_data_and_newer_databases_are_rejected() {
    let path = std::env::temp_dir().join(format!("coach-test-{}.db", std::process::id()));
    let _ = std::fs::remove_file(&path);
    Store::open(&path)
        .unwrap()
        .save_review(&review("a"))
        .unwrap();
    let store = Store::open(&path).unwrap();
    assert_eq!(store.reviewed_games().unwrap().len(), 1);
    store
        .connection()
        .pragma_update(None, "user_version", 99)
        .unwrap();
    drop(store);
    assert!(matches!(
        Store::open(&path),
        Err(CoachError::NewerDatabase(99))
    ));
    std::fs::remove_file(&path).unwrap();
}

#[test]
fn a_database_that_cannot_be_opened_is_left_untouched() {
    let path = std::env::temp_dir().join(format!("coach-untouched-{}.db", std::process::id()));
    let _ = std::fs::remove_file(&path);
    let store = Store::open(&path).unwrap();
    store.save_review(&review("a")).unwrap();
    store
        .connection()
        .pragma_update(None, "user_version", 99)
        .unwrap();
    drop(store);
    let newer = std::fs::read(&path).unwrap();
    for content in [newer, b"this is not a database".repeat(100)] {
        std::fs::write(&path, &content).unwrap();
        assert!(Store::open(&path).is_err());
        assert!(std::fs::read(&path).unwrap() == content);
    }
    std::fs::remove_file(&path).unwrap();
}
