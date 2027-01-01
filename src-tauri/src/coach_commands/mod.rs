//! Comandos de Tauri del crate `coach`. Aquí solo se conecta: las decisiones
//! están en `coach`, que se prueba sin compilar la app.
//!
//! El motor llega como ruta desde la interfaz, igual que en `get_best_moves`.

pub mod explain;
pub mod review;

use coach::{CoachError, Store};
use tauri::Manager;

/// Abre `coach.db` en la carpeta de datos y la deja en el estado de Tauri.
pub fn open_store(app: &tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let folder = app.path().app_data_dir()?;
    std::fs::create_dir_all(&folder)?;
    let store = Store::open(&folder.join("coach.db"))
        .inspect_err(|e: &CoachError| log::error!("Could not open coach.db: {e}"))?;
    app.manage(store);
    Ok(())
}
