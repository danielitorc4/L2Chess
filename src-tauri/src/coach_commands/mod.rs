//! Comandos de Tauri del crate `coach`. Aquí solo se conecta: las decisiones
//! están en `coach`, que se prueba sin compilar la app.
//!
//! El motor y sus recursos llegan desde la interfaz, igual que en `get_best_moves`.

pub mod explain;
pub mod opening;
pub mod reading;
pub mod review;
pub mod study;

use coach::{CoachError, Store};
use tauri::Manager;

/// `coach.db`, o por qué no se pudo abrir. Sin ella el resto de la app funciona,
/// y cada comando responde con el motivo.
pub struct CoachStore(Result<Store, String>);

impl CoachStore {
    fn get(&self) -> Result<&Store, CoachError> {
        self.0
            .as_ref()
            .map_err(|reason| CoachError::Unavailable(reason.clone()))
    }
}

/// Abre `coach.db` en la carpeta de datos y la deja en el estado de Tauri. Si
/// falla, el archivo se queda como estaba: dentro están los análisis del usuario.
pub fn open_store(app: &tauri::App) {
    let open = || -> Result<Store, Box<dyn std::error::Error>> {
        let folder = app.path().app_data_dir()?;
        std::fs::create_dir_all(&folder)?;
        Ok(Store::open(&folder.join("coach.db"))?)
    };
    let store = open().map_err(|e| {
        log::error!("Could not open coach.db: {e}");
        e.to_string()
    });
    app.manage(CoachStore(store));
}
