use coach::{CoachError, Reading};
use tauri::State;

use super::CoachStore;

/// Estado de lectura y notas de los libros que tienen algo anotado.
#[tauri::command]
#[specta::specta]
pub async fn readings(store: State<'_, CoachStore>) -> Result<Vec<Reading>, CoachError> {
    store.get()?.readings()
}

/// Guarda el estado y las notas de un libro; vacíos, lo quita.
#[tauri::command]
#[specta::specta]
pub async fn save_reading(
    reading: Reading,
    store: State<'_, CoachStore>,
) -> Result<(), CoachError> {
    store.get()?.save_reading(&reading)
}
