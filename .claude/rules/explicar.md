---
paths:
  - "src-tauri/src/coach/**"
  - "src-tauri/src/coach_commands/**"
  - "src/features/coach/contract.ts"
  - "src/features/coach/explain.ts"
  - "src/features/coach/Expla*.tsx"
  - "src/features/coach/review.ts"
---

# Contrato de Explicar

Definido en `src-tauri/src/coach/contract.rs`. Una sola función pública:

```rust
impl Coach { pub async fn explain(&self, request: &ExplainRequest) -> Result<Explanation, CoachError> }
```

- Todas las líneas parten de la posición consultada. La 0 empieza con la jugada consultada; la 1, con la mejor, si es otra.
- Las evaluaciones son siempre desde el punto de vista de quien hace la jugada consultada.
- Un hecho se comprueba reproduciendo su `evidence`: las primeras `ply` jugadas de `lines[line]`.
- Cada frase cita los `id` de sus hechos.
- Tras cambiar el contrato: `UPDATE_CONTRACT=1 cargo test -p coach` regenera los tipos de TypeScript.

En TypeScript, los tipos se importan de `@/features/coach/contract` y los comandos de `@/bindings`.

## Comandos de la app

`src-tauri/src/coach_commands/` solo conecta; cada función lleva su comentario y los tipos de TypeScript están en `@/bindings`. `engine` es el motor con sus hilos y su memoria (`EngineSettings`): los pone la interfaz con `engineAtom`, en `explain.ts`.

## Datos: `coach.db`

SQLite en la carpeta de datos de la app. Todo el SQL está en `src-tauri/src/coach/store/`, y se usa a través de `Store`. Los cambios de esquema se añaden a `MIGRATIONS`; los pasos ya publicados no se editan.

- Las partidas siguen en las bases de En Croissant. Se enlazan con una clave propia (`GameToReview.key`), porque sus id empiezan de nuevo en cada base.
- `explanation` guarda cada explicación. `reason_found = 0` señala las posiciones sin motivo y `doubtful = 1` los textos marcados como dudosos, que además se envían (`reportes.md`): son la materia prima para mejorar las reglas. Un motivo encontrado puede no ser el principal.
- Cada jugada tiene una sola clase, y sale de un solo análisis: `Store::find_analysis`, que también aprovecha las líneas guardadas de otra jugada de la misma posición. Si no hay ninguno se llama al motor, y `apply_to_reviews` lleva el resultado a las partidas analizadas donde aparece, a sus fallos incluidos. En la interfaz, la clase se pide a `classifyMove`, o a `verdictClass` fuera de una partida; nunca a `grade` directamente.
- Al cambiar reglas o frases, sube `RULES_VERSION` para que no se reutilicen los textos anteriores.
- El nivel del usuario es un ajuste más de la interfaz; no está en la base.
- Si no se puede abrir, la app arranca igual y cada comando responde con el motivo. El archivo no se toca: no se borra ni se crea otro.
