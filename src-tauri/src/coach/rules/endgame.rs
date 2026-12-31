//! Resultado exacto de los finales con pocas piezas.

use shakmaty::{Chess, Position};
use shakmaty_syzygy::{AmbiguousWdl, Tablebase, Wdl};

use super::Found;
use crate::{line::Line, FactKind, Grade, Side};

/// Anota el resultado tras la primera jugada de la línea, si hay tabla para
/// ese material.
pub fn find(
    index: usize,
    line: &Line,
    grade: Grade,
    tables: &Tablebase<Chess>,
    found: &mut Vec<Found>,
) {
    let after = &line.positions[1];
    let Some(winner) = winner(after, tables) else {
        return;
    };
    let mover: Side = line.positions[0].turn().into();
    let favors = winner.unwrap_or_else(|| favored_by_draw(index, mover, grade));
    let kind = FactKind::TablebaseResult { winner };
    found.push(Found::new(kind, favors, 0.95, index, 1));
}

/// Unas tablas son buenas para quien las encuentra, salvo que su jugada haya
/// dejado escapar algo mejor.
fn favored_by_draw(index: usize, mover: Side, grade: Grade) -> Side {
    let slipped = index == 0 && !matches!(grade, Grade::Best | Grade::Good);
    match (slipped, mover) {
        (false, _) => mover,
        (true, Side::White) => Side::Black,
        (true, Side::Black) => Side::White,
    }
}

/// `None` si no hay tabla; `Some(None)` si son tablas.
fn winner(position: &Chess, tables: &Tablebase<Chess>) -> Option<Option<Side>> {
    if position.board().occupied().count() > tables.max_pieces() {
        return None;
    }
    // Con el contador de 50 jugadas a medias, un final ganado puede ser
    // dudoso: entonces no se afirma nada.
    let turn = position.turn();
    match tables.probe_wdl(position).ok()? {
        AmbiguousWdl::Win => Some(Some(turn.into())),
        AmbiguousWdl::Loss => Some(Some((!turn).into())),
        other => match other.unambiguous()? {
            Wdl::Draw | Wdl::CursedWin | Wdl::BlessedLoss => Some(None),
            Wdl::Win | Wdl::Loss => None,
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_draw_is_good_unless_a_win_slipped_away() {
        let favored = |index, grade| favored_by_draw(index, Side::White, grade);
        assert_eq!(favored(0, Grade::Best), Side::White);
        assert_eq!(favored(0, Grade::Blunder), Side::Black);
        assert_eq!(favored(1, Grade::Blunder), Side::White);
    }
}
