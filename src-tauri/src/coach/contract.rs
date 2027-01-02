//! Contrato de Explicar: lo que entra, lo que sale y los hechos que lo sustentan.
//!
//! Los tipos de TypeScript de `src/features/coach/contract.ts` se generan desde
//! aquí. Tras cambiar algo: `UPDATE_CONTRACT=1 cargo test -p coach`.

use std::{collections::HashMap, path::PathBuf};

use serde::{Deserialize, Serialize};
use shakmaty::{fen::Fen, uci::UciMove, CastlingMode, Chess, Move, Position};
use specta::Type;

use crate::CoachError;

/// El motor y los recursos que le da el usuario.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct EngineSettings {
    pub path: PathBuf,
    /// Cambian lo que tarda el análisis, no lo que se analiza.
    pub threads: u32,
    pub memory_mb: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ExplainRequest {
    /// Posición antes de la jugada.
    pub fen: String,
    /// Jugada en UCI, por ejemplo `h2h3` o `e7e8q`.
    #[serde(rename = "move")]
    pub uci: String,
    pub level: Level,
    pub language: Language,
}

impl ExplainRequest {
    /// Valida la consulta y la convierte a tipos de shakmaty.
    pub fn parse(&self) -> Result<(Chess, Move), CoachError> {
        let position: Chess = self
            .fen
            .parse::<Fen>()
            .map_err(|e| CoachError::InvalidPosition(e.to_string()))?
            .into_position(CastlingMode::Standard)
            .map_err(|e| CoachError::InvalidPosition(e.to_string()))?;
        let mv = self
            .uci
            .parse::<UciMove>()
            .map_err(|e| CoachError::IllegalMove(e.to_string()))?
            .to_move(&position)
            .map_err(|e| CoachError::IllegalMove(e.to_string()))?;
        debug_assert!(position.is_legal(mv));
        Ok((position, mv))
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum Level {
    /// Hasta 1200: una idea, sin tecnicismos.
    Beginner,
    /// De 1200 a 1800: dos ideas con términos habituales.
    Intermediate,
    /// Más de 1800: varias ideas y matices.
    Advanced,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum Language {
    Es,
    En,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Explanation {
    pub request: ExplainRequest,
    pub verdict: Verdict,
    /// La 0 es la jugada consultada. La 1 es la mejor, si es otra. Después, las
    /// alternativas. Todas parten de la posición consultada.
    pub lines: Vec<EngineLine>,
    /// Ordenados de mayor a menor peso.
    pub facts: Vec<Fact>,
    pub sentences: Vec<Sentence>,
    pub writer: Writer,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Verdict {
    pub grade: Grade,
    /// Probabilidad de ganar (0 a 100) de quien mueve, con la mejor jugada.
    pub win_chance_best: f32,
    /// Lo mismo, tras la jugada consultada.
    pub win_chance_played: f32,
}

impl Verdict {
    pub fn new(best: Score, played: Score, played_is_best: bool) -> Self {
        let win_chance_best = best.win_chance();
        let win_chance_played = played.win_chance();
        let grade = if played_is_best {
            Grade::Best
        } else {
            Grade::from_drop(win_chance_best - win_chance_played)
        };
        Self {
            grade,
            win_chance_best,
            win_chance_played,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum Grade {
    Best,
    Good,
    Inaccuracy,
    Mistake,
    Blunder,
}

impl Grade {
    /// `drop` es la caída de probabilidad de ganar, en puntos porcentuales.
    pub fn from_drop(drop: f32) -> Self {
        match drop {
            d if d >= 15.0 => Self::Blunder,
            d if d >= 10.0 => Self::Mistake,
            d if d >= 5.0 => Self::Inaccuracy,
            _ => Self::Good,
        }
    }
}

/// Evaluación desde el punto de vista de quien hace la jugada consultada, en
/// todas las líneas y con independencia de a quién le toque al final.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(tag = "type", content = "value", rename_all = "camelCase")]
// En Croissant ya exporta otro `Score` a los mismos bindings.
#[specta(rename = "CoachScore")]
pub enum Score {
    /// Centésimas de peón.
    Cp(i32),
    /// Jugadas hasta el mate: positivo si lo da quien mueve, negativo si lo
    /// recibe. Un mate ya dado en el tablero es 1, nunca 0.
    Mate(i32),
}

impl Score {
    /// Misma curva que `getWinChance` de En Croissant, para que el veredicto
    /// coincida con lo que muestra el resto de la app.
    pub fn win_chance(self) -> f32 {
        let cp = match self {
            Self::Cp(cp) => cp.clamp(-1000, 1000),
            Self::Mate(moves) => 1000 * moves.signum(),
        };
        (100.0 / (1.0 + (-0.00368208 * f64::from(cp)).exp())) as f32
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct EngineLine {
    /// Jugadas en UCI desde la posición consultada, incluida la primera.
    pub moves: Vec<String>,
    pub score: Score,
    pub depth: u32,
}

/// Algo comprobado sobre el tablero. La IA solo puede redactar esto.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Fact {
    /// `f1`, `f2`... según el orden final. Identifica al hecho dentro de su
    /// explicación; para comparar entre ejecuciones se usan `kind` y `evidence`.
    pub id: String,
    pub kind: FactKind,
    /// Bando al que beneficia.
    pub favors: Side,
    /// Importancia de 0 a 1, para elegir qué se cuenta.
    pub weight: f32,
    pub evidence: Evidence,
}

/// Dónde comprobar un hecho: en la posición que resulta de jugar las primeras
/// `ply` jugadas de `lines[line]`. Con `ply` 0 es la posición consultada.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Evidence {
    pub line: u8,
    pub ply: u8,
}

/// Lista cerrada de hechos. Las casillas son las de la posición de `evidence`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum FactKind {
    // Táctica
    /// Pieza que se puede capturar ganando material.
    HangingPiece {
        piece: PieceAt,
        attackers: Vec<PieceAt>,
    },
    Fork {
        attacker: PieceAt,
        targets: Vec<PieceAt>,
    },
    Pin {
        attacker: PieceAt,
        pinned: PieceAt,
        behind: PieceAt,
    },
    /// `attacker` ataca a `target`, que al apartarse deja expuesta a `behind`.
    /// Al revés que en `Pin`, la pieza valiosa va delante.
    Skewer {
        attacker: PieceAt,
        target: PieceAt,
        behind: PieceAt,
    },
    /// `moved` se ha apartado y `attacker` ataca ahora a `target`.
    DiscoveredAttack {
        moved: PieceAt,
        attacker: PieceAt,
        target: PieceAt,
    },
    /// Mate forzado. `moves` cuenta jugadas de `winner` desde `evidence`; 0 si
    /// ya es mate.
    ForcedMate {
        winner: Side,
        moves: u8,
    },

    // Material
    /// Capturas acumuladas desde la posición consultada hasta `evidence`.
    #[serde(rename_all = "camelCase")]
    MaterialChange {
        captured_by_white: Vec<Role>,
        captured_by_black: Vec<Role>,
    },
    /// Coronación en la última jugada de `evidence`. `piece` es la pieza nueva.
    /// `MaterialChange` no la incluye, porque solo cuenta capturas.
    Promotion {
        piece: PieceAt,
    },

    // Finales
    /// Resultado exacto según las tablas. `winner` es nulo si son tablas.
    TablebaseResult {
        winner: Option<Side>,
    },

    // Peones
    IsolatedPawn {
        pawn: PieceAt,
    },
    DoubledPawns {
        pawns: Vec<PieceAt>,
    },
    BackwardPawn {
        pawn: PieceAt,
    },
    PassedPawn {
        pawn: PieceAt,
    },
    /// Avance disponible que ataca la cadena de peones rival.
    PawnBreak {
        pawn: PieceAt,
        to: Square,
        targets: Vec<PieceAt>,
    },

    // Rey
    /// Enroque en la última jugada de `evidence`. `king` ya está en su casilla final.
    Castling {
        king: PieceAt,
    },
    /// Columna sin peones propios junto al rey o en la suya. `file` va de `a` a `h`.
    OpenFileNearKing {
        king: PieceAt,
        file: String,
    },
    /// Casillas del escudo donde falta un peón.
    MissingKingShield {
        king: PieceAt,
        squares: Vec<Square>,
    },
    KingUnderAttack {
        king: PieceAt,
        attackers: Vec<PieceAt>,
    },

    // Piezas
    /// Piezas menores que siguen en su casilla inicial.
    Undeveloped {
        pieces: Vec<PieceAt>,
    },
    /// Casillas a las que puede ir la pieza sin perder material.
    Mobility {
        piece: PieceAt,
        squares: u8,
    },
    Outpost {
        piece: PieceAt,
    },
    /// Alfil encerrado por peones propios de su color de casilla.
    BadBishop {
        bishop: PieceAt,
        pawns: Vec<PieceAt>,
    },
    /// Torre o dama en una columna sin peones.
    PieceOnOpenFile {
        piece: PieceAt,
    },
    /// `defender` defiende a `target`, de su bando y atacada.
    Defense {
        defender: PieceAt,
        target: PieceAt,
    },
    /// `attacker` ataca a `targets`, aunque capturarlas no gane material.
    Pressure {
        attacker: PieceAt,
        targets: Vec<PieceAt>,
    },
    /// `attacker` ataca a `target`, la pieza que sostiene a `defends`: sin ella
    /// se perdería.
    AttackedDefender {
        attacker: PieceAt,
        target: PieceAt,
        defends: PieceAt,
    },
    /// El bando de `king` podría enrocar con `rook` si le tocara mover.
    CastlingReady {
        king: PieceAt,
        rook: PieceAt,
    },
    /// Rey que se acerca al centro en un final.
    ActiveKing {
        king: PieceAt,
    },

    // Espacio y equilibrio de piezas
    /// Casilla del campo rival delante de un peón suyo y que ningún otro peón
    /// rival puede ya defender. `controllers` la atacan.
    WeakSquare {
        square: Square,
        controllers: Vec<PieceAt>,
    },
    /// Peón en campo rival que no se puede capturar con ganancia. `squares` son
    /// las casillas que ataca.
    SpaceGain {
        pawn: PieceAt,
        squares: Vec<Square>,
    },
    /// `given`, un alfil malo, se ha cambiado por `taken`. Las casillas son las
    /// de la posición consultada; el cambio ya está hecho en `evidence`.
    BadBishopTraded {
        given: PieceAt,
        taken: PieceAt,
    },
    /// `blocker` está justo delante de `pawn`, un peón rival aislado, retrasado o
    /// pasado, y ningún peón puede echarlo.
    Blockade {
        blocker: PieceAt,
        pawn: PieceAt,
    },
    /// La jugada inicia un recorrido de `piece`, en su casilla de la posición
    /// consultada, que en `evidence` llega a `to` y ataca a `targets`.
    Maneuver {
        piece: PieceAt,
        to: Square,
        targets: Vec<PieceAt>,
    },
    /// `piece` podía ir a `square` sin perder nada y ya no puede.
    Restriction {
        piece: PieceAt,
        square: Square,
    },
    /// Avance en un flanco con menos peones, `own`, que los del rival, `rivals`.
    MinorityAttack {
        own: Vec<PieceAt>,
        rivals: Vec<PieceAt>,
    },
    /// `side` conserva los dos alfiles y el otro bando no.
    BishopPair {
        side: Side,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PieceAt {
    pub side: Side,
    pub role: Role,
    pub square: Square,
}

impl PieceAt {
    pub fn new(piece: shakmaty::Piece, square: shakmaty::Square) -> Self {
        Self {
            side: piece.color.into(),
            role: piece.role.into(),
            square: square.into(),
        }
    }
}

/// Casilla en notación algebraica, como `e4`.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize, Type)]
#[serde(try_from = "String", into = "String")]
#[specta(transparent)]
pub struct Square(String);

impl Square {
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl From<shakmaty::Square> for Square {
    fn from(square: shakmaty::Square) -> Self {
        Self(square.to_string())
    }
}

impl From<&Square> for shakmaty::Square {
    fn from(square: &Square) -> Self {
        // Solo se construye desde una casilla válida.
        square.0.parse().expect("valid square")
    }
}

impl TryFrom<String> for Square {
    type Error = shakmaty::ParseSquareError;

    fn try_from(value: String) -> Result<Self, Self::Error> {
        value.parse::<shakmaty::Square>().map(Self::from)
    }
}

impl From<Square> for String {
    fn from(square: Square) -> Self {
        square.0
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum Side {
    White,
    Black,
}

impl From<shakmaty::Color> for Side {
    fn from(color: shakmaty::Color) -> Self {
        color.fold_wb(Self::White, Self::Black)
    }
}

impl From<Side> for shakmaty::Color {
    fn from(side: Side) -> Self {
        match side {
            Side::White => Self::White,
            Side::Black => Self::Black,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum Role {
    Pawn,
    Knight,
    Bishop,
    Rook,
    Queen,
    King,
}

impl From<shakmaty::Role> for Role {
    fn from(role: shakmaty::Role) -> Self {
        match role {
            shakmaty::Role::Pawn => Self::Pawn,
            shakmaty::Role::Knight => Self::Knight,
            shakmaty::Role::Bishop => Self::Bishop,
            shakmaty::Role::Rook => Self::Rook,
            shakmaty::Role::Queen => Self::Queen,
            shakmaty::Role::King => Self::King,
        }
    }
}

impl From<Role> for shakmaty::Role {
    fn from(role: Role) -> Self {
        match role {
            Role::Pawn => Self::Pawn,
            Role::Knight => Self::Knight,
            Role::Bishop => Self::Bishop,
            Role::Rook => Self::Rook,
            Role::Queen => Self::Queen,
            Role::King => Self::King,
        }
    }
}

/// Frase del texto final. Cita al menos un hecho.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Sentence {
    pub text: String,
    pub fact_ids: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Writer {
    /// Texto por plantilla, sin IA.
    Template,
    /// Texto de la IA local, ya verificado.
    Model { name: String },
}

/// Explicación guardada en `coach.db`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct StoredExplanation {
    pub id: u32,
    pub explanation: Explanation,
    /// Falso si las reglas no encontraron nada que contar. Verdadero no
    /// garantiza que el texto dé el motivo principal.
    pub reason_found: bool,
    /// Daniel ha marcado el texto como dudoso.
    pub doubtful: bool,
}

/// Partida terminada que se quiere analizar.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GameToReview {
    /// Identifica la partida aunque se vuelva a descargar. Los id de las bases
    /// de En Croissant no sirven: empiezan de nuevo en cada base.
    pub key: String,
    /// Nulo si empieza en la posición inicial.
    pub initial_fen: Option<String>,
    /// Jugadas en UCI.
    pub moves: Vec<String>,
    /// Segundos que quedaban tras cada jugada. Vacío si la partida no los trae.
    pub clocks: Vec<Option<f32>>,
    /// Bando del usuario. Solo se buscan sus fallos.
    pub player: Side,
    /// Primera media jugada del medio juego y del final, si los hubo.
    pub middlegame_ply: Option<u16>,
    pub endgame_ply: Option<u16>,
    pub opening: Option<String>,
    /// Jugada contra el bot con ayuda de Explicar.
    pub assisted: bool,
}

/// Análisis completo de una partida. `ply` empieza en 0 en todos los campos.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GameReview {
    pub key: String,
    pub player: Side,
    pub opening: Option<String>,
    pub assisted: bool,
    /// Nombre y versión del motor.
    pub engine: String,
    /// Todas las jugadas, de los dos bandos.
    pub moves: Vec<ReviewedMove>,
    /// Fallos del usuario, en el orden de la partida.
    pub mistakes: Vec<Mistake>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ReviewedMove {
    pub ply: u16,
    /// En UCI, como `best`.
    #[serde(rename = "move")]
    pub uci: String,
    pub best: String,
    pub verdict: Verdict,
    /// Evaluación tras la jugada, desde el punto de vista de quien la hace.
    pub score: Score,
    pub highlight: Option<Highlight>,
}

/// Una jugada buena que además era difícil.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum Highlight {
    /// La única buena, sin ser evidente.
    Great,
    /// Entrega material a propósito y es de las mejores.
    Brilliant,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Mistake {
    pub ply: u16,
    /// Posición antes de la jugada.
    pub fen: String,
    #[serde(rename = "move")]
    pub uci: String,
    pub verdict: Verdict,
    pub phase: GamePhase,
    /// Segundos que quedaban tras la jugada.
    pub clock: Option<f32>,
    /// El rival acababa de fallar y no se aprovechó.
    pub missed_opportunity: bool,
    /// Uno de los momentos, cinco como mucho, que merece la pena estudiar.
    pub moment: bool,
    /// Como en `Explanation`. `facts` va vacío si la jugada no ha pasado por
    /// el análisis profundo.
    pub lines: Vec<EngineLine>,
    pub facts: Vec<Fact>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum GamePhase {
    Opening,
    Middlegame,
    Endgame,
}

/// Lo que hace falta para la lista de partidas.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ReviewSummary {
    pub key: String,
    /// Fecha y hora UTC en ISO 8601.
    pub reviewed_at: String,
    pub opening: Option<String>,
    pub mistakes: u16,
    pub moments: u16,
    pub assisted: bool,
    /// Hecha por una versión anterior del análisis: conviene repetirla.
    pub outdated: bool,
}

/// Cuánto cuenta cada partida al elegir ejercicios, según su tiempo. Lo decide la
/// interfaz, que es la que lo conoce.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GameWeights {
    /// Por clave de partida. Una de 10 minutos vale 1.
    pub games: HashMap<String, f64>,
    /// Para las que no están en `games`.
    pub other: f64,
    /// Con qué nombres juega el perfil en uso, en minúsculas. Solo cuentan sus
    /// partidas y las de `games`.
    pub players: Vec<String>,
}

/// Un fallo propio convertido en ejercicio: hay que encontrar algo mejor.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Exercise {
    /// Lo identifica en la cola: la posición, sin los contadores de jugadas.
    pub key: String,
    /// La partida más reciente con este fallo.
    pub game_key: String,
    pub ply: u16,
    /// Posición antes del fallo.
    pub fen: String,
    /// El fallo, en UCI.
    #[serde(rename = "move")]
    pub uci: String,
    pub verdict: Verdict,
    pub phase: GamePhase,
    /// Como en `Explanation`: la 0 es el fallo y la 1, la solución.
    pub lines: Vec<EngineLine>,
    /// Veces que se ha fallado en esta posición.
    pub times: u16,
    /// Estado del repaso espaciado, que calcula la interfaz. Nulo si es nuevo.
    pub card: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct StudyQueue {
    /// Los fallos que tocan hoy, en orden.
    pub exercises: Vec<Exercise>,
    /// Las respuestas del repertorio que tocan hoy, en orden.
    pub openings: Vec<OpeningExercise>,
    /// Ejercicios nuevos que no entran hoy.
    pub waiting: u16,
    /// Día del próximo repaso después de hoy.
    pub next_due: Option<String>,
}

/// La respuesta que el usuario ha elegido para una posición de apertura.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RepertoireMove {
    /// La posición, sin los contadores de jugadas.
    pub position: String,
    /// En notación inglesa, como `line`.
    pub san: String,
    /// Las jugadas que llevan a la posición desde la inicial.
    pub line: Vec<String>,
}

/// Una respuesta del repertorio para repasar: hay que recordarla.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct OpeningExercise {
    /// La posición y la jugada: si se elige otra, empieza de cero.
    pub key: String,
    pub san: String,
    pub line: Vec<String>,
    /// Como en `Exercise`.
    pub card: Option<String>,
}

/// De dónde sale un ejercicio.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum StudyKind {
    Mistake,
    Opening,
}

/// Resultado de un ejercicio. Los días son locales, en formato `AAAA-MM-DD`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct StudyAnswer {
    pub kind: StudyKind,
    pub key: String,
    pub today: String,
    /// Resuelto a la primera y sin ver la solución.
    pub correct: bool,
    pub card: String,
    /// Día en que vuelve.
    pub due: String,
}

/// Una respuesta a un ejercicio.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Attempt {
    /// Vale cualquier jugada casi tan buena como la mejor.
    pub accepted: bool,
    pub verdict: Verdict,
}

/// Qué se ha jugado en una posición, según el explorador de Lichess.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct OpeningMove {
    pub san: String,
    /// Partidas que ganaron las blancas.
    pub white: u32,
    pub draws: u32,
    pub black: u32,
}

/// Una consulta al explorador ya descargada.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct StoredOpening {
    pub moves: Vec<OpeningMove>,
    /// Fecha de la descarga, en ISO 8601 y UTC.
    pub fetched_at: String,
}

/// Lo que el usuario anota de un libro de la Biblioteca. El catálogo no está en
/// la base: viene con la interfaz.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Reading {
    /// Identificador del libro en el catálogo.
    pub book: String,
    pub status: Option<ReadingStatus>,
    pub notes: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum ReadingStatus {
    Pending,
    Reading,
    Read,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn request(fen: &str, uci: &str) -> ExplainRequest {
        ExplainRequest {
            fen: fen.into(),
            uci: uci.into(),
            level: Level::Beginner,
            language: Language::Es,
        }
    }

    const START: &str = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

    #[test]
    fn parses_only_legal_requests() {
        assert!(request(START, "e2e4").parse().is_ok());
        assert!(matches!(
            request(START, "e2e5").parse(),
            Err(CoachError::IllegalMove(_))
        ));
        assert!(matches!(
            request("8/8/8/8/8/8/8/8 w - - 0 1", "e2e4").parse(),
            Err(CoachError::InvalidPosition(_))
        ));
    }

    #[test]
    fn grades_by_win_chance_drop() {
        assert_eq!(Grade::from_drop(4.9), Grade::Good);
        assert_eq!(Grade::from_drop(5.0), Grade::Inaccuracy);
        assert_eq!(Grade::from_drop(10.0), Grade::Mistake);
        assert_eq!(Grade::from_drop(15.0), Grade::Blunder);
        // Un peón con ventaja decisiva importa menos que con igualdad.
        let grade = |best, played| Verdict::new(Score::Cp(best), Score::Cp(played), false).grade;
        assert_eq!(grade(1000, 900), Grade::Good);
        assert_eq!(grade(0, -100), Grade::Inaccuracy);
    }

    #[test]
    fn win_chance_matches_the_app() {
        assert_eq!(Score::Cp(0).win_chance(), 50.0);
        assert!((Score::Cp(100).win_chance() - 59.10).abs() < 0.01);
        assert_eq!(Score::Mate(3).win_chance(), Score::Cp(1000).win_chance());
        assert_eq!(Score::Mate(-1).win_chance(), Score::Cp(-1000).win_chance());
    }

    #[test]
    fn fact_json_format() {
        let e4 = PieceAt::new(shakmaty::Color::Black.pawn(), shakmaty::Square::E4);
        let fact = Fact {
            id: "f1".into(),
            kind: FactKind::HangingPiece {
                piece: e4,
                attackers: vec![],
            },
            favors: Side::White,
            weight: 0.5,
            evidence: Evidence { line: 0, ply: 2 },
        };
        let json = serde_json::json!({
            "id": "f1",
            "kind": {
                "type": "hangingPiece",
                "piece": { "side": "black", "role": "pawn", "square": "e4" },
                "attackers": []
            },
            "favors": "white",
            "weight": 0.5,
            "evidence": { "line": 0, "ply": 2 }
        });
        assert_eq!(serde_json::to_value(&fact).unwrap(), json);
        assert_eq!(serde_json::from_value::<Fact>(json).unwrap(), fact);
        assert!(serde_json::from_str::<Square>("\"z9\"").is_err());
    }

    #[test]
    fn typescript_contract_is_up_to_date() {
        let mut types = specta::TypeCollection::default();
        types.register::<EngineSettings>();
        types.register::<StoredExplanation>();
        types.register::<GameToReview>();
        types.register::<GameReview>();
        types.register::<ReviewSummary>();
        types.register::<GameWeights>();
        types.register::<StudyQueue>();
        types.register::<StudyAnswer>();
        types.register::<Attempt>();
        types.register::<Reading>();
        types.register::<StoredOpening>();
        types.register::<RepertoireMove>();
        let generated = specta_typescript::Typescript::default()
            .header("// Generado desde src-tauri/src/coach/contract.rs. No editar.\n")
            .export(&types)
            .unwrap();
        let path = concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../../src/features/coach/contract.ts"
        );
        if std::env::var_os("UPDATE_CONTRACT").is_some() {
            std::fs::write(path, &generated).unwrap();
        }
        let current = std::fs::read_to_string(path).unwrap().replace("\r\n", "\n");
        assert_eq!(
            current, generated,
            "run UPDATE_CONTRACT=1 cargo test -p coach"
        );
    }
}
