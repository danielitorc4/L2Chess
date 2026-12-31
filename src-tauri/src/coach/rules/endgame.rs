//! Resultado exacto de los finales con pocas piezas.

use shakmaty::{Chess, Position};
use shakmaty_syzygy::{AmbiguousWdl, Tablebase, Wdl};

use super::Found;
use crate::{line::Line, FactKind, Side};

/// Anota el resultado tras la primera jugada de la línea, si hay tabla para
/// ese material.
pub fn find(index: usize, line: &Line, tables: &Tablebase<Chess>, found: &mut Vec<Found>) {
    let after = &line.positions[1];
    let Some(winner) = winner(after, tables) else {
        return;
    };
    let mover: Side = line.positions[0].turn().into();
    // Unas tablas favorecen a quien defiende: con la jugada mala, al rival, y
    // con la buena, a quien la encuentra.
    let favors = winner.unwrap_or(match (index, mover) {
        (0, Side::White) => Side::Black,
        (0, Side::Black) => Side::White,
        _ => mover,
    });
    let kind = FactKind::TablebaseResult { winner };
    found.push(Found::new(kind, favors, 0.95, index, 1));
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
