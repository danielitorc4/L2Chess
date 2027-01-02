//! Consulta a Stockfish por UCI.
//!
//! No reutiliza `src/engine` de En Croissant porque está ligado a Tauri y a
//! los eventos de su interfaz. Aquí basta con preguntar y esperar.

use std::{path::PathBuf, process::Stdio, time::Duration};

use shakmaty::{fen::Fen, uci::UciMove, CastlingMode, Chess, EnPassantMode, Move};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader, Lines},
    process::{Child, ChildStdin, ChildStdout},
    time::timeout,
};

use crate::{process::background, CoachError, EngineLine, EngineSettings, Score};

/// Margen sobre el tiempo pedido antes de dar el motor por colgado.
const GRACE: Duration = Duration::from_secs(10);
/// Tope de una búsqueda limitada por profundidad.
const MAX_DEPTH_SEARCH: Duration = Duration::from_secs(120);

/// Los tiempos de búsqueda están pensados para estos hilos. Con otros se alargan
/// o se acortan en proporción: así el trabajo es parecido, y lo guardado con unos
/// ajustes se puede comparar con lo que se analice con otros. La interfaz usa el
/// mismo número (`BASE_THREADS`) para estimar lo que falta.
const BASE_THREADS: u32 = 4;

/// Variantes que se piden en la posición consultada.
const MULTI_PV: usize = 3;

#[derive(Debug, Clone)]
pub struct EngineConfig {
    pub path: PathBuf,
    pub threads: u32,
    pub hash_mb: u32,
    pub limit: SearchLimit,
}

impl EngineConfig {
    pub fn new(path: PathBuf) -> Self {
        Self {
            path,
            threads: BASE_THREADS,
            hash_mb: 256,
            limit: SearchLimit::Time(Duration::from_millis(1200)),
        }
    }
}

impl From<EngineSettings> for EngineConfig {
    fn from(settings: EngineSettings) -> Self {
        Self {
            threads: settings.threads.max(1),
            hash_mb: settings.memory_mb.max(1),
            ..Self::new(settings.path)
        }
    }
}

/// La app limita por tiempo, contado con [`BASE_THREADS`]. Las pruebas, por profundidad y con un hilo, para
/// que el resultado se repita.
#[derive(Debug, Clone, Copy)]
pub enum SearchLimit {
    Time(Duration),
    Depth(u32),
}

/// Líneas en el orden del contrato: consultada, mejor (si es otra) y resto.
#[derive(Debug, Clone, PartialEq)]
pub struct Analysis {
    pub lines: Vec<EngineLine>,
    pub played_is_best: bool,
}

impl Analysis {
    /// El mismo análisis visto desde otra de sus jugadas. Así, cada jugada de
    /// una posición se juzga con las mismas líneas. Nulo si no está en ellas.
    pub fn of_move(self, uci: &str) -> Option<Self> {
        let Self {
            mut lines,
            played_is_best,
        } = self;
        let index = lines.iter().position(|line| line.moves[0] == uci)?;
        if index == 0 {
            return Some(Self {
                lines,
                played_is_best,
            });
        }
        // La 1 es la mejor si la 0 no lo era.
        let asked_is_best = index == 1 && !played_is_best;
        let asked = lines.remove(index);
        let chance = |line: &EngineLine| line.score.win_chance();
        lines.sort_by(|a, b| chance(b).total_cmp(&chance(a)));
        lines.insert(0, asked);
        Some(Self {
            lines,
            played_is_best: asked_is_best,
        })
    }
}

/// Arranca el motor, analiza la jugada y lo cierra.
pub async fn analyze(
    config: &EngineConfig,
    position: &Chess,
    played: Move,
) -> Result<Analysis, CoachError> {
    let mut engine = Engine::start(config).await?;
    let fen = Fen::from_position(position, EnPassantMode::Legal).to_string();
    engine.analyze(&fen, played, config.limit).await
}

pub struct Engine {
    /// Nombre y versión, tal como se presenta.
    pub name: String,
    threads: u32,
    stdin: ChildStdin,
    stdout: Lines<BufReader<ChildStdout>>,
    /// Se conserva porque al soltarlo se cierra el proceso.
    _child: Child,
}

impl Engine {
    pub async fn start(config: &EngineConfig) -> Result<Self, CoachError> {
        let mut child = background(&config.path)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .map_err(|e| CoachError::Engine(format!("{}: {e}", config.path.display())))?;
        let (Some(stdin), Some(stdout)) = (child.stdin.take(), child.stdout.take()) else {
            return Err(CoachError::Engine("no stdio".into()));
        };
        let mut engine = Self {
            name: String::new(),
            threads: config.threads,
            stdin,
            stdout: BufReader::new(stdout).lines(),
            _child: child,
        };
        engine.send("uci").await?;
        let mut name = String::new();
        engine
            .read_until("uciok", GRACE, |line| {
                if let Some(value) = line.strip_prefix("id name ") {
                    name = value.trim().to_owned();
                }
            })
            .await?;
        engine.name = name;
        engine
            .send(&format!("setoption name Threads value {}", config.threads))
            .await?;
        engine
            .send(&format!("setoption name Hash value {}", config.hash_mb))
            .await?;
        engine.send("isready").await?;
        engine.read_until("readyok", GRACE, |_| ()).await?;
        Ok(engine)
    }

    /// Compara `played` con las mejores jugadas de la posición. `limit` se
    /// aplica dos veces si la jugada no está entre ellas.
    pub async fn analyze(
        &mut self,
        fen: &str,
        played: Move,
        limit: SearchLimit,
    ) -> Result<Analysis, CoachError> {
        let played = played.to_uci(CastlingMode::Standard);
        let mut lines = self.search(fen, MULTI_PV, None, limit).await?;

        let is_played = |line: &EngineLine| line.moves[0].parse::<UciMove>().ok() == Some(played);
        let index = match lines.iter().position(is_played) {
            Some(index) => index,
            None => {
                let only = played.to_string();
                lines.extend(self.search(fen, 1, Some(&only), limit).await?);
                lines.len() - 1
            }
        };
        let line = lines.remove(index);
        lines.insert(0, line);
        Ok(Analysis {
            lines,
            played_is_best: index == 0,
        })
    }

    /// Analiza `fen`, o solo las jugadas `only`, separadas por espacios. Las variantes salen de mejor a
    /// peor y siempre hay al menos una. `fen` puede terminar en ` moves ...`,
    /// para que el motor conozca las repeticiones de la partida.
    pub async fn search(
        &mut self,
        fen: &str,
        multi_pv: usize,
        only: Option<&str>,
        limit: SearchLimit,
    ) -> Result<Vec<EngineLine>, CoachError> {
        let (mut go, wait) = match limit {
            SearchLimit::Time(t) => {
                let t = movetime(t, self.threads);
                (format!("go movetime {}", t.as_millis()), t + GRACE)
            }
            SearchLimit::Depth(d) => (format!("go depth {d}"), MAX_DEPTH_SEARCH),
        };
        if let Some(uci) = only {
            // `searchmoves` consume el resto de la orden: va siempre al final.
            go.push_str(&format!(" searchmoves {uci}"));
        }
        self.send(&format!("setoption name MultiPV value {multi_pv}"))
            .await?;
        self.send(&format!("position fen {fen}")).await?;
        self.send(&go).await?;

        let mut rounds = Rounds::default();
        self.read_until("bestmove", wait, |line| rounds.read(line))
            .await?;
        let lines = rounds.complete;
        if lines.is_empty() {
            return Err(CoachError::Engine("no variations".into()));
        }
        Ok(lines)
    }

    async fn send(&mut self, command: &str) -> Result<(), CoachError> {
        self.stdin
            .write_all(format!("{command}\n").as_bytes())
            .await
            .map_err(|e| CoachError::Engine(e.to_string()))
    }

    async fn read_until(
        &mut self,
        end: &str,
        wait: Duration,
        mut each: impl FnMut(&str),
    ) -> Result<(), CoachError> {
        let read = async {
            loop {
                match self.stdout.next_line().await {
                    Ok(Some(line)) if line.starts_with(end) => return Ok(()),
                    Ok(Some(line)) => each(&line),
                    Ok(None) => return Err(CoachError::Engine("closed unexpectedly".into())),
                    Err(e) => return Err(CoachError::Engine(e.to_string())),
                }
            }
        };
        timeout(wait, read)
            .await
            .unwrap_or_else(|_| Err(CoachError::Engine("timed out".into())))
    }
}

fn movetime(limit: Duration, threads: u32) -> Duration {
    limit * BASE_THREADS / threads
}

/// El motor manda las variantes por tandas, de la mejor a la peor. Mezclar dos
/// tandas puede repetir una jugada o cambiar cuál es la mejor, así que solo vale
/// la última que llegó entera.
#[derive(Default)]
struct Rounds {
    current: Vec<EngineLine>,
    complete: Vec<EngineLine>,
}

impl Rounds {
    fn read(&mut self, info: &str) {
        let Some((index, line)) = parse_info(info) else {
            // Una cota deja la tanda a medias; los demás mensajes no cuentan.
            if info.contains("bound ") {
                self.current.clear();
            }
            return;
        };
        if index == 0 {
            self.current.clear();
        }
        if index == self.current.len() {
            self.current.push(line);
            if self.current.len() >= self.complete.len() {
                self.complete.clone_from(&self.current);
            }
        }
    }
}

/// Lee una línea `info` con variante. Descarta las cotas provisionales
/// (`lowerbound`, `upperbound`), que no son una evaluación.
fn parse_info(line: &str) -> Option<(usize, EngineLine)> {
    let mut tokens = line.strip_prefix("info ")?.split_ascii_whitespace();
    let (mut depth, mut index, mut score) = (0, 0, None);
    while let Some(token) = tokens.next() {
        match token {
            "string" | "lowerbound" | "upperbound" => return None,
            "depth" => depth = tokens.next()?.parse().ok()?,
            "multipv" => index = tokens.next()?.parse::<usize>().ok()?.checked_sub(1)?,
            "score" => {
                let kind = tokens.next()?;
                let value = tokens.next()?.parse().ok()?;
                score = match kind {
                    "cp" => Some(Score::Cp(value)),
                    "mate" => Some(Score::Mate(value)),
                    _ => return None,
                };
            }
            "pv" => {
                let moves: Vec<String> = tokens.map(str::to_owned).collect();
                if moves.is_empty() {
                    return None;
                }
                let score = score?;
                return Some((
                    index,
                    EngineLine {
                        moves,
                        score,
                        depth,
                    },
                ));
            }
            _ => {}
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_the_last_complete_round() {
        let mut rounds = Rounds::default();
        for info in [
            "info depth 9 multipv 1 score cp 30 pv e2e4",
            "info depth 9 multipv 2 score cp 20 pv d2d4",
            "info depth 10 multipv 1 score cp 25 pv d2d4",
            "info depth 10 currmove g1f3 currmovenumber 3",
            "info depth 10 multipv 2 score cp 24 upperbound nodes 9 pv d2d4",
            "info depth 10 multipv 2 score cp 24 lowerbound nodes 9 pv e2e4",
        ] {
            rounds.read(info);
        }
        let moves: Vec<&str> = rounds
            .complete
            .iter()
            .map(|l| l.moves[0].as_str())
            .collect();
        assert_eq!(moves, ["e2e4", "d2d4"]);
        rounds.read("info depth 11 multipv 1 score cp 26 pv d2d4");
        rounds.read("info depth 11 multipv 2 score cp 22 pv e2e4");
        assert_eq!(rounds.complete[0].moves, ["d2d4"]);
    }

    #[test]
    fn fewer_threads_get_more_time() {
        let limit = Duration::from_millis(1200);
        let times = [1, 4, 16].map(|threads| movetime(limit, threads).as_millis());
        assert_eq!(times, [4800, 1200, 300]);
    }

    #[test]
    fn reads_a_variation() {
        let info = "info depth 20 seldepth 28 multipv 2 score cp -35 nodes 9 time 5 pv e2e4 e7e5";
        let (index, line) = parse_info(info).unwrap();
        assert_eq!(index, 1);
        assert_eq!(line.score, Score::Cp(-35));
        assert_eq!(line.moves, ["e2e4", "e7e5"]);
        let (_, line) = parse_info("info depth 5 score mate -2 pv h7h8").unwrap();
        assert_eq!(line.score, Score::Mate(-2));
    }

    #[test]
    fn skips_bounds_and_other_messages() {
        for info in [
            "info depth 9 score cp 12 lowerbound pv e2e4",
            "info string NNUE evaluation using nn.nnue",
            "info depth 9 currmove e2e4 currmovenumber 1",
            "bestmove e2e4",
        ] {
            assert!(parse_info(info).is_none(), "{info}");
        }
    }
}
