//! Extrae de las variantes del motor los hechos que explican la jugada.
//!
//! Cada regla mira las dos líneas que importan, la consultada y la mejor, y
//! anota solo lo que se puede comprobar en el tablero.

mod endgame;
mod material;
mod pawns;
mod position;
mod tactics;

use crate::{line::Line, EngineLine, Evidence, Fact, FactKind, Grade, PieceAt, Side, Verdict};
use shakmaty::{Chess, Position};
use shakmaty_syzygy::Tablebase;

/// Hechos que se guardan como mucho. Al redactor solo llegan los primeros.
const MAX_FACTS: usize = 8;

/// Hecho aún sin identificador ni peso definitivo.
struct Found {
    kind: FactKind,
    favors: Side,
    weight: f32,
    evidence: Evidence,
}

impl Found {
    fn new(kind: FactKind, favors: Side, weight: f32, line: usize, ply: usize) -> Self {
        Self {
            kind,
            favors,
            weight,
            evidence: Evidence {
                line: line as u8,
                ply: ply as u8,
            },
        }
    }
}

pub fn find_facts(
    engine: &[EngineLine],
    lines: &[Line],
    verdict: &Verdict,
    tables: Option<&Tablebase<Chess>>,
) -> Vec<Fact> {
    let mover = lines[0].positions[0].turn();
    let compared = if verdict.grade == Grade::Best { 1 } else { 2 };

    let mut found = Vec::new();
    for (index, line) in lines.iter().enumerate().take(compared) {
        let end = material::settled_ply(line, engine[index].score, mover);
        tactics::find(index, line, engine[index].score, end, &mut found);
        material::find(index, line, engine[index].score, end, &mut found);
        pawns::find(index, line, end, &mut found);
        if let Some(tables) = tables {
            endgame::find(index, line, tables, &mut found);
        }
        position::find(index, line, verdict.grade, &mut found);
    }
    drop_after_mate(&mut found);
    drop_fork_victims(&mut found);
    let mut found = keep_differences(found);
    for fact in &mut found {
        fact.weight = (fact.weight * relevance(fact, verdict.grade, mover.into())).clamp(0.0, 1.0);
    }
    found.sort_by(|a, b| b.weight.total_cmp(&a.weight));
    found.truncate(MAX_FACTS);
    found
        .into_iter()
        .enumerate()
        .map(|(i, f)| Fact {
            id: format!("f{}", i + 1),
            kind: f.kind,
            favors: f.favors,
            weight: f.weight,
            evidence: f.evidence,
        })
        .collect()
}

/// Si una línea acaba en mate cercano, lo demás que pase en ella da igual.
fn drop_after_mate(found: &mut Vec<Found>) {
    let mated: Vec<u8> = found
        .iter()
        .filter(|f| matches!(f.kind, FactKind::ForcedMate { moves, .. } if moves <= tactics::SHORT_MATE))
        .map(|f| f.evidence.line)
        .collect();
    found.retain(|f| {
        matches!(f.kind, FactKind::ForcedMate { .. }) || !mated.contains(&f.evidence.line)
    });
}

/// Una pieza que cae por un ataque doble ya está contada en el ataque doble.
fn drop_fork_victims(found: &mut Vec<Found>) {
    let victims: Vec<(u8, PieceAt)> = found
        .iter()
        .filter_map(|f| match &f.kind {
            FactKind::Fork { targets, .. } => Some((f.evidence.line, targets)),
            _ => None,
        })
        .flat_map(|(line, targets)| targets.iter().map(move |t| (line, t.clone())))
        .collect();
    found.retain(|f| match &f.kind {
        FactKind::HangingPiece { piece, .. } => {
            !victims.contains(&(f.evidence.line, piece.clone()))
        }
        _ => true,
    });
}

/// Lo que pasa igual con la jugada consultada y con la mejor no explica nada:
/// se queda una sola vez y con menos peso. También quita repeticiones.
fn keep_differences(found: Vec<Found>) -> Vec<Found> {
    let mut kept: Vec<Found> = Vec::new();
    for fact in found {
        match kept.iter_mut().find(|k| k.kind == fact.kind) {
            Some(same) if same.evidence.line != fact.evidence.line => same.weight *= 0.4,
            Some(_) => {}
            None => kept.push(fact),
        }
    }
    kept
}

/// Un hecho pesa más si va en el sentido del veredicto. Si la jugada es mala,
/// interesa lo que consigue el rival y lo que daba la mejor; si es buena, lo
/// que consigue la propia jugada.
fn relevance(fact: &Found, grade: Grade, mover: Side) -> f32 {
    let good_for_mover = fact.favors == mover;
    let expected = match (grade, fact.evidence.line) {
        (Grade::Best | Grade::Good, _) | (_, 1) => good_for_mover,
        _ => !good_for_mover,
    };
    match (expected, grade) {
        (true, _) => 1.0,
        // De una jugada mala también importa qué buscaba.
        (false, Grade::Inaccuracy | Grade::Mistake | Grade::Blunder) => 0.5,
        (false, _) => 0.3,
    }
}
