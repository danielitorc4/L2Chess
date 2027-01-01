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
    if let Some(stored) = store.find_explanation(&request)? {
        return Ok(stored);
    }
    let coach = Coach::new(EngineConfig::new(engine), None);
    // Los momentos de una partida analizada ya tienen el trabajo del motor hecho.
    let explanation = match store.find_analysis(&request)? {
        Some(analysis) => coach.explain_analysis(&request, analysis).await?,
        None => coach.explain(&request).await?,
    };
    store.save_explanation(&explanation)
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
