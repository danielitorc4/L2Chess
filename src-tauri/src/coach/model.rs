//! IA local: arranca llama.cpp cuando hace falta, le pide las frases en un
//! formato fijo y lo descarga tras un rato sin uso.

use std::{
    path::{Path, PathBuf},
    process::Stdio,
    sync::Arc,
    time::{Duration, Instant},
};

use serde::Deserialize;
use serde_json::json;
use tokio::{
    process::{Child, Command},
    sync::Mutex,
    time::sleep,
};

use crate::{process::background, Sentence};

/// Tiempo sin uso tras el que se libera la memoria.
const IDLE: Duration = Duration::from_secs(60);
const LOAD_TIMEOUT: Duration = Duration::from_secs(60);
/// Contexto para las instrucciones, los hechos y la respuesta, con holgura.
const CONTEXT: u32 = 4096;
/// Unas 200 palabras de texto más el JSON que lo envuelve.
const MAX_TOKENS: u32 = 500;
/// Memoria de GPU que hace falta además del archivo del modelo, en MiB.
const GPU_OVERHEAD_MIB: u64 = 700;

#[derive(Debug, Clone)]
pub struct ModelConfig {
    /// Nombre para mostrar, por ejemplo `Qwen3.5-4B`.
    pub name: String,
    /// Ejecutable `llama-server`.
    pub server: PathBuf,
    /// Archivo GGUF.
    pub weights: PathBuf,
    pub threads: u32,
}

#[derive(Debug, thiserror::Error)]
pub enum ModelError {
    #[error("could not start llama-server: {0}")]
    Start(std::io::Error),
    #[error("the model did not finish loading")]
    Load,
    #[error("request failed: {0}")]
    Request(#[from] reqwest::Error),
    #[error("unexpected answer: {0}")]
    Answer(String),
}

/// La IA y lo que sobrevive entre consultas.
#[derive(Clone)]
pub struct Model {
    config: Arc<ModelConfig>,
    http: reqwest::Client,
    server: Arc<Mutex<Option<Server>>>,
}

struct Server {
    /// Se conserva porque al soltarlo se cierra el proceso.
    child: Child,
    url: String,
    on_gpu: bool,
    last_used: Instant,
}

/// Estado del servidor tras asegurar que está cargado.
#[derive(Debug, Clone, Copy)]
pub struct Loaded {
    pub took: Duration,
    pub pid: Option<u32>,
    pub on_gpu: bool,
}

impl Model {
    pub fn new(config: ModelConfig) -> Self {
        // Sin proxy: el servidor es siempre local.
        let http = reqwest::Client::builder()
            .no_proxy()
            .build()
            .expect("HTTP client without TLS always builds");
        Self {
            config: Arc::new(config),
            http,
            server: Arc::default(),
        }
    }

    pub fn name(&self) -> &str {
        &self.config.name
    }

    /// Carga el modelo si no lo estaba. Llamarlo mientras el motor piensa
    /// ahorra casi toda la espera.
    pub async fn load(&self) -> Result<Loaded, ModelError> {
        let start = Instant::now();
        let mut slot = self.server.lock().await;
        let alive = slot
            .as_mut()
            .is_some_and(|server| matches!(server.child.try_wait(), Ok(None)));
        if !alive {
            *slot = None;
            *slot = Some(self.start().await?);
        }
        let server = slot.as_mut().ok_or(ModelError::Load)?;
        server.last_used = Instant::now();
        let loaded = Loaded {
            took: start.elapsed(),
            pid: server.child.id(),
            on_gpu: server.on_gpu,
        };
        drop(slot);
        self.unload_when_idle();
        Ok(loaded)
    }

    /// Libera la memoria ya, sin esperar a que pase el tiempo sin uso.
    pub async fn unload(&self) {
        self.server.lock().await.take();
    }

    /// Pide las frases. `fact_ids` son los únicos identificadores que el
    /// formato deja escribir, así que la IA no puede citar un hecho inexistente.
    pub async fn write(
        &self,
        instructions: &str,
        request: &str,
        fact_ids: &[&str],
        max_sentences: usize,
    ) -> Result<Vec<Sentence>, ModelError> {
        // El cerrojo se mantiene: hay un solo hueco y nadie debe descargar el
        // modelo a mitad de una respuesta.
        let mut slot = self.server.lock().await;
        let server = slot.as_mut().ok_or(ModelError::Load)?;
        let body = json!({
            "messages": [
                { "role": "system", "content": instructions },
                { "role": "user", "content": request },
            ],
            "response_format": {
                "type": "json_schema",
                "json_schema": { "name": "explanation", "strict": true, "schema": schema(fact_ids, max_sentences) },
            },
            "chat_template_kwargs": { "enable_thinking": false },
            "temperature": 0.3,
            "top_p": 0.8,
            "top_k": 20,
            "seed": 1,
            "max_tokens": MAX_TOKENS,
        });
        let answer: Completion = self
            .http
            .post(format!("{}/v1/chat/completions", server.url))
            .json(&body)
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;
        server.last_used = Instant::now();
        drop(slot);
        self.unload_when_idle();

        let content = answer
            .choices
            .into_iter()
            .next()
            .map(|choice| choice.message.content)
            .unwrap_or_default();
        serde_json::from_str::<Text>(&content)
            .map(|text| text.sentences)
            .map_err(|e| ModelError::Answer(e.to_string()))
    }

    async fn start(&self) -> Result<Server, ModelError> {
        let on_gpu = fits_on_gpu(&self.config.weights).await;
        let port = free_port().map_err(ModelError::Start)?;
        let child = background(&self.config.server)
            .arg("--model")
            .arg(&self.config.weights)
            .args(["--host", "127.0.0.1", "--port", &port.to_string()])
            .args(["--ctx-size", &CONTEXT.to_string(), "--parallel", "1"])
            .args(["--threads", &self.config.threads.to_string()])
            .args(["--n-gpu-layers", if on_gpu { "999" } else { "0" }])
            // Sin razonamiento previo: solo redacta, y pensar costaría más que
            // todo el tiempo disponible.
            .args(["--reasoning", "off", "--no-ui"])
            .spawn()
            .map_err(ModelError::Start)?;
        let mut server = Server {
            child,
            url: format!("http://127.0.0.1:{port}"),
            on_gpu,
            last_used: Instant::now(),
        };
        let deadline = Instant::now() + LOAD_TIMEOUT;
        while Instant::now() < deadline {
            // Si el proceso ha muerto no tiene sentido seguir esperando.
            if !matches!(server.child.try_wait(), Ok(None)) {
                return Err(ModelError::Load);
            }
            let health = self.http.get(format!("{}/health", server.url)).send().await;
            if health.is_ok_and(|response| response.status().is_success()) {
                return Ok(server);
            }
            sleep(Duration::from_millis(100)).await;
        }
        Err(ModelError::Load)
    }

    fn unload_when_idle(&self) {
        let server = Arc::clone(&self.server);
        tokio::spawn(async move {
            sleep(IDLE).await;
            let mut slot = server.lock().await;
            if slot.as_ref().is_some_and(|s| s.last_used.elapsed() >= IDLE) {
                slot.take();
            }
        });
    }
}

#[derive(Deserialize)]
struct Completion {
    choices: Vec<Choice>,
}

#[derive(Deserialize)]
struct Choice {
    message: Message,
}

#[derive(Deserialize)]
struct Message {
    content: String,
}

#[derive(Deserialize)]
struct Text {
    sentences: Vec<Sentence>,
}

/// Mismos nombres que `Sentence`. Los hechos van antes que el texto para que la
/// IA decida qué cuenta antes de escribirlo.
fn schema(fact_ids: &[&str], max_sentences: usize) -> serde_json::Value {
    json!({
        "type": "object",
        "properties": {
            "sentences": {
                "type": "array",
                "minItems": 1,
                "maxItems": max_sentences,
                "items": {
                    "type": "object",
                    "properties": {
                        "factIds": {
                            "type": "array",
                            "minItems": 1,
                            "maxItems": fact_ids.len(),
                            "items": { "type": "string", "enum": fact_ids },
                        },
                        "text": { "type": "string", "minLength": 10, "maxLength": 300 },
                    },
                    "required": ["factIds", "text"],
                    "additionalProperties": false,
                },
            },
        },
        "required": ["sentences"],
        "additionalProperties": false,
    })
}

fn free_port() -> std::io::Result<u16> {
    Ok(std::net::TcpListener::bind(("127.0.0.1", 0))?
        .local_addr()?
        .port())
}

/// Si el modelo entero cabe en la memoria libre de la GPU. Repartirlo entre GPU
/// y procesador es más lento de lo que parece, así que es todo o nada.
async fn fits_on_gpu(weights: &Path) -> bool {
    let Ok(size) = std::fs::metadata(weights).map(|m| m.len() / (1024 * 1024)) else {
        return false;
    };
    free_gpu_mib()
        .await
        .is_some_and(|free| free >= size + GPU_OVERHEAD_MIB)
}

/// Memoria libre de la GPU de NVIDIA, o `None` si no hay.
pub async fn free_gpu_mib() -> Option<u64> {
    let mut command: Command = background(Path::new("nvidia-smi"));
    let output = command
        .args(["--query-gpu=memory.free", "--format=csv,noheader,nounits"])
        .stdout(Stdio::piped())
        .output()
        .await
        .ok()?;
    String::from_utf8(output.stdout)
        .ok()?
        .lines()
        .next()?
        .trim()
        .parse()
        .ok()
}
