//! La función Explicar: motor, reglas, redacción y verificación.

use std::{
    path::Path,
    time::{Duration, Instant},
};

use shakmaty::{Chess, Position};
use shakmaty_syzygy::Tablebase;
use tokio::{task::JoinHandle, time::timeout_at};

use crate::{
    engine::{analyze, Analysis, EngineConfig},
    line::Line,
    model::{Loaded, Model, ModelConfig, ModelError},
    prompt,
    rules::find_facts,
    store::StoredAnalysis,
    text::{phrases::Phrases, template, verify::check},
    CoachError, EngineLine, ExplainRequest, Explanation, Fact, Sentence, Verdict, Writer,
};

/// Espera máxima desde que se pulsa el botón. Al agotarse se entrega la
/// plantilla, con margen para no pasar de los 30 s prometidos.
const TIME_LIMIT: Duration = Duration::from_secs(28);

type Preload = JoinHandle<Result<Loaded, ModelError>>;

pub struct Coach {
    pub(crate) engine: EngineConfig,
    model: Option<Model>,
    pub(crate) tables: Option<Tablebase<Chess>>,
    time_limit: Duration,
}

/// Cómo se llegó a la explicación. Lo usa el informe de la fase 0.
#[derive(Debug, Clone, Default)]
pub struct Trace {
    /// Motor y reglas: cuándo estarían listos el veredicto y la mejor jugada.
    pub verdict: Duration,
    pub total: Duration,
    pub loaded: Option<Loaded>,
    /// Frases de la IA que se han aceptado.
    pub rewritten: usize,
    /// Frases rechazadas por el verificador, con el motivo.
    pub rejected: Vec<String>,
    /// Por qué se usó la plantilla teniendo IA.
    pub fallback: Option<String>,
}

impl Coach {
    pub fn new(engine: EngineConfig, model: Option<ModelConfig>) -> Self {
        Self {
            engine,
            model: model.map(Model::new),
            tables: None,
            time_limit: TIME_LIMIT,
        }
    }

    /// Usa las tablas Syzygy de una carpeta para dar el resultado exacto de los
    /// finales. Sin ellas, solo opina el motor.
    pub fn with_tablebases(mut self, folder: &Path) -> std::io::Result<Self> {
        let mut tables = Tablebase::new();
        tables.add_directory(folder)?;
        self.tables = Some(tables);
        Ok(self)
    }

    /// Cambia la espera máxima. Sirve para medir cuánto tarda la IA de verdad
    /// en un equipo lento.
    pub fn with_time_limit(mut self, time_limit: Duration) -> Self {
        self.time_limit = time_limit;
        self
    }

    pub async fn explain(&self, request: &ExplainRequest) -> Result<Explanation, CoachError> {
        Ok(self.explain_traced(request).await?.0)
    }

    /// Libera la memoria de la IA sin esperar al tiempo de inactividad.
    pub async fn unload(&self) {
        if let Some(model) = &self.model {
            model.unload().await;
        }
    }

    pub async fn explain_traced(
        &self,
        request: &ExplainRequest,
    ) -> Result<(Explanation, Trace), CoachError> {
        let start = Instant::now();
        let (position, played) = request.parse()?;
        // La IA se carga mientras el motor piensa.
        let preload = self.preload();

        let analysis = analyze(&self.engine, &position, played).await?;
        let (verdict, lines, facts) = judge(&analysis, &position, self.tables.as_ref())?;
        let analysis = StoredAnalysis {
            verdict,
            lines: analysis.lines,
            facts,
        };
        self.write(request, analysis, &lines, preload, start).await
    }

    /// Explica a partir de un análisis ya hecho, sin volver a llamar al motor.
    pub async fn explain_analysis(
        &self,
        request: &ExplainRequest,
        analysis: StoredAnalysis,
    ) -> Result<Explanation, CoachError> {
        let start = Instant::now();
        let (position, _) = request.parse()?;
        let preload = self.preload();
        let lines = replay_all(&position, &analysis.lines)?;
        let (explanation, _) = self
            .write(request, analysis, &lines, preload, start)
            .await?;
        Ok(explanation)
    }

    fn preload(&self) -> Option<Preload> {
        self.model.as_ref().map(|model| {
            let model = model.clone();
            tokio::spawn(async move { model.load().await })
        })
    }

    /// Redacta los hechos. `lines` son las del análisis, ya reproducidas.
    async fn write(
        &self,
        request: &ExplainRequest,
        analysis: StoredAnalysis,
        lines: &[Line],
        preload: Option<Preload>,
        start: Instant,
    ) -> Result<(Explanation, Trace), CoachError> {
        let StoredAnalysis {
            verdict,
            lines: engine_lines,
            facts,
        } = analysis;
        let mut trace = Trace {
            verdict: start.elapsed(),
            ..Trace::default()
        };
        let phrases = Phrases {
            lines,
            mover: lines[0].positions[0].turn().into(),
            language: request.language,
            level: request.level,
        };
        let chosen = template::choose(&facts, request.level);
        let mut sentences = template::write(&chosen, &facts, &verdict, &phrases);
        let mut writer = Writer::Template;
        if let (Some(model), Some(preload), false) = (&self.model, preload, sentences.is_empty()) {
            let rewrite = async {
                trace.loaded = Some(preload.await.map_err(|_| ModelError::Load)??);
                rewrite(model, request, &sentences, &mut trace).await
            };
            match timeout_at((start + self.time_limit).into(), rewrite).await {
                Ok(Ok(Some(rewritten))) => {
                    sentences = rewritten;
                    writer = Writer::Model {
                        name: model.name().to_owned(),
                    };
                }
                Ok(Ok(None)) => trace.fallback = Some("rejected by the verifier".into()),
                Ok(Err(error)) => trace.fallback = Some(error.to_string()),
                Err(_) => trace.fallback = Some("out of time".into()),
            }
            if let Some(reason) = &trace.fallback {
                log::warn!("falling back to the template: {reason}");
            }
        }
        trace.total = start.elapsed();
        let explanation = Explanation {
            request: request.clone(),
            verdict,
            lines: engine_lines,
            facts,
            sentences,
            writer,
        };
        Ok((explanation, trace))
    }
}

fn replay_all(position: &Chess, lines: &[EngineLine]) -> Result<Vec<Line>, CoachError> {
    lines
        .iter()
        .map(|line| Line::replay(position, line))
        .collect()
}

/// Veredicto y hechos de un análisis, con sus variantes ya reproducidas.
pub fn judge(
    analysis: &Analysis,
    position: &Chess,
    tables: Option<&Tablebase<Chess>>,
) -> Result<(Verdict, Vec<Line>, Vec<Fact>), CoachError> {
    let lines = replay_all(position, &analysis.lines)?;
    let played = analysis.lines[0].score;
    let verdict = if analysis.played_is_best {
        Verdict::new(played, played, true)
    } else {
        let best = analysis.lines.get(1).map_or(played, |l| l.score);
        Verdict::new(best, played, false)
    };
    let facts = find_facts(&analysis.lines, &lines, &verdict, tables);
    Ok((verdict, lines, facts))
}

/// La IA reescribe las frases de la plantilla. Las que no superan el
/// verificador se quedan como estaban, así que el texto siempre es cierto.
/// `None` si no se aprovecha ninguna.
async fn rewrite(
    model: &Model,
    request: &ExplainRequest,
    sentences: &[Sentence],
    trace: &mut Trace,
) -> Result<Option<Vec<Sentence>>, ModelError> {
    let instructions = prompt::instructions(request.language, request.level);
    let texts = model
        .rewrite(&instructions, &prompt::request(sentences), sentences.len())
        .await?;
    let mut result = sentences.to_vec();
    for (sentence, text) in result.iter_mut().zip(texts) {
        let problems = check(&text, &sentence.text, request.language);
        if problems.is_empty() {
            sentence.text = text;
            trace.rewritten += 1;
        } else {
            let reasons: Vec<String> = problems.iter().map(ToString::to_string).collect();
            trace
                .rejected
                .push(format!("\"{text}\": {}", reasons.join("; ")));
        }
    }
    Ok((trace.rewritten > 0).then_some(result))
}
