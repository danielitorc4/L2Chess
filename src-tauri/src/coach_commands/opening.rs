use coach::{Coach, CoachError, EngineLine, EngineSettings, OpeningMove, StoredOpening};
use tauri::State;

use super::CoachStore;

/// Estadísticas guardadas de una consulta al explorador, o nulo.
#[tauri::command]
#[specta::specta]
pub async fn stored_opening(
    query: String,
    store: State<'_, CoachStore>,
) -> Result<Option<StoredOpening>, CoachError> {
    store.get()?.stored_opening(&query)
}

/// Guarda las estadísticas de una consulta al explorador.
#[tauri::command]
#[specta::specta]
pub async fn save_opening(
    query: String,
    moves: Vec<OpeningMove>,
    store: State<'_, CoachStore>,
) -> Result<(), CoachError> {
    store.get()?.save_opening(&query, &moves)
}

/// Valora las jugadas pedidas y las mejores de la posición, de mejor a peor.
#[tauri::command]
#[specta::specta]
pub async fn evaluate_moves(
    engine: EngineSettings,
    fen: String,
    moves: Vec<String>,
) -> Result<Vec<EngineLine>, CoachError> {
    Coach::new(engine.into(), None)
        .evaluate_moves(&fen, &moves)
        .await
}
