use super::*;
use crate::{
    EngineLine, Evidence, Fact, FactKind, GamePhase, Highlight, ReviewedMove, Score, Sentence,
    Side, Writer,
};

const START: &str = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

impl Store {
    /// Guarda el análisis de una partida que no trae más datos.
    pub fn save(&self, review: &GameReview) -> Result<GameReview, CoachError> {
        self.save_review(&guess_game(review), review)
    }
}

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
    vec![
        line("g2g4 d7d5", -120),
        line("e2e4 e7e5", 30),
        line("d2d4 d7d5", 28),
    ]
}

fn line(moves: &str, score: i32) -> EngineLine {
    EngineLine {
        moves: moves.split(' ').map(str::to_owned).collect(),
        score: Score::Cp(score),
        depth: 20,
    }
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
    store.save(&review).unwrap();
    assert_eq!(
        store.find_review(&review.key).unwrap(),
        Some(review.clone())
    );
    review.mistakes.pop();
    store.save(&review).unwrap();
    assert_eq!(store.find_review(&review.key).unwrap(), Some(review));
    assert_eq!(store.find_review("otra").unwrap(), None);
}

#[test]
fn lists_reviewed_games_even_without_mistakes() {
    let store = store();
    store.save(&review("a")).unwrap();
    let mut clean = GameReview {
        mistakes: vec![],
        ..review("b")
    };
    clean.moves[0].uci = "b1c3".into();
    store.save(&clean).unwrap();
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
    store.save(&review("a")).unwrap();
    assert!(!store.reviewed_games().unwrap()[0].outdated);
    drop(store);
    std::fs::remove_file(&path).unwrap();
}

#[test]
fn a_position_is_judged_once_for_every_move_and_language() {
    let store = store();
    store.save(&review("a")).unwrap();
    let find = |uci: &str| {
        let request = ExplainRequest {
            uci: uci.into(),
            ..request(Language::En)
        };
        store.find_analysis(&request).unwrap()
    };
    assert_eq!(
        find("g2g4"),
        Some(Analysis {
            lines: lines(),
            played_is_best: false
        })
    );
    // Sin la partida, la mejor jugada sigue siéndolo al preguntar por ella.
    let best = find("e2e4").unwrap();
    assert!(best.played_is_best);
    let first: Vec<&str> = best.lines.iter().map(|l| l.moves[0].as_str()).collect();
    assert_eq!(first, ["e2e4", "d2d4", "g2g4"]);
    let second = find("d2d4").unwrap();
    assert!(!second.played_is_best);
    assert_eq!(second.lines[1].moves[0], "e2e4");
    assert_eq!(find("a2a3"), None);
}

/// 1.g4 d5 2.h3, sin fallos según la pasada rápida.
fn quiet_game(key: &str) -> (GameToReview, GameReview) {
    let good = Verdict::new(Score::Cp(0), Score::Cp(-10), false);
    let moves = ["g2g4", "d7d5", "h2h3"]
        .iter()
        .enumerate()
        .map(|(ply, uci)| ReviewedMove {
            ply: ply as u16,
            uci: (*uci).into(),
            best: "a2a3".into(),
            verdict: good.clone(),
            score: Score::Cp(-10),
            highlight: None,
        })
        .collect();
    let review = GameReview {
        moves,
        mistakes: vec![],
        ..review(key)
    };
    let game = GameToReview {
        clocks: vec![Some(59.0), None, None],
        ..guess_game(&review)
    };
    (game, review)
}

fn explained(uci: &str, lines: Vec<EngineLine>) -> Explanation {
    let played_is_best = lines.len() == 1;
    Explanation {
        request: ExplainRequest {
            uci: uci.into(),
            ..request(Language::Es)
        },
        verdict: Verdict::new(
            lines.get(1).unwrap_or(&lines[0]).score,
            lines[0].score,
            played_is_best,
        ),
        lines,
        facts: vec![],
        sentences: vec![],
        writer: Writer::Template,
    }
}

#[test]
fn a_move_explained_as_the_best_is_the_best_in_its_game() {
    let store = store();
    let (game, mut quick) = quiet_game("a");
    quick.moves[0].highlight = Some(Highlight::Brilliant);
    store.save_review(&game, &quick).unwrap();
    let explanation = explained("g2g4", vec![line("g2g4 d7d5", 46)]);
    store.apply_to_reviews(&explanation).unwrap();
    let review = store.find_review("a").unwrap().unwrap();
    assert_eq!(review.moves[0].verdict, explanation.verdict);
    assert_eq!(review.moves[0].best, "g2g4");
    assert_eq!(review.moves[0].score, Score::Cp(46));
    assert_eq!(review.moves[0].highlight, Some(Highlight::Brilliant));
    assert_eq!(review.moves[1..], quick.moves[1..]);
}

#[test]
fn a_move_explained_as_a_mistake_joins_the_mistakes_of_its_games() {
    let store = store();
    let (game, mut quick) = quiet_game("a");
    quick.moves[0].highlight = Some(Highlight::Great);
    store.save_review(&game, &quick).unwrap();
    let (mut rival, mut seen_by_rival) = quiet_game("b");
    rival.player = Side::Black;
    seen_by_rival.player = Side::Black;
    store.save_review(&rival, &seen_by_rival).unwrap();

    let explanation = explained("g2g4", lines());
    store.save_explanation(&explanation).unwrap();
    store.apply_to_reviews(&explanation).unwrap();
    let review = store.find_review("a").unwrap().unwrap();
    assert_eq!(review.moves[0].verdict, explanation.verdict);
    assert_eq!(review.moves[0].highlight, None);
    let [mistake] = &review.mistakes[..] else {
        panic!("{:?}", review.mistakes)
    };
    assert_eq!(mistake.verdict, explanation.verdict);
    assert_eq!((mistake.ply, mistake.clock), (0, Some(59.0)));
    assert!(mistake.moment);
    // Los fallos del rival no se apuntan, pero su jugada tiene la misma clase.
    let other = store.find_review("b").unwrap().unwrap();
    assert_eq!(other.moves[0].verdict, explanation.verdict);
    assert!(other.mistakes.is_empty());

    // Repetir el análisis rápido no la devuelve a su clase anterior.
    let again = store.save_review(&game, &quick).unwrap();
    assert_eq!(again.mistakes.len(), 1);
    assert_eq!(store.find_review("a").unwrap(), Some(again));
}

#[test]
fn games_reviewed_before_they_were_stored_also_follow_the_explanation() {
    let store = store();
    let (game, quick) = quiet_game("a");
    store.save_review(&game, &quick).unwrap();
    store
        .connection()
        .execute("UPDATE game_review SET game = NULL", [])
        .unwrap();
    let explanation = explained("g2g4", vec![line("g2g4 d7d5", 46)]);
    store.apply_to_reviews(&explanation).unwrap();
    let review = store.find_review("a").unwrap().unwrap();
    assert_eq!(review.moves[0].verdict, explanation.verdict);
}

#[test]
fn reopening_keeps_data_and_newer_databases_are_rejected() {
    let path = std::env::temp_dir().join(format!("coach-test-{}.db", std::process::id()));
    let _ = std::fs::remove_file(&path);
    Store::open(&path).unwrap().save(&review("a")).unwrap();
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
    store.save(&review("a")).unwrap();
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
