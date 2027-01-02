use log::info;
use serde::{Deserialize, Serialize};
use shakmaty::{fen::Fen, san::San, Chess, EnPassantMode, Position, Setup};

use lazy_static::lazy_static;
use specta::Type;
use strsim::{jaro_winkler, sorensen_dice};

use crate::error::Error;

#[derive(Debug, Clone)]
struct Opening {
    _eco: String,
    name: String,
    setup: Setup,
    pgn: Option<String>,
}

#[derive(Debug, Clone, Type, Serialize)]
pub struct OutOpening {
    name: String,
    fen: String,
}

impl From<&Opening> for OutOpening {
    fn from(opening: &Opening) -> Self {
        Self {
            name: opening.name.clone(),
            fen: Fen::try_from_setup(opening.setup.clone())
                .unwrap()
                .to_string(),
        }
    }
}

#[derive(Deserialize)]
struct OpeningRecord {
    eco: String,
    name: String,
    pgn: String,
}

const TSV_DATA: [&[u8]; 5] = [
    include_bytes!("../data/a.tsv"),
    include_bytes!("../data/b.tsv"),
    include_bytes!("../data/c.tsv"),
    include_bytes!("../data/d.tsv"),
    include_bytes!("../data/e.tsv"),
];

const FISCHER_RANDOM_DATA: &[u8] = include_bytes!("../data/frc.tsv");

#[derive(Deserialize)]
struct FischerRandomRecord {
    name: String,
    fen: String,
}

#[tauri::command]
#[specta::specta]
pub fn get_opening_from_fen(fen: &str) -> Result<String, Error> {
    let fen: Fen = fen.parse()?;
    get_opening_from_setup(fen.into_setup())
}

#[tauri::command]
#[specta::specta]
pub fn get_opening_from_name(name: &str) -> Result<String, Error> {
    OPENINGS
        .iter()
        .find(|o| o.name == name)
        .map(|o| o.pgn.clone().expect("opening without pgn"))
        .ok_or_else(|| Error::NoOpeningFound)
}

#[tauri::command]
#[specta::specta]
pub fn get_opening_from_fens(fens: Vec<String>) -> Result<String, Error> {
    for fen in fens.into_iter().rev() {
        if let Ok(opening) = get_opening_from_fen(&fen) {
            return Ok(opening);
        }
    }
    Err(Error::NoOpeningFound)
}

/// Sin los contadores de jugadas, que cambian según el orden en que se llegue.
fn without_counters(setup: Setup) -> Setup {
    Setup {
        halfmoves: 0,
        fullmoves: std::num::NonZeroU32::MIN,
        ..setup
    }
}

pub fn get_opening_from_setup(setup: Setup) -> Result<String, Error> {
    let setup = without_counters(setup);
    OPENINGS
        .iter()
        .find(|o| o.setup == setup)
        .map(|o| o.name.clone())
        .ok_or_else(|| Error::NoOpeningFound)
}

#[tauri::command]
#[specta::specta]
pub async fn search_opening_name(query: String) -> Result<Vec<OutOpening>, Error> {
    let lower_query = query.to_lowercase();
    let scores = OPENINGS
        .iter()
        .map(|opening| {
            let lower_name = opening.name.to_lowercase();
            let sorenson_score = sorensen_dice(&lower_query, &lower_name);
            let jaro_score = jaro_winkler(&lower_query, &lower_name);
            let score = sorenson_score.max(jaro_score);
            (opening.clone(), score)
        })
        .collect::<Vec<_>>();
    let mut best_matches = scores
        .into_iter()
        .filter(|(_, score)| *score > 0.8)
        .collect::<Vec<_>>();

    best_matches.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap());

    let best_matches_names = best_matches
        .iter()
        .take(15)
        .map(|(o, _)| OutOpening::from(o))
        .collect();
    Ok(best_matches_names)
}

/// Todas: con los nombres traducidos, la búsqueda se hace en la interfaz.
#[tauri::command]
#[specta::specta]
pub async fn list_openings() -> Vec<OutOpening> {
    OPENINGS.iter().map(OutOpening::from).collect()
}

lazy_static! {
    static ref OPENINGS: Vec<Opening> = {
        info!("Initializing openings table...");

        let mut positions = vec![
            Opening {
                _eco: "Extra".to_string(),
                name: "Starting Position".to_string(),
                setup: Setup::default(),
                pgn: None,
            },
            Opening {
                _eco: "Extra".to_string(),
                name: "Empty Board".to_string(),
                setup: Setup::empty(),
                pgn: None,
            },
        ];

        for tsv in TSV_DATA {
            let mut rdr = csv::ReaderBuilder::new().delimiter(b'\t').from_reader(tsv);
            for result in rdr.deserialize() {
                let record: OpeningRecord = result.expect("Failed to deserialize opening");
                let mut pos = Chess::default();
                for token in record.pgn.split_whitespace() {
                    if let Ok(san) = token.parse::<San>() {
                        pos.play_unchecked(san.to_move(&pos).expect("legal move"));
                    }
                }
                positions.push(Opening {
                    _eco: record.eco,
                    name: record.name,
                    setup: without_counters(pos.to_setup(EnPassantMode::Legal)),
                    pgn: Some(record.pgn),
                });
            }
        }
        let mut rdr = csv::ReaderBuilder::new()
            .delimiter(b'\t')
            .from_reader(FISCHER_RANDOM_DATA);
        for result in rdr.deserialize() {
            let record: FischerRandomRecord = result.expect("Failed to deserialize opening");
            let fen: Fen = record.fen.parse().expect("Failed to parse fen");
            positions.push(Opening {
                _eco: "FRC".to_string(),
                name: record.name,
                setup: without_counters(fen.into_setup()),
                pgn: None,
            });
        }
        positions
    };
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_get_opening() {
        let opening =
            get_opening_from_fen("rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPPKPPP/RNBQ1BNR b kq - 1 2")
                .unwrap();
        assert_eq!(opening, "Bongcloud Attack");
    }

    /// El nombre tras cada jugada, como lo pide la interfaz.
    fn name_after(line: &str) -> String {
        let mut position = Chess::default();
        let fens = line
            .split_whitespace()
            .map(|san| {
                let san: San = san.parse().unwrap();
                position.play_unchecked(san.to_move(&position).unwrap());
                Fen::from_position(&position, EnPassantMode::Legal).to_string()
            })
            .collect();
        get_opening_from_fens(fens).unwrap()
    }

    #[test]
    fn move_order_does_not_change_the_name() {
        assert_eq!(name_after("e4 e5 Nf3 d6"), "Philidor Defense");
        assert_eq!(name_after("e4 d6 Nf3 e5"), "Philidor Defense");
        // Acaba en una jugada de caballo y no de peón: el contador es otro.
        assert_eq!(name_after("Nf3 Nc6 e4 e5"), name_after("e4 e5 Nf3 Nc6"));
    }

    #[test]
    fn a_position_without_a_name_keeps_the_previous_one() {
        assert_eq!(name_after("e4 e5 Nf3 d6 a3 a6"), "Philidor Defense");
    }

    #[test]
    fn the_list_has_every_opening_with_its_position() {
        let openings = tauri::async_runtime::block_on(list_openings());
        assert_eq!(openings.len(), OPENINGS.len());
        let philidor = openings
            .iter()
            .find(|o| o.name == "Philidor Defense")
            .unwrap();
        assert_eq!(get_opening_from_fen(&philidor.fen).unwrap(), philidor.name);
    }
}
