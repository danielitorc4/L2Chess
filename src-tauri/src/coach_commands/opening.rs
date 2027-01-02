use coach::{
    Coach, CoachError, EngineLine, EngineSettings, OpeningMove, RepertoireMove, StoredOpening,
};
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

/// Las respuestas elegidas por un perfil. `players` son sus nombres, en minúsculas.
#[tauri::command]
#[specta::specta]
pub async fn repertoire(
    players: Vec<String>,
    store: State<'_, CoachStore>,
) -> Result<Vec<RepertoireMove>, CoachError> {
    store.get()?.repertoire(&players)
}

/// Guarda la respuesta elegida para una posición.
#[tauri::command]
#[specta::specta]
pub async fn save_repertoire_move(
    players: Vec<String>,
    chosen: RepertoireMove,
    store: State<'_, CoachStore>,
) -> Result<(), CoachError> {
    store.get()?.save_repertoire_move(&players, &chosen)
}

/// Quita la respuesta elegida para una posición.
#[tauri::command]
#[specta::specta]
pub async fn remove_repertoire_move(
    players: Vec<String>,
    position: String,
    store: State<'_, CoachStore>,
) -> Result<(), CoachError> {
    store.get()?.remove_repertoire_move(&players, &position)
}
