//! Prueba de la fase 0: explica las 60 posiciones con cada redactor, en los dos
//! idiomas, y deja los textos, los tiempos y la memoria en una carpeta.
//!
//! ```text
//! cargo run --release -p coach --example phase0 -- --engine <stockfish> --out <carpeta>
//!     [--server <llama-server> --model <nombre>=<archivo.gguf> ...]
//!     [--syzygy <carpeta>] [--only <texto del id>] [--language es|en]
//!     [--warm] [--patient]
//! ```
//!
//! La plantilla se prueba siempre. Cada explicación carga la IA desde cero, que
//! es el caso lento; `--warm` la deja cargada. `--patient` quita el límite de
//! tiempo, para probar los textos en un equipo sin GPU.
//!
//! La corrección no se juzga aquí: `tests/positions/grade.py` contrasta los
//! hechos con código independiente a partir de `results.json`.

use std::{collections::BTreeMap, fmt::Write as _, fs, path::PathBuf, time::Duration};

use coach::{
    free_gpu_mib, Coach, EngineConfig, ExplainRequest, Explanation, Language, Level, ModelConfig,
    Trace, Writer,
};
use serde::{Deserialize, Serialize};
use sysinfo::{Pid, PidExt, ProcessExt, System, SystemExt};

type Error = Box<dyn std::error::Error>;

const POSITIONS: &str = include_str!("../tests/positions/positions.json");
const PROMISED: f64 = 30.0;

struct Options {
    engine: PathBuf,
    server: Option<PathBuf>,
    models: Vec<(String, PathBuf)>,
    syzygy: Option<PathBuf>,
    out: PathBuf,
    only: String,
    languages: Vec<Language>,
    warm: bool,
    patient: bool,
}

impl Options {
    fn parse() -> Result<Self, Error> {
        let (mut engine, mut server, mut syzygy, mut out) = (None, None, None, None);
        let (mut models, mut only) = (Vec::new(), String::new());
        let mut languages = vec![Language::Es, Language::En];
        let (mut warm, mut patient) = (false, false);
        let mut args = std::env::args().skip(1);
        while let Some(flag) = args.next() {
            let mut value = || args.next().ok_or(format!("{flag} needs a value"));
            match flag.as_str() {
                "--engine" => engine = Some(value()?.into()),
                "--server" => server = Some(value()?.into()),
                "--syzygy" => syzygy = Some(value()?.into()),
                "--out" => out = Some(value()?.into()),
                "--only" => only = value()?,
                "--language" => languages = vec![serde_json::from_value(value()?.into())?],
                "--warm" => warm = true,
                "--patient" => patient = true,
                "--model" => {
                    let model = value()?;
                    let (name, path) = model.split_once('=').ok_or("--model name=file")?;
                    models.push((name.to_owned(), path.into()));
                }
                _ => return Err(format!("unknown option {flag}").into()),
            }
        }
        if !models.is_empty() && server.is_none() {
            return Err("--model needs --server".into());
        }
        Ok(Self {
            engine: engine.ok_or("--engine is required")?,
            out: out.ok_or("--out is required")?,
            server,
            syzygy,
            models,
            only,
            languages,
            warm,
            patient,
        })
    }
}

#[derive(Deserialize)]
struct Suite {
    positions: Vec<Case>,
}

#[derive(Deserialize)]
struct Case {
    id: String,
    category: String,
    fen: String,
    #[serde(rename = "move")]
    uci: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Run {
    position: String,
    category: String,
    /// Redactor pedido. El que escribió al final está en la explicación.
    writer: String,
    explanation: Explanation,
    verdict_seconds: f64,
    total_seconds: f64,
    load_seconds: Option<f64>,
    on_gpu: Option<bool>,
    ram_mib: Option<u64>,
    vram_mib: Option<u64>,
    rewritten: usize,
    rejected: Vec<String>,
    fallback: Option<String>,
}

#[tokio::main]
async fn main() -> Result<(), Error> {
    let options = Options::parse()?;
    let suite: Suite = serde_json::from_str(POSITIONS)?;
    let cases: Vec<&Case> = suite
        .positions
        .iter()
        .filter(|case| case.id.contains(&options.only))
        .collect();
    fs::create_dir_all(&options.out)?;

    let mut writers = vec![None];
    for (name, weights) in &options.models {
        writers.push(options.server.clone().map(|server| ModelConfig {
            name: name.clone(),
            server,
            weights: weights.clone(),
            // Un hilo por núcleo físico en el PC de referencia.
            threads: std::thread::available_parallelism().map_or(4, |n| n.get().min(8) as u32),
        }));
    }

    let mut runs = Vec::new();
    for model in writers {
        let writer = model
            .as_ref()
            .map_or("template".to_owned(), |m| m.name.clone());
        let mut coach = Coach::new(EngineConfig::new(options.engine.clone()), model);
        if let Some(folder) = &options.syzygy {
            coach = coach.with_tablebases(folder)?;
        }
        if options.patient {
            coach = coach.with_time_limit(Duration::from_secs(600));
        }
        for &language in &options.languages {
            for case in &cases {
                let run = explain(&coach, case, &writer, language, options.warm).await?;
                println!(
                    "{writer} {language:?} {}: {:.1} s{}",
                    run.position,
                    run.total_seconds,
                    run.fallback
                        .as_ref()
                        .map(|reason| format!(" (template: {reason})"))
                        .unwrap_or_default()
                );
                runs.push(run);
                // Se guarda tras cada una: la prueba entera puede durar una hora.
                fs::write(
                    options.out.join("results.json"),
                    serde_json::to_string_pretty(&runs)?,
                )?;
            }
        }
        coach.unload().await;
    }
    fs::write(options.out.join("report.md"), report(&runs)?)?;
    println!("{}", options.out.join("report.md").display());
    Ok(())
}

async fn explain(
    coach: &Coach,
    case: &Case,
    writer: &str,
    language: Language,
    warm: bool,
) -> Result<Run, Error> {
    if !warm {
        coach.unload().await;
    }
    let free_before = free_gpu_mib().await;
    let request = ExplainRequest {
        fen: case.fen.clone(),
        uci: case.uci.clone(),
        level: Level::Intermediate,
        language,
    };
    let (explanation, trace) = coach
        .explain_traced(&request)
        .await
        .map_err(|e| format!("{}: {e}", case.id))?;
    let Trace {
        verdict,
        total,
        loaded,
        rewritten,
        rejected,
        fallback,
    } = trace;
    let free_after = free_gpu_mib().await;
    Ok(Run {
        position: case.id.clone(),
        category: case.category.clone(),
        writer: writer.to_owned(),
        explanation,
        verdict_seconds: verdict.as_secs_f64(),
        total_seconds: total.as_secs_f64(),
        load_seconds: loaded.map(|l| l.took.as_secs_f64()),
        on_gpu: loaded.map(|l| l.on_gpu),
        ram_mib: loaded.and_then(|l| l.pid).and_then(resident_mib),
        vram_mib: match (loaded, free_before, free_after) {
            // Con el modelo ya cargado la diferencia no dice nada.
            (Some(_), Some(before), Some(after)) if !warm => Some(before.saturating_sub(after)),
            _ => None,
        },
        rewritten,
        rejected,
        fallback,
    })
}

fn resident_mib(pid: u32) -> Option<u64> {
    let pid = Pid::from_u32(pid);
    let mut system = System::new();
    // En Windows, sysinfo no rellena la memoria hasta la segunda lectura.
    system.refresh_process(pid);
    system.refresh_process(pid);
    Some(system.process(pid)?.memory() / (1024 * 1024))
}

fn report(runs: &[Run]) -> Result<String, std::fmt::Error> {
    let mut groups: BTreeMap<(&str, &str), Vec<&Run>> = BTreeMap::new();
    for run in runs {
        let language = match run.explanation.request.language {
            Language::Es => "es",
            Language::En => "en",
        };
        groups.entry((&run.writer, language)).or_default().push(run);
    }
    let mut text = String::from("# Fase 0: tiempos y memoria\n\n");
    writeln!(
        text,
        "Veredicto, texto y carga: mediana / 9 de cada 10 por debajo de. «Propios» son los textos \
         que escribió ese redactor; el resto cayó en la plantilla. «Vacíos», posiciones sin ningún \
         hecho que contar.\n"
    )?;
    writeln!(text, "| Redactor | Idioma | Veredicto (s) | Texto (s) | Carga (s) | En menos de 30 s | Propios | Vacíos | En GPU | RAM máx. (MiB) | GPU máx. (MiB) |")?;
    writeln!(
        text,
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |"
    )?;
    for ((writer, language), runs) in groups {
        let count = |test: &dyn Fn(&Run) -> bool| runs.iter().filter(|r| test(r)).count();
        let total = runs.len();
        let own = count(&|r| {
            !r.explanation.sentences.is_empty()
                && (writer == "template") == (r.explanation.writer == Writer::Template)
        });
        let max = |values: Vec<u64>| {
            values
                .into_iter()
                .max()
                .map_or("-".into(), |v| v.to_string())
        };
        writeln!(
            text,
            "| {writer} | {language} | {} | {} | {} | {}/{total} | {own}/{total} | {}/{total} | {}/{total} | {} | {} |",
            spread(runs.iter().map(|r| r.verdict_seconds)),
            spread(runs.iter().map(|r| r.total_seconds)),
            spread(runs.iter().filter_map(|r| r.load_seconds)),
            count(&|r| r.total_seconds < PROMISED),
            count(&|r| r.explanation.sentences.is_empty()),
            count(&|r| r.on_gpu == Some(true)),
            max(runs.iter().filter_map(|r| r.ram_mib).collect()),
            max(runs.iter().filter_map(|r| r.vram_mib).collect()),
        )?;
    }
    Ok(text)
}

/// `mediana / percentil 90`.
fn spread(values: impl Iterator<Item = f64>) -> String {
    let mut values: Vec<f64> = values.collect();
    if values.is_empty() {
        return "-".into();
    }
    values.sort_by(f64::total_cmp);
    let at = |share: f64| values[((values.len() as f64 * share).ceil() as usize).max(1) - 1];
    format!("{:.1} / {:.1}", at(0.5), at(0.9))
}
