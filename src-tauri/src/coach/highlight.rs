//! Reconoce las jugadas geniales y brillantes de una partida.
//!
//! Chess.com no publica su criterio exacto. Este exige lo que da sentido a cada
//! nombre y, en la duda, calla: es peor premiar una jugada corriente.

use shakmaty::{Board, Chess, Move, Position, Role};

use crate::{
    board::{exchange_from, value},
    EngineLine, Grade, Highlight, Verdict,
};

/// Lo que se puede apartar de la mejor una jugada brillante.
const NEARLY_BEST: f32 = 2.0;
/// Diferencia con la segunda para que una jugada sea la única buena: la de un
/// error grave. Con menos, una partida corriente se llena de jugadas geniales.
const ONLY_GOOD: f32 = 15.0;
/// Por debajo, la jugada deja al jugador peor: no hay nada que celebrar.
const HOLDS: f32 = 45.0;
/// Si otra jugada ya ganaba con esta claridad, encontrar esta no decidía nada.
const DECIDED: f32 = 90.0;
/// Material que se entrega, como mínimo la calidad.
const SACRIFICE: i32 = 200;

/// Jugadas que merecen comparar la mejor con la segunda.
pub fn is_candidate(
    position: &Chess,
    previous: Option<&Move>,
    played: Move,
    verdict: &Verdict,
) -> bool {
    let drop = verdict.win_chance_best - verdict.win_chance_played;
    verdict.win_chance_played >= HOLDS
        && drop <= NEARLY_BEST
        && position.legal_moves().len() > 1
        && (!is_obvious(position, previous, played) || is_sacrifice(position, played))
}

/// `lines`: las dos mejores jugadas de `position`, de mejor a peor.
pub fn highlight(
    position: &Chess,
    played: Move,
    uci: &str,
    lines: &[EngineLine],
) -> Option<Highlight> {
    let chance = |line: &EngineLine| line.score.win_chance();
    let is_played = |line: &&EngineLine| line.moves[0] == uci;
    let best = lines.first()?;
    let own = lines.iter().find(is_played)?;
    let other = lines.iter().find(|line| !is_played(line))?;
    if chance(own) < HOLDS || chance(other) >= DECIDED {
        return None;
    }
    if is_sacrifice(position, played) {
        return (chance(best) - chance(own) <= NEARLY_BEST).then_some(Highlight::Brilliant);
    }
    (is_played(&best) && chance(own) - chance(other) >= ONLY_GOOD).then_some(Highlight::Great)
}

/// Si `highlight` sigue valiendo cuando una búsqueda más profunda cambia el
/// veredicto de la jugada.
pub fn still_deserved(highlight: Highlight, verdict: &Verdict) -> bool {
    match highlight {
        Highlight::Great => verdict.grade == Grade::Best,
        Highlight::Brilliant => verdict.win_chance_best - verdict.win_chance_played <= NEARLY_BEST,
    }
}

/// Recapturar o tomar una pieza que se regala lo ve cualquiera.
fn is_obvious(position: &Chess, previous: Option<&Move>, played: Move) -> bool {
    let recaptures = previous.is_some_and(|mv| mv.is_capture() && mv.to() == played.to());
    let wins_material = played
        .from()
        .and_then(|from| exchange_from(position.board(), from, played.to()))
        .is_some_and(|gain| gain >= value(Role::Pawn));
    played.is_capture() && (recaptures || wins_material)
}

/// Si la jugada deja tomar una pieza pudiendo evitarlo. Una pieza que ya estaba
/// perdida no es un sacrificio.
fn is_sacrifice(position: &Chess, played: Move) -> bool {
    let given = material_given(position, played);
    given >= SACRIFICE
        && position
            .legal_moves()
            .iter()
            .any(|other| given - material_given(position, *other) >= SACRIFICE)
}

/// Material que puede ganar el rival tras `mv`, contando lo que ella captura y
/// la mejor respuesta. Los peones que se recuperan después son compensación.
fn material_given(position: &Chess, mv: Move) -> i32 {
    let mut after = position.clone();
    after.play_unchecked(mv);
    let lost = after
        .legal_moves()
        .iter()
        .filter_map(|reply| {
            let victim = reply.capture().filter(|role| *role != Role::Pawn)?;
            let mut next = after.clone();
            next.play_unchecked(*reply);
            let regained = next
                .legal_moves()
                .iter()
                .filter_map(|mv| piece_gain(next.board(), mv))
                .max()
                .unwrap_or(0);
            Some(value(victim) - regained.max(0))
        })
        .max()
        .unwrap_or(0);
    lost - mv.capture().map_or(0, value)
}

fn piece_gain(board: &Board, mv: &Move) -> Option<i32> {
    mv.capture().filter(|role| *role != Role::Pawn)?;
    exchange_from(board, mv.from()?, mv.to())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::Score;
    use shakmaty::{fen::Fen, uci::UciMove, CastlingMode};

    fn at(fen: &str, uci: &str) -> (Chess, Move) {
        let position: Chess = fen
            .parse::<Fen>()
            .unwrap()
            .into_position(CastlingMode::Standard)
            .unwrap();
        let mv = uci.parse::<UciMove>().unwrap().to_move(&position).unwrap();
        (position, mv)
    }

    fn sacrifices(fen: &str, uci: &str) -> bool {
        let (position, mv) = at(fen, uci);
        is_sacrifice(&position, mv)
    }

    fn line(uci: &str, cp: i32) -> EngineLine {
        EngineLine {
            moves: vec![uci.into()],
            score: Score::Cp(cp),
            depth: 15,
        }
    }

    /// Mate de Légal: la dama queda en d1 a cambio de un peón.
    const LEGAL: &str = "r2qkbnr/ppp2p1p/2np2p1/4p3/2B1P1b1/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 0 5";

    #[test]
    fn recognizes_sacrifices() {
        assert!(sacrifices(LEGAL, "f3e5"));
        // Morphy, 1858: caballo por peones en b5.
        let opera = "rn2kb1r/p3qppp/2p2n2/1p2p1B1/2B1P3/1QN5/PPP2PPP/R3K2R w KQkq - 0 10";
        assert!(sacrifices(opera, "c3b5"));
        // Fischer, 1956: la dama de b6.
        let fischer = "r3r1k1/pp3pbp/1qp3p1/2B5/2BP2b1/Q1n2N2/P4PPP/3R1K1R b - - 3 17";
        assert!(sacrifices(fischer, "g4e6"));
    }

    #[test]
    fn a_trade_or_a_lost_piece_is_not_a_sacrifice() {
        let trade = "r1bqkb1r/pppp1ppp/2n2n2/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4";
        assert!(!sacrifices(trade, "b5c6"));
        assert!(!sacrifices(trade, "e1g1"));
        // El caballo de a8 cae hagan lo que hagan las blancas.
        let trapped = "Nk6/p7/8/8/8/8/6PP/6K1 w - - 0 1";
        assert!(!sacrifices(trapped, "h2h3"));
    }

    #[test]
    fn a_great_move_is_the_only_good_one() {
        let quiet = "r1bqkb1r/pppp1ppp/2n2n2/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4";
        let (position, mv) = at(quiet, "e1g1");
        let grade = |own, other| {
            highlight(
                &position,
                mv,
                "e1g1",
                &[line("e1g1", own), line("d2d3", other)],
            )
        };
        assert_eq!(grade(20, -150), Some(Highlight::Great));
        assert_eq!(grade(20, 0), None);
        // Ya perdía, o ya ganaba con cualquiera.
        assert_eq!(grade(-200, -600), None);
        assert_eq!(grade(1500, 700), None);
        let second = [line("d2d3", 200), line("e1g1", 0)];
        assert_eq!(highlight(&position, mv, "e1g1", &second), None);
    }

    #[test]
    fn a_brilliant_move_must_be_sound_and_needed() {
        let (position, mv) = at(LEGAL, "f3e5");
        let grade = |lines: &[EngineLine]| highlight(&position, mv, "f3e5", lines);
        let sound = [line("f3e5", 300), line("h2h3", 250)];
        assert_eq!(grade(&sound), Some(Highlight::Brilliant));
        assert_eq!(grade(&[line("h2h3", 300), line("f3e5", 0)]), None);
        assert_eq!(grade(&[line("f3e5", 1500), line("h2h3", 900)]), None);
    }

    #[test]
    fn skips_recaptures_and_free_pieces() {
        let recapture = "r1bqkb1r/1ppp1ppp/p1B2n2/4p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 0 5";
        let (position, mv) = at(recapture, "d7c6");
        assert!(is_obvious(&position, None, mv));
        let free_pawn = "r1bqkb1r/pppp1ppp/2n2n2/1B2p3/4P3/5N2/PPPP1PPP/RNBQ1RK1 b kq - 5 4";
        let (position, mv) = at(free_pawn, "f6e4");
        assert!(is_obvious(&position, None, mv));
        let (position, mv) = at(recapture, "f8c5");
        assert!(!is_obvious(&position, None, mv));
    }
}
