use std::path::PathBuf;

use coach::{Coach, CoachError, EngineConfig, ExplainRequest, StoredExplanation};
use tauri::State;

use super::CoachStore;

/// Explica una jugada. Si ya se explicó, devuelve lo guardado.
#[tauri::command]
#[specta::specta]
pub async fn explain_move(
    engine: PathBuf,
    request: ExplainRequest,
    store: State<'_, CoachStore>,
) -> Result<StoredExplanation, CoachError> {
    let store = store.get()?;
    let known = store.find_analysis(&request)?;
    let stored = store.find_explanation(&request)?.filter(|stored| {
        // Un análisis posterior de la partida puede haberla dejado anticuada.
        known
            .as_ref()
            .is_some_and(|known| known.lines == stored.explanation.lines)
    });
    let stored = match stored {
        Some(stored) => stored,
        None => {
            let coach = Coach::new(EngineConfig::new(engine), None);
            let explanation = match known {
                Some(analysis) => coach.explain_analysis(&request, analysis).await?,
                None => coach.explain(&request).await?,
            };
            store.save_explanation(&explanation)?
        }
    };
    store.apply_to_reviews(&stored.explanation)?;
    Ok(stored)
}

/// Pone o quita la marca de texto dudoso.
#[tauri::command]
#[specta::specta]
pub async fn flag_explanation(
    id: u32,
    doubtful: bool,
    store: State<'_, CoachStore>,
) -> Result<(), CoachError> {
    store.get()?.flag_explanation(id, doubtful)
}
