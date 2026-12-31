//! Pruebas de reglas, plantilla y verificador con variantes fijas, sin motor.

use crate::{
    line::Line,
    rules::find_facts,
    text::{phrases::Phrases, template, verify::check},
    EngineLine, ExplainRequest, Fact, FactKind, Grade, Language, Level, PieceAt, Score, Side,
    Verdict,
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
fn template_text() {
    let case = Case::new(COLLE, &COLLE_LINES);
    let chosen = template::choose(&case.facts, Level::Intermediate);
    let text = |language| {
        let sentences = template::write(&chosen, &case.verdict, &case.phrases(language));
        let texts: Vec<String> = sentences.into_iter().map(|s| s.text).collect();
        texts.join(" ")
    };
    assert_eq!(
        text(Language::Es),
        "9.h3 es un error grave. Tras 9...e4, el peón de e4 ataca a la vez a tu alfil de d3 y a tu caballo de f3. \
         Tras 10.Ac2 exf3 11.Cxf3, pierdes un caballo a cambio de un peón. \
         Era mejor 9.dxe5. Así, tu peón de e5 amenaza capturar al alfil de d6."
    );
    assert_eq!(
        text(Language::En),
        "9.h3 is a blunder. After 9...e4, the pawn on e4 attacks your bishop on d3 and your knight on f3 at once. \
         After 10.Bc2 exf3 11.Nxf3, you lose a knight for a pawn. \
         9.dxe5 was better. With that, your pawn on e5 threatens to win the bishop on d6."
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

const FORK_ES: &str = "9.h3 es un error grave. Tras 9...e4, el peón de e4 ataca a la vez a tu alfil de d3 y a tu caballo de f3.";
const LOSS_ES: &str = "Tras 10.Ac2 exf3 11.Cxf3, pierdes un caballo a cambio de un peón.";
const FORK_EN: &str = "9.h3 is a blunder. After 9...e4, the pawn on e4 attacks your bishop on d3 and your knight on f3 at once.";

#[test]
fn verifier_accepts_another_wording() {
    for (source, text, language) in [
        (FORK_ES, FORK_ES, Language::Es),
        (FORK_ES, "9.h3 es un error grave porque tras 9...e4 el peón de e4 está atacando a la vez a tu alfil de d3 y a tu caballo de f3.", Language::Es),
        (LOSS_ES, "Luego, tras 10.Ac2 exf3 11.Cxf3, pierdes un caballo a cambio de un peón.", Language::Es),
        (FORK_EN, "9.h3 is a blunder because after 9...e4 the pawn on e4 is attacking both your bishop on d3 and your knight on f3 at once.", Language::En),
    ] {
        assert_eq!(check(text, source, language), [], "{text}");
    }
}

#[test]
fn verifier_rejects_another_meaning() {
    for (source, text) in [
        // Jugadas cambiadas, de menos o de más.
        (FORK_ES, "9.h3 es un error grave. Tras 9...c4, el peón de e4 ataca a la vez a tu alfil de d3 y a tu caballo de f3."),
        (FORK_ES, "9.h3 es un error grave. El peón de e4 ataca a la vez a tu alfil de d3 y a tu caballo de f3."),
        (LOSS_ES, "Tras 10.Ac2 exf3 11.Cxf3 Dh4, pierdes un caballo a cambio de un peón."),
        // Otra pieza, otra casilla, otro dueño u otro orden.
        (FORK_ES, "9.h3 es un error grave. Tras 9...e4, el peón de e4 ataca a la vez a tu torre de d3 y a tu caballo de f3."),
        (FORK_ES, "9.h3 es un error grave. Tras 9...e4, tu peón de e4 ataca a la vez a tu alfil de d3 y a tu caballo de f3."),
        (FORK_ES, "9.h3 es un error grave. Tras 9...e4, tu alfil de d3 ataca a la vez al peón de e4 y a tu caballo de f3."),
        // Otro resultado o veredicto.
        (LOSS_ES, "Tras 10.Ac2 exf3 11.Cxf3, ganas un caballo a cambio de un peón."),
        (LOSS_ES, "Tras 10.Ac2 exf3 11.Cxf3, no pierdes un caballo a cambio de un peón."),
        (LOSS_ES, "Tras 10.Ac2 exf3 11.Cxf3, pierdes un peón a cambio de una dama."),
        (LOSS_ES, "Tras 10.Ac2 exf3 11.Cxf3, pierdes un peón a cambio de un caballo."),
        (FORK_ES, "9.h3 es un error. Tras 9...e4, el peón de e4 ataca a la vez a tu alfil de d3 y a tu caballo de f3."),
        // La causa al revés.
        (FORK_ES, "9.h3 es un error grave, así que tras 9...e4, el peón de e4 ataca a la vez a tu alfil de d3 y a tu caballo de f3."),
        // Ideas añadidas.
        (LOSS_ES, "Tras 10.Ac2 exf3 11.Cxf3, pierdes un caballo a cambio de un peón y la iniciativa."),
        (LOSS_ES, "Tras 10.Ac2 exf3 11.Cxf3, pierdes un caballo a cambio de un peón en 3 jugadas."),
    ] {
        assert!(!check(text, source, Language::Es).is_empty(), "{text}");
    }
}

#[test]
fn the_price_of_the_best_move_is_not_its_reason() {
    let case = Case::new(
        "rn2k2r/pbqpbp1p/1p3npB/2pp4/2P4N/2N3P1/PP2PPBP/R2Q1RK1 b kq - 1 10",
        &[
            (
                "d5d4 c3b5 c7c8 h6g7 a7a6 g7f6 a6b5 f6h8 b5c4 h8d4",
                Score::Cp(-550),
            ),
            ("a7a6 c4d5 d7d6 e2e4 b8d7 f1e1", Score::Cp(-229)),
        ],
    );
    let chosen = template::choose(&case.facts, Level::Advanced);
    let sentences = template::write(&chosen, &case.verdict, &case.phrases(Language::Es));
    let last = &sentences[sentences.len() - 1].text;
    assert_eq!(
        last,
        "Era mejor 10...a6, aunque tras 11.cxd5, pierdes un peón."
    );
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
fn a_recapture_after_the_last_move_is_not_a_loss() {
    // La variante del motor acaba en 29.Dxc5 y las negras recapturan.
    let case = Case::new(
        "2r3k1/p4p1p/6p1/3Brb2/Q1P5/P2q4/5PPP/R4RK1 b - - 1 24",
        &[
            (
                "d3d4 a1d1 d4c5 f1e1 e5e7 h2h3 f5d7 a4b4 a7a5 b4c5",
                Score::Cp(-212),
            ),
            ("f5e6", Score::Cp(0)),
        ],
    );
    let lost = case.find(|kind| matches!(kind, FactKind::MaterialChange { .. }));
    assert!(lost.is_none(), "{lost:?}");
}

#[test]
fn an_outpost_is_in_enemy_territory() {
    let outpost = |fen, uci| {
        let case = Case::new(fen, &[(uci, Score::Cp(50))]);
        let found = case.find(|kind| matches!(kind, FactKind::Outpost { .. }));
        found.is_some()
    };
    assert!(!outpost("4k3/8/8/8/8/1P2N3/8/4K3 w - - 0 1", "e3c4"));
    assert!(outpost("4k3/8/8/8/1P2N3/8/8/4K3 w - - 0 1", "e4c5"));
}

#[test]
fn spanish_contractions() {
    use crate::text::notation::{of, to};
    assert_eq!(to("el rey de g1"), "al rey de g1");
    assert_eq!(of("el rey de g1"), "del rey de g1");
    assert_eq!(of("tu rey de g1"), "de tu rey de g1");
}
