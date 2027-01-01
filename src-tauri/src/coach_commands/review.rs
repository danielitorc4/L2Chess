use std::path::PathBuf;

use coach::{Coach, CoachError, EngineConfig, GameReview, GameToReview, ReviewSummary};
use tauri::State;

use super::CoachStore;

/// Analiza una partida y guarda el resultado. Tarda alrededor de un minuto: la
/// cola la lleva la interfaz, que pide las partidas de una en una.
#[tauri::command]
#[specta::specta]
pub async fn review_game(
    engine: PathBuf,
    game: GameToReview,
    store: State<'_, CoachStore>,
) -> Result<GameReview, CoachError> {
    // Antes de analizar: sin base se perdería un minuto de trabajo.
    let store = store.get()?;
    let review = Coach::new(EngineConfig::new(engine), None)
        .review(&game)
        .await?;
    store.save_review(&review)?;
    Ok(review)
}

#[tauri::command]
#[specta::specta]
pub async fn get_game_review(
    key: String,
    store: State<'_, CoachStore>,
) -> Result<Option<GameReview>, CoachError> {
    store.get()?.find_review(&key)
}

/// Partidas ya analizadas, de la más reciente a la más antigua.
#[tauri::command]
#[specta::specta]
pub async fn reviewed_games(
    store: State<'_, CoachStore>,
) -> Result<Vec<ReviewSummary>, CoachError> {
    store.get()?.reviewed_games()
}
