//! La función Explicar: motor, reglas, redacción y verificación.

use std::{
    path::Path,
    time::{Duration, Instant},
};

use shakmaty::{Chess, Position};
use shakmaty_syzygy::Tablebase;
use tokio::time::timeout_at;

use crate::{
    engine::{analyze, EngineConfig},
    line::Line,
    model::{Loaded, Model, ModelConfig, ModelError},
    prompt,
    rules::find_facts,
    text::{
        phrases::Phrases,
        template,
        verify::{check, Rejection},
    },
    CoachError, ExplainRequest, Explanation, Fact, Sentence, Verdict, Writer,
};

/// Espera máxima desde que se pulsa el botón. Al agotarse se entrega la
/// plantilla, con margen para no pasar de los 30 s prometidos.
const TIME_LIMIT: Duration = Duration::from_secs(28);
const ATTEMPTS: usize = 2;

pub struct Coach {
    engine: EngineConfig,
    model: Option<Model>,
    tables: Option<Tablebase<Chess>>,
    time_limit: Duration,
}

/// Cómo se llegó a la explicación. Lo usa el informe de la fase 0.
#[derive(Debug, Clone, Default)]
pub struct Trace {
    /// Motor y reglas: cuándo estarían listos el veredicto y la mejor jugada.
    pub verdict: Duration,
    pub total: Duration,
    pub loaded: Option<Loaded>,
    /// Peticiones hechas a la IA.
    pub attempts: usize,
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
        let preload = self.model.as_ref().map(|model| {
            let model = model.clone();
            tokio::spawn(async move { model.load().await })
        });

        let analysis = analyze(&self.engine, &position, played).await?;
        let lines = analysis
            .lines
            .iter()
            .map(|line| Line::replay(&position, line))
            .collect::<Result<Vec<_>, _>>()?;
        let best = analysis
            .lines
            .get(1)
            .map_or(analysis.lines[0].score, |l| l.score);
        let verdict = if analysis.played_is_best {
            let score = analysis.lines[0].score;
            Verdict::new(score, score, true)
        } else {
            Verdict::new(best, analysis.lines[0].score, false)
        };
        let facts = find_facts(&analysis.lines, &lines, &verdict, self.tables.as_ref());
        let mut trace = Trace {
            verdict: start.elapsed(),
            ..Trace::default()
        };

        let phrases = Phrases {
            lines: &lines,
            mover: position.turn().into(),
            language: request.language,
            level: request.level,
        };
        let chosen = template::choose(&facts, request.level);
        let mut written = None;
        if let (Some(model), Some(preload), false) = (&self.model, preload, chosen.is_empty()) {
            let write = async {
                trace.loaded = Some(preload.await.map_err(|_| ModelError::Load)??);
                self.write(model, &chosen, &verdict, &phrases, &mut trace)
                    .await
            };
            match timeout_at((start + self.time_limit).into(), write).await {
                Ok(Ok(Some(sentences))) => written = Some((sentences, model.name().to_owned())),
                Ok(Ok(None)) => trace.fallback = Some("rejected by the verifier".into()),
                Ok(Err(error)) => trace.fallback = Some(error.to_string()),
                Err(_) => trace.fallback = Some("out of time".into()),
            }
            if let Some(reason) = &trace.fallback {
                log::warn!("falling back to the template: {reason}");
            }
        }
        let (sentences, writer) = match written {
            Some((sentences, name)) => (sentences, Writer::Model { name }),
            None => (
                template::write(&chosen, &verdict, &phrases),
                Writer::Template,
            ),
        };
        trace.total = start.elapsed();
        let explanation = Explanation {
            request: request.clone(),
            verdict,
            lines: analysis.lines,
            facts,
            sentences,
            writer,
        };
        Ok((explanation, trace))
    }

    /// Pide el texto y lo verifica. `None` si tampoco vale a la segunda.
    async fn write(
        &self,
        model: &Model,
        facts: &[&Fact],
        verdict: &Verdict,
        phrases: &Phrases<'_>,
        trace: &mut Trace,
    ) -> Result<Option<Vec<Sentence>>, ModelError> {
        let instructions = prompt::instructions(phrases.language, phrases.level);
        let request = prompt::request(facts, verdict, phrases);
        let ids: Vec<&str> = facts.iter().map(|f| f.id.as_str()).collect();
        let mut message = request.clone();
        for _ in 0..ATTEMPTS {
            trace.attempts += 1;
            // Una frase por hecho y otra para el veredicto.
            let sentences = model
                .write(&instructions, &message, &ids, facts.len() + 1)
                .await?;
            let problems = review(&sentences, facts, verdict, phrases);
            if problems.is_empty() {
                return Ok(Some(sentences));
            }
            message = prompt::retry(&request, &problems, phrases.language);
            trace.rejected.extend(problems);
        }
        Ok(None)
    }
}

fn review(
    sentences: &[Sentence],
    facts: &[&Fact],
    verdict: &Verdict,
    phrases: &Phrases,
) -> Vec<String> {
    let describe = |sentence: &Sentence, problems: Vec<Rejection>| {
        let reasons: Vec<String> = problems.iter().map(Rejection::to_string).collect();
        format!("\"{}\": {}", sentence.text, reasons.join("; "))
    };
    let mut problems: Vec<String> = sentences
        .iter()
        .filter_map(|sentence| {
            let found = check(sentence, facts, verdict, phrases);
            (!found.is_empty()).then(|| describe(sentence, found))
        })
        .collect();
    // El hecho principal no puede faltar: sin él, el texto no explica nada.
    let main = facts.iter().max_by(|a, b| a.weight.total_cmp(&b.weight));
    if let Some(main) = main {
        if !sentences.iter().any(|s| s.fact_ids.contains(&main.id)) {
            problems.push(format!("{} is missing", main.id));
        }
    }
    problems
}
