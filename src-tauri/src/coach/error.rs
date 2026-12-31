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
}
