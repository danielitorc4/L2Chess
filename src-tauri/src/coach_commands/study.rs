use std::path::PathBuf;

use coach::{Attempt, Coach, CoachError, EngineConfig, EngineLine, GameWeights, StudyAnswer, StudyQueue};
use tauri::State;

use super::CoachStore;

/// Los ejercicios que tocan hoy. `today` es el día local, `AAAA-MM-DD`.
#[tauri::command]
#[specta::specta]
pub async fn study_queue(
    today: String,
    weights: GameWeights,
    store: State<'_, CoachStore>,
) -> Result<StudyQueue, CoachError> {
    store.get()?.study_queue(&today, &weights)
}

/// Apunta el resultado de un ejercicio y cuándo vuelve.
#[tauri::command]
#[specta::specta]
pub async fn answer_exercise(
    answer: StudyAnswer,
    store: State<'_, CoachStore>,
) -> Result<(), CoachError> {
    store.get()?.save_answer(&answer)
}

/// Dice si una jugada resuelve un ejercicio. `lines` son las del ejercicio.
#[tauri::command]
#[specta::specta]
pub async fn check_exercise_move(
    engine: PathBuf,
    fen: String,
    uci: String,
    lines: Vec<EngineLine>,
) -> Result<Attempt, CoachError> {
    Coach::new(EngineConfig::new(engine), None)
        .check_move(&fen, &uci, &lines)
        .await
}
