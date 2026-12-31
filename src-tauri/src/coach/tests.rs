//! Pruebas de reglas, plantilla y verificador con variantes fijas, sin motor.

use crate::{
    line::Line,
    rules::find_facts,
    text::{phrases::Phrases, template, verify::check, verify::Rejection},
    EngineLine, ExplainRequest, Fact, FactKind, Grade, Language, Level, PieceAt, Score, Sentence,
    Side, Verdict,
};
use shakmaty::Position;

/// El ejemplo del plan: Colle, 9.h3 permite 9...e4.
const COLLE: &str = "r1bq1rk1/pp3ppp/2nb1n2/2ppp3/3P4/2PBPN2/PP1N1PPP/R1BQR1K1 w - - 0 9";
const COLLE_LINES: [(&str, Score); 2] = [
    (
        "h2h3 e5e4 d3c2 e4f3 d2f3 h7h6 e3e4 d5e4 c2e4 f6e4",
        Score::Cp(-400),
    ),
    ("d4e5 c6e5 f3e5 d6e5 e3e4 c8g4 f2f3 g4e6", Score::Cp(0)),
];

struct Case {
    lines: Vec<Line>,
    verdict: Verdict,
    facts: Vec<Fact>,
    mover: Side,
}

impl Case {
    /// Con una sola línea, la jugada consultada es la mejor.
    fn new(fen: &str, lines: &[(&str, Score)]) -> Self {
        let engine: Vec<EngineLine> = lines
            .iter()
            .map(|(moves, score)| EngineLine {
                moves: moves.split(' ').map(str::to_owned).collect(),
                score: *score,
                depth: 1,
            })
            .collect();
        let request = ExplainRequest {
            fen: fen.into(),
            uci: engine[0].moves[0].clone(),
            level: Level::Advanced,
            language: Language::Es,
        };
        let (position, _) = request.parse().unwrap();
        let replayed: Vec<Line> = engine
            .iter()
            .map(|line| Line::replay(&position, line).unwrap())
            .collect();
        let best = engine.get(1).unwrap_or(&engine[0]);
        let verdict = Verdict::new(best.score, engine[0].score, engine.len() == 1);
        let facts = find_facts(&engine, &replayed, &verdict, None);
        Self {
            lines: replayed,
            verdict,
            facts,
            mover: position.turn().into(),
        }
    }

    fn phrases(&self, language: Language) -> Phrases<'_> {
        Phrases {
            lines: &self.lines,
            mover: self.mover,
            language,
            level: Level::Advanced,
        }
    }

    fn find(&self, matches: impl Fn(&FactKind) -> bool) -> Option<&Fact> {
        self.facts.iter().find(|f| matches(&f.kind))
    }

    /// Verifica una frase que cita todos los hechos.
    fn check(&self, language: Language, text: &str) -> Vec<Rejection> {
        let facts: Vec<&Fact> = self.facts.iter().collect();
        let sentence = Sentence {
            text: text.into(),
            fact_ids: self.facts.iter().map(|f| f.id.clone()).collect(),
        };
        check(&sentence, &facts, &self.verdict, &self.phrases(language))
    }
}

fn squares(pieces: &[PieceAt]) -> Vec<&str> {
    pieces.iter().map(|p| p.square.as_str()).collect()
}

#[test]
fn explains_the_example_of_the_plan() {
    let case = Case::new(COLLE, &COLLE_LINES);
    assert_eq!(case.verdict.grade, Grade::Blunder);
    let main = &case.facts[0];
    let FactKind::Fork { attacker, targets } = &main.kind else {
        panic!("{:?}", case.facts);
    };
    assert_eq!(attacker.square.as_str(), "e4");
    assert_eq!(squares(targets), ["d3", "f3"]);
    assert_eq!((main.evidence.line, main.evidence.ply), (0, 2));
    assert_eq!(main.favors, Side::Black);

    let lost = case
        .find(|k| matches!(k, FactKind::MaterialChange { .. }))
        .unwrap();
    assert_eq!(lost.favors, Side::Black);
}

#[test]
fn template_passes_its_own_verifier() {
    let case = Case::new(COLLE, &COLLE_LINES);
    for language in [Language::Es, Language::En] {
        let phrases = case.phrases(language);
        let chosen = template::choose(&case.facts, Level::Advanced);
        let sentences = template::write(&chosen, &case.verdict, &phrases);
        assert!(!sentences.is_empty());
        for sentence in &sentences {
            let problems = check(sentence, &chosen, &case.verdict, &phrases);
            assert!(problems.is_empty(), "{}: {problems:?}", sentence.text);
        }
    }
}

#[test]
fn template_text() {
    let case = Case::new(COLLE, &COLLE_LINES);
    let chosen = template::choose(&case.facts, Level::Beginner);
    let text = |language| {
        template::write(&chosen, &case.verdict, &case.phrases(language))[0]
            .text
            .clone()
    };
    assert_eq!(
        text(Language::Es),
        "9.h3 es un error grave. Tras 9.h3 e4, el peón de e4 ataca a la vez a tu alfil de d3 y a tu caballo de f3."
    );
    assert_eq!(
        text(Language::En),
        "9.h3 is a blunder. After 9.h3 e4, the pawn on e4 attacks your bishop on d3 and your knight on f3 at once."
    );
}

#[test]
fn missed_capture_is_a_hanging_piece() {
    let case = Case::new(
        "4k3/8/8/3r4/8/2N5/8/4K3 w - - 0 1",
        &[
            ("c3b1 d5d4 e1e2 e8e7", Score::Cp(-300)),
            ("c3d5 e8d7 d5e3 d7d6", Score::Cp(0)),
        ],
    );
    let fact = case
        .find(|k| matches!(k, FactKind::HangingPiece { .. }))
        .unwrap();
    assert_eq!((fact.evidence.line, fact.evidence.ply), (1, 0));
}

#[test]
fn a_recapture_is_not_a_hanging_piece() {
    let case = Case::new(
        "rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2",
        &[("e4d5 d8d5 b1c3 d5a5 g1f3 g8f6", Score::Cp(60))],
    );
    let recapture = case
        .find(|k| matches!(k, FactKind::HangingPiece { piece, .. } if piece.side == Side::White));
    assert!(recapture.is_none(), "{recapture:?}");
}

#[test]
fn mate_hides_everything_else_in_its_line() {
    let case = Case::new(
        "r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3",
        &[
            ("g8f6 h5f7", Score::Mate(-1)),
            ("g7g6 h5f3 g8f6 g1e2", Score::Cp(0)),
        ],
    );
    let line_0: Vec<&Fact> = case.facts.iter().filter(|f| f.evidence.line == 0).collect();
    assert_eq!(line_0.len(), 1);
    assert_eq!(
        line_0[0].kind,
        FactKind::ForcedMate {
            winner: Side::White,
            moves: 1
        }
    );
    assert!(case
        .check(Language::Es, "El rival tiene mate en 1.")
        .is_empty());
    assert!(!case
        .check(Language::Es, "El rival tiene mate en 3.")
        .is_empty());
}

#[test]
fn pin_against_the_queen() {
    let case = Case::new(
        "r2qkb1r/ppp2ppp/2np1n2/4p3/2B1P1b1/2N2N1P/PPPP1PP1/R1BQK2R b KQkq - 0 6",
        &[("g4h5 d2d3 f8e7 g2g4", Score::Cp(0))],
    );
    let fact = case.find(|k| matches!(k, FactKind::Pin { .. })).unwrap();
    let FactKind::Pin { pinned, behind, .. } = &fact.kind else {
        unreachable!()
    };
    assert_eq!(
        (pinned.square.as_str(), behind.square.as_str()),
        ("f3", "d1")
    );
}

#[test]
fn verifier_accepts_good_sentences() {
    let case = Case::new(COLLE, &COLLE_LINES);
    for text in [
        "9.h3 es un error grave: pierdes un caballo.",
        "Las negras avanzan 9...e4 y el peón ataca a la vez al alfil de d3 y al caballo de f3.",
        "Era mejor 9.dxe5, porque tras 9...Cxe5 10.Cxe5 Axe5 no hay horquilla.",
    ] {
        assert_eq!(case.check(Language::Es, text), [], "{text}");
    }
    for text in [
        "9.h3 is a blunder: you lose a knight.",
        "After 9...e4 the pawn forks the bishop on d3 and the knight on f3.",
        "9.dxe5 was better, and after 9...Nxe5 10.Nxe5 Bxe5 there is no fork.",
    ] {
        assert_eq!(case.check(Language::En, text), [], "{text}");
    }
}

#[test]
fn verifier_rejects_what_the_facts_do_not_say() {
    let case = Case::new(COLLE, &COLLE_LINES);
    for text in [
        // Jugada que no está en ninguna variante.
        "Tras 9...Dh4 pierdes un caballo.",
        "Las negras juegan 9...c4 y pierdes un caballo.",
        // Pieza en otra casilla, o que no es esa pieza.
        "El peón de e4 ataca a la vez a tu torre de d3 y a tu caballo de f3.",
        "El peón ataca a la vez al alfil de b5 y al caballo de f3.",
        // Lo que se pierde o quién lo pierde.
        "9.h3 es un error grave: pierdes la dama.",
        "9.h3 es un error grave, pero ganas una torre.",
        // Motivos y planes que no constan.
        "El caballo queda clavado y se pierde.",
        "Las negras toman la iniciativa en el centro.",
        "La ventaja negra es de 4 peones.",
        "9.h3 es una buena jugada.",
    ] {
        assert!(!case.check(Language::Es, text).is_empty(), "{text}");
    }
    for text in [
        "After 9...Qh4 you lose a knight.",
        "The pawn forks the rook on d3 and the knight on f3.",
        "9.h3 is a blunder: you lose the queen.",
        "Black gains space in the center.",
    ] {
        assert!(!case.check(Language::En, text).is_empty(), "{text}");
    }
}

#[test]
fn verifier_respects_the_verdict() {
    let good = Case::new(
        "r2qkb1r/ppp2ppp/2np1n2/4p3/2B1P1b1/2N2N1P/PPPP1PP1/R1BQK2R b KQkq - 0 6",
        &[("g4h5 d2d3 f8e7 g2g4", Score::Cp(0))],
    );
    assert!(good
        .check(Language::Es, "6...Ah5 clava al caballo de f3.")
        .is_empty());
    assert!(!good
        .check(
            Language::Es,
            "6...Ah5 es un error, aunque clava al caballo de f3."
        )
        .is_empty());
}

#[test]
fn verifier_needs_known_facts() {
    let case = Case::new(COLLE, &COLLE_LINES);
    let facts: Vec<&Fact> = case.facts.iter().collect();
    for ids in [vec![], vec!["f1".to_owned(), "f99".to_owned()]] {
        let sentence = Sentence {
            text: "9.h3 es un error grave.".into(),
            fact_ids: ids,
        };
        let problems = check(
            &sentence,
            &facts,
            &case.verdict,
            &case.phrases(Language::Es),
        );
        assert_eq!(problems, [Rejection::NoFact]);
    }
}

#[test]
fn skewer_through_the_king() {
    let case = Case::new(
        "3k3r/8/8/8/8/8/6K1/R7 w - - 0 1",
        &[("a1a8 d8e7 a8h8 e7f6", Score::Cp(600))],
    );
    let fact = case.find(|k| matches!(k, FactKind::Skewer { .. })).unwrap();
    let FactKind::Skewer { target, behind, .. } = &fact.kind else {
        unreachable!()
    };
    assert_eq!(
        (target.square.as_str(), behind.square.as_str()),
        ("d8", "h8")
    );
}

#[test]
fn a_losing_capture_is_not_called_a_gain() {
    // La dama se come un peón suelto y deja la última fila.
    let case = Case::new(
        "3r2k1/5ppp/8/8/p7/8/5PPP/3Q2K1 w - - 0 1",
        &[
            ("d1a4 d8d1 a4d1 g8f8", Score::Cp(-900)),
            ("d1d8", Score::Mate(1)),
        ],
    );
    assert!(case
        .facts
        .iter()
        .all(|f| f.evidence.line != 0 || f.evidence.ply != 0 || f.weight == 0.0));
}

#[test]
fn spanish_contractions() {
    use crate::text::notation::{of, to};
    assert_eq!(to("el rey de g1"), "al rey de g1");
    assert_eq!(of("el rey de g1"), "del rey de g1");
    assert_eq!(of("tu rey de g1"), "de tu rey de g1");
}
