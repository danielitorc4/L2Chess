//! Explicaciones de jugadas de ajedrez.
//!
//! El motor y las reglas deciden; la IA solo redacta. Este crate no depende de
//! Tauri ni de los módulos de En Croissant, para probarlo sin compilar la app.
//!
//! La función pública será una sola, con esta firma:
//!
//! ```text
//! impl Coach { pub async fn explain(&self, request: &ExplainRequest) -> Result<Explanation, CoachError> }
//! ```
//!
//! `Coach` mantiene lo que sobrevive entre consultas: el motor y la IA cargada.

pub mod contract;
mod error;

pub use contract::*;
pub use error::CoachError;
