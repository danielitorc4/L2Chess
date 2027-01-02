//! Explicaciones de jugadas de ajedrez.
//!
//! El motor y las reglas deciden; la IA solo redacta. Este crate no depende de
//! Tauri ni de los módulos de En Croissant, para probarlo sin compilar la app.
//!
//! Se usa a través de [`Coach::explain`], [`Coach::review`],
//! [`Coach::check_move`] y [`Coach::evaluate_moves`]. Recorrido de una consulta: `engine`
//! analiza, `rules` extrae los hechos, `model` o `text::template` los redacta y
//! `text::verify` comprueba lo que ha escrito la IA.

mod board;
pub mod contract;
mod engine;
mod error;
mod exercise;
mod explain;
mod highlight;
mod line;
mod model;
mod opening;
mod process;
mod prompt;
mod review;
mod rules;
mod store;
mod text;

#[cfg(test)]
mod tests;

pub use contract::*;
pub use engine::{Analysis, EngineConfig, SearchLimit};
pub use error::CoachError;
pub use explain::{Coach, Trace};
pub use model::{free_gpu_mib, Loaded, ModelConfig};
pub use store::Store;
