use specta::Type;

/// Fallos que impiden dar una explicación. Que la IA falle no es uno de ellos:
/// en ese caso se responde con la plantilla.
#[derive(Debug, thiserror::Error)]
pub enum CoachError {
    #[error("Invalid position: {0}")]
    InvalidPosition(String),

    #[error("Illegal move: {0}")]
    IllegalMove(String),

    #[error("Engine error: {0}")]
    Engine(String),

    #[error("Database error: {0}")]
    Database(#[from] rusqlite::Error),

    #[error("Invalid stored data: {0}")]
    StoredData(#[from] serde_json::Error),

    #[error("coach.db was created by a newer version ({0})")]
    NewerDatabase(u32),

    /// La base no se pudo abrir al arrancar. Lleva el motivo.
    #[error("coach.db is not available: {0}")]
    Unavailable(String),
}

/// En la interfaz, los errores son su mensaje, como en En Croissant.
impl serde::Serialize for CoachError {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.collect_str(self)
    }
}

impl Type for CoachError {
    fn inline(types: &mut specta::TypeMap, generics: specta::Generics) -> specta::DataType {
        String::inline(types, generics)
    }
}
