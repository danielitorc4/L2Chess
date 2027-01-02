# L2Chess: instrucciones para agentes

App de escritorio para estudiar ajedrez, para uso personal en Windows. Es un fork de En Croissant (Tauri 2, React, Rust; GPL-3.0). Lo propio es el botón Explicar y el estudio construido a su alrededor.

El plan de diseño manda: https://claude.ai/code/artifact/146443b1-5599-4258-af49-d03a393be438. No se empieza una fase sin aceptar la anterior. Fase actual: **3**, aperturas. Daniel ha pedido avanzar con ella aunque la 1 y la 2 siguen sin aceptar.

## Reglas

1. Lo nuevo vive en `src-tauri/src/coach` y `src/features/coach`. `src-tauri/src/coach_commands` solo conecta los dos.
2. Los archivos de En Croissant solo se tocan para menús, rutas, el botón y la configuración. Cada archivo tocado se anota en la lista de abajo, en el mismo commit.
3. El motor y las reglas deciden; la IA solo redacta. Ningún texto afirma algo que no esté en la lista de hechos.
4. `coach` no depende de Tauri ni de los módulos de En Croissant. Quien lo use le pasa rutas y configuración.
5. Todo texto visible va en castellano (`es-ES`) y en inglés (`en-US`), con las claves de `src/translation`.
6. Nada de imágenes generadas por IA.
7. Cada tarea termina con una prueba automática. No se añaden dependencias ni abstracciones sin una necesidad presente.
8. Identificadores y mensajes de error en inglés; comentarios de lo propio en castellano, solo si explican un porqué.

## Mapa de módulos

No hace falta leer todo: son unas 47.000 líneas ajenas. Busca aquí primero.

| Ruta                                               | Qué hay                                                                          |
| -------------------------------------------------- | -------------------------------------------------------------------------------- |
| `src-tauri/src/coach/`                             | **Propio.** Crate `coach`: contrato, reglas, motor, redactor y verificador       |
| `src-tauri/src/coach_commands/`                    | **Propio.** Comandos de Tauri que llaman a `coach`                               |
| `src/features/coach/`                              | **Propio.** Panel Explicar y página Partidas; `contract.ts` se genera desde Rust |
| `src/features/coach/games/`                        | **Propio.** Importar partidas y analizarlas en segundo plano                     |
| `src/features/coach/trends/`                       | **Propio.** Tendencias, notas de estilo y práctica por patrón, en Errores        |
| `src/features/coach/mistakes/`                     | **Propio.** Sección Errores: la práctica de hoy y la fecha de cada repaso        |
| `src/features/coach/books/`                        | **Propio.** Biblioteca: catálogo de libros, filtros y seguimiento                |
| `src/features/coach/openings/`                     | **Propio.** Vista Apertura: qué se juega en la posición y qué opina el motor     |
| `src/features/coach/profiles/`                     | **Propio.** Perfil en uso: qué cuentas y partidas se enseñan                     |
| `src/features/coach/openings/ideas/`               | **Propio.** Fichas de aperturas: ideas, planes, maniobras y trampas              |
| `src/features/coach/updates/`                      | **Propio.** Botón «Actualizar» de la barra lateral                               |
| `src-tauri/src/main.rs`                            | Registro de comandos y eventos de Tauri, estado global                           |
| `src-tauri/src/engine/`, `chess.rs`                | Procesos UCI, análisis en directo y de partidas                                  |
| `src-tauri/src/db/`                                | Bases de partidas (DuckDB) y búsqueda por posición                               |
| `src-tauri/src/game.rs`                            | Partidas contra el motor                                                         |
| `src-tauri/src/opening.rs`, `data/*.tsv`           | Catálogo de aperturas                                                            |
| `src-tauri/src/pgn.rs`, `lexer.rs`                 | Lectura y escritura de PGN                                                       |
| `src-tauri/src/puzzle.rs`, `vision.rs`, `oauth.rs` | Ejercicios, tablero desde imagen, sesión de Lichess                              |
| `src/bindings/generated.ts`                        | Tipos y comandos de Rust; se regenera al arrancar en desarrollo                  |
| `src/routes/`                                      | Páginas (TanStack Router); `routeTree.gen.ts` es generado                        |
| `src/state/`                                       | Estado: `atoms.ts` (Jotai) y `store/tree.ts` (árbol de jugadas, Zustand)         |
| `src/components/boards/`                           | Tablero, análisis y partida                                                      |
| `src/components/panels/`                           | Paneles junto al tablero: análisis, anotación, base de datos, práctica           |
| `src/utils/score.ts`                               | Evaluación a probabilidad de ganar; `coach` usa la misma curva                   |
| `src/translation/`                                 | Textos por idioma                                                                |

## Contrato de Explicar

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

Están en `src-tauri/src/coach_commands/`. `engine` es el motor con sus hilos y su memoria (`EngineSettings`): los pone la interfaz con `engineAtom`, en `explain.ts`.

| Comando                                        | Qué hace                                                                     |
| ---------------------------------------------- | ---------------------------------------------------------------------------- |
| `explain_move(engine, request)`                | Explica una jugada y la guarda; si ya lo estaba, responde al momento         |
| `flag_explanation(id, doubtful)`               | Pone o quita la marca de texto dudoso                                        |
| `review_game(engine, game)`                    | Analiza una partida y la guarda. La cola la lleva la interfaz, de una en una |
| `get_game_review(key)`                         | Análisis guardado de una partida, o nulo                                     |
| `reviewed_games()`                             | Resumen de todas las analizadas                                              |
| `study_queue(today, weights)`                  | Ejercicios que tocan hoy, cuántos esperan y el próximo repaso                |
| `check_exercise_move(engine, fen, uci, lines)` | Dice si una jugada resuelve un ejercicio                                     |
| `answer_exercise(answer)`                      | Apunta el resultado y cuándo vuelve                                          |
| `readings()`                                   | Estado y notas de los libros que tienen algo anotado                         |
| `save_reading(reading)`                        | Guarda el estado y las notas de un libro; vacíos, lo quita                   |
| `stored_opening(query)`                        | Estadísticas de Lichess guardadas de una consulta, o nulo                    |
| `save_opening(query, moves)`                   | Guarda las estadísticas de una consulta                                      |
| `evaluate_moves(engine, fen, moves)`           | Valora las jugadas pedidas y las mejores de la posición                      |

## Datos: `coach.db`

SQLite en la carpeta de datos de la app. Todo el SQL está en `src-tauri/src/coach/store/`, y se usa a través de `Store`. Los cambios de esquema se añaden a `MIGRATIONS`; los pasos ya publicados no se editan.

- Las partidas siguen en las bases de En Croissant. Se enlazan con una clave propia (`GameToReview.key`), porque sus id empiezan de nuevo en cada base.
- `explanation` guarda cada explicación. `reason_found = 0` señala las posiciones sin motivo y `doubtful = 1` los textos que Daniel ha marcado: son la materia prima para mejorar las reglas. Un motivo encontrado puede no ser el principal.
- Cada jugada tiene una sola clase, y sale de un solo análisis: `Store::find_analysis`, que también aprovecha las líneas guardadas de otra jugada de la misma posición. Si no hay ninguno se llama al motor, y `apply_to_reviews` lleva el resultado a las partidas analizadas donde aparece, a sus fallos incluidos. En la interfaz, la clase se pide a `classifyMove`, o a `verdictClass` fuera de una partida; nunca a `grade` directamente.
- Al cambiar reglas o frases, sube `RULES_VERSION` para que no se reutilicen los textos anteriores.
- El nivel del usuario es un ajuste más de la interfaz; no está en la base.
- Si no se puede abrir, la app arranca igual y cada comando responde con el motivo. El archivo no se toca: no se borra ni se crea otro.

## Importar y analizar partidas

Todo sale de `src/features/coach/games/index.ts`. Al abrir la app se descargan las partidas nuevas, y se analizan las que el usuario ha marcado (`ReviewPicker.tsx`) y las que juegue después. Mientras no elija, 50: antes las de 10 minutos o más y las más recientes (`reviewInterest`, en `pace.ts`).

- Cada partida tiene una pasada rápida por todas las posiciones y otra profunda donde el usuario pudo fallar. Los umbrales están en `src-tauri/src/coach/review.rs`.
- Las jugadas brillantes y geniales las decide `src-tauri/src/coach/highlight.rs`, con las dos mejores jugadas de la posición. Chess.com no publica su criterio.
- Si el análisis añade algo que merezca repetir los guardados, sube `REVIEW_VERSION`: vuelven a la cola sin desaparecer mientras tanto.
- Las notas de cada partida (apertura, momento decisivo, tipo de error, fase y reloj) se deducen del análisis guardado en `notes.ts`; no se guardan aparte. `gameNotes` da los datos y `noteTexts`, las frases. Los fallos con menos del 10 % del reloj se cuentan aparte.
- Las repetidas se reconocen por `gameKey`. Si cambia su formato, los análisis guardados dejan de encontrarse.
- En las partidas por días, Chess.com anota en `%clk` el tiempo gastado, no el restante: se descarta.

## Perfiles

Un perfil son las cuentas que En Croissant agrupa bajo el mismo nombre de jugador. Se elige en la barra lateral o en Usuario, y todo sale de `src/features/coach/profiles`.

- Dependen del perfil en uso las partidas, su cola de análisis, los ejercicios y repasos, las tendencias, el inicio, el nivel de Explicar y «Mi nivel» de las aperturas. Lo demás es común. Lo que necesite las cuentas del usuario pide `activeProfileAtom`; `sessionsAtom` solo sirve para descargar y para la sesión de Lichess.
- `coach.db` no guarda perfiles. De quién es un análisis se deduce de su clave, que empieza por `blancas|negras|`, y del bando analizado: mover una cuenta a otro perfil se lleva sus análisis y repasos.
- Las partidas de un PGN que no son de ninguna cuenta salen en todos los perfiles.
- El repaso va por posición: si dos perfiles fallan en la misma, comparten su fecha.
- Los ajustes por perfil se crean con `atomPerProfile`, que los guarda por cuenta. Una página que conserve datos entre cargas lleva `key={useProfileKey()}`.

## Final de la partida

`BoardEnding.tsx` anima el mate, el abandono, el tiempo agotado y las tablas al llegar a la última jugada, en cualquier tablero que use `Board`. Qué final es lo decide `ending.ts`.

- El mate, el ahogado y el material insuficiente se ven en la posición. Lo demás sale de la etiqueta PGN `Termination`; sin ella solo se dice quién ganó.
- Las bases de En Croissant no guardan `Termination`. Para las partidas importadas se pregunta a Lichess o a Chess.com al llegar a la última jugada (`games/termination.ts`).

## Recursos

Daniel elige hilos y memoria en Ajustes > Recursos (`resources.ts`). Valen para las partidas, Explicar y los ejercicios; el análisis en directo usa los de cada motor.

- Los tiempos de búsqueda se escriben para 4 hilos (`BASE_THREADS`) y `engine.rs` los ajusta en proporción. Así los hilos cambian lo que se tarda, pero no cuánto se analiza, y lo guardado sigue valiendo. No se compensa en ningún otro sitio.
- `reviewSpeedAtom` guarda la velocidad como si fueran 4 hilos; `useReviewSpeed` la da con los elegidos.

## Tendencias

`src/features/coach/trends/` agrupa los errores por ritmo, fase, tipo, apertura y tiempo restante. Se deducen de los análisis guardados, sin tablas ni comandos propios; los cálculos están en `trends.ts`.

- Se miden errores cada 100 jugadas en las que aún se podía fallar, no errores sueltos: así una fase más larga no parece peor.
- Ningún grupo da su dato con menos de 20 partidas. «Fallas más» exige además una diferencia clara, medida entre partidas.
- Al juntar ritmos, cada partida pesa según su tiempo por jugador, con una curva continua y sin categorías: `gameWeight`, en `games/pace.ts`. Crece hasta 1 en 10 minutos, se queda ahí y baja a 0,5 en las de correspondencia, para que manden las de 10 minutos. La usan también los ejercicios y la cola de análisis; no se escriben pesos en otro sitio. El mínimo de 20 se mide en partidas de 10 minutos. Los nombres de los ritmos solo sirven para ver uno por separado, sin pesos.

### Notas de estilo

- `style.ts` resume cada partida para los dos bandos y `StyleNotes.tsx` escribe las notas. Son plantillas, sin IA, y cada frase lleva sus números.
- La referencia son los rivales de esas mismas partidas. «Mejor», «peor», «antes» o «más deprisa» exigen una diferencia clara; sin ella se dan los datos sin juzgar o no se dice nada.
- Las jugadas dudosas del rival no pasan por el análisis profundo y le salen más errores de la cuenta: para decir que el usuario falla menos hay que superar además `RIVAL_EXCESS`. Si `review.rs` cambia qué analiza a fondo, hay que volver a medirlo.
- Cada patrón se practica con errores propios, sin apuntar el resultado ni mover los repasos, y con los puzzles de En Croissant del mismo tema de Lichess, si lo hay.

## Ejercicios y cola de repaso

- La cola está en `store/study.rs`. Pasan a ejercicio los errores graves y los errores repetidos en la misma posición, sin contar los contadores de jugadas del FEN. Cada partida pesa según su tiempo (`games/pace.ts`): van primero los de partidas de 10 minutos o más, y un error grave suelto en una de un minuto no entra.
- `study_item` solo guarda lo ya practicado, con una clase (`kind`) para que aperturas y finales usen la misma cola. Los errores sin practicar se deducen de `mistake`, y `study_log` es el historial.
- Entran 10 nuevos al día como máximo, y ninguno el día en que hay repasos atrasados, aunque se pongan al día.
- La fecha la calcula la interfaz con `ts-fsrs` (`mistakes/schedule.ts`), por días enteros. Solo cuenta la primera respuesta.
- Vale cualquier jugada a menos de 3 puntos de la mejor. Si no está en las líneas guardadas, `exercise.rs` la analiza el mismo tiempo que ellas; si cambia el de `review.rs`, cambia también ese.

## Fichas de aperturas

`src/features/coach/openings/ideas/`. Cada ficha es un JSON de `cards/`, en los dos idiomas; `common.json` tiene ideas de una frase para las jugadas más frecuentes que no están en ninguna ficha. Las redacta una IA al desarrollar; la app no llama a ninguna y lo dice («Redactado por IA»). `OpeningIdea` enseña la idea de la jugada en Explicar y `OpeningCard`, la ficha completa, debajo de las jugadas de la vista Apertura. A la vista quedan la idea y los planes; lo demás se abre al pulsarlo.

- En los textos, las piezas van entre corchetes (`[Bb5]`, `[e5]`) y las jugadas entre llaves (`{Nf3}`). Así se escriben en cada idioma y `check.ts` comprueba que están en el tablero o que son posibles. Si una frase dice que algo ataca o defiende, el ataque va en `see` (`Bb5>c6`), que también dibuja la flecha.
- Las familias llevan la ficha completa. Las variantes dicen cuál es su familia en `family`, empiezan (`start`) donde se separan de ella y solo llevan lo que cambia: idea, planes, error y, si aporta algo, alguna maniobra o trampa. Un botón abre la ficha de la familia.
- Ninguna ficha entra sin pasar los dos controles:
  - `cards.test.ts`, en cada `pnpm test`: jugadas legales y de esa apertura, y afirmaciones comprobadas en el tablero.
  - `scripts/openings-evidence.test.ts`, a mano con `STOCKFISH=… MASTERS=… pnpm test openings-evidence`: ninguna jugada recomendada pierde más de medio peón (un peón la que da nombre a la apertura, como en los gambitos, y la ficha lo dice), los errores lo son y cada maniobra aparece en al menos 5 partidas de maestros. Las ideas de `common.json` tampoco pueden perder más de medio peón. Guarda en `evidence.json` las líneas que pasan, y `cards.test.ts` falla si una ficha las cambia sin repetirlo.
- `MASTERS` es un archivo con una partida por línea, en SAN y ordenadas: 240.000 al azar entre jugadores de 2400 o más, sin las jugadas en línea de Lichess, del conjunto `angeluriot/chess_games` de Hugging Face.
- Daniel recortó el lote a las aperturas que se juegan: antes de añadir subvariantes raras, mira qué jugadas frecuentes siguen sin idea. Las aperturas muy jugadas pero malas (Damiano, Busch-Gass) no pasan el control del motor y no llevan ficha.
- Los errores salen de partidas de Lichess entre jugadores de 1000 a 2000 (`Lichess/standard-chess-games`, también en Hugging Face): los que más se repiten y Stockfish confirma.
- Las trampas y los errores se eligen primero con el motor y las partidas, y después se escriben. De memoria salen mal a menudo.

## Biblioteca

El catálogo es `src/features/coach/books/catalog.ts`: viene con la app y solo tiene referencias, nunca contenido. En `coach.db`, la tabla `reading` guarda lo que anota el usuario, enlazado por el `id` del libro, que no se cambia nunca.

- Ningún libro entra de memoria. Cada edición lleva en `source` la página de la editorial o librería donde se comprobó, y cada título de GM o MI, la ficha de la FIDE. La FIDE retira las fichas de los fallecidos: en ese caso vale una federación.
- El catálogo es amplio a propósito: Daniel quiere saber qué libros existen. Caben los agotados, los autores sin título (`title: null`) y los divulgadores actuales, como Levy Rozman. Lo que no cabe es un dato sin comprobar.
- Cada mes, una tarea programada busca libros y autores nuevos y los propone en un PR.
- `source` es también el enlace que abre la app: tiene que ser una tienda o editorial de Europa, mejor si es española. La lista admitida está en `catalog.test.ts`.
- Los temas (`Topic`) sirven para sugerir lecturas según los fallos; `opening`, para enlazar con las fichas de aperturas de la fase 3.
- El aviso de antigüedad cuenta desde la edición más antigua: una traducción reciente no pone al día la teoría.

## Aperturas

En las pestañas de análisis, `StudyPanel.tsx` reparte el sitio de Explicar en dos vistas: «Explicar» y «Apertura». Jugando o con ejercicios no aparece.

- `stats.ts` decide de dónde salen las partidas: lo guardado hace menos de 30 días, Lichess, lo guardado más antiguo y, por último, la base local con los mismos filtros. Lichess exige sesión iniciada. Si no se enseña lo que se pidió, la vista lo dice.
- Lo descargado va a la tabla `explorer_cache`, por fuente, filtros y posición sin contadores: el orden de las jugadas no importa. Si cambia el formato de la clave, lo guardado deja de encontrarse.
- «Mi nivel» es la puntuación de Lichess o, sin ella, el nivel elegido en Explicar. La base local no distingue ritmos, y «maestros» son en ella los de 2400 o más.
- La descarga y la búsqueda local son las de En Croissant (`utils/lichess/api.tsx`, `utils/db.ts`). Su pestaña Base de datos sigue en el modo experto, con las partidas y más filtros.
- `scores.ts` lanza un solo motor a la vez y las valoraciones no se guardan. Se enseñan desde las blancas, como en el resto de la app.

## Comandos

| Dónde       | Comando                   | Para qué                                                                                                                                                    |
| ----------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src-tauri` | `cargo test -p coach`     | Pruebas de lo propio, en segundos y sin compilar la app                                                                                                     |
| `src-tauri` | `cargo run`               | Regenera `generated.ts` al arrancar, aunque no haya pantalla. En la nube necesita `libwebkit2gtk-4.1-dev` y un `aixchess.duckdb_extension` vacío en la raíz |
| raíz        | `pnpm test`               | Pruebas de la interfaz                                                                                                                                      |
| raíz        | `pnpm lint:ci`            | Tipos, formato, estilo y traducciones                                                                                                                       |
| raíz        | `pnpm dev` / `pnpm build` | Arrancar o compilar la app; la primera vez tarda por DuckDB                                                                                                 |

## Versiones y actualizaciones

- Cada cambio en `main`, salvo los que solo tocan documentación, lanza el flujo `Windows`: compila, pasa las pruebas y publica en GitHub la versión `1.0.<número de ejecución>`. Tarda unos 10 minutos; sin caché, hora y media.
- En otra rama se lanza a mano, con «Run workflow»: deja el instalador como artefacto y no publica nada.
- La app consulta `latest.json` de la última versión al abrirse y cada hora. Si hay una nueva, aparecen el botón «Actualizar» y un punto azul en el menú Ayuda y en «Buscar actualizaciones».
- Las versiones van firmadas con el secreto `TAURI_PRIVATE_KEY` del repositorio. La clave pública está en `tauri.windows.conf.json`. Si se cambian, las apps ya instaladas rechazan las versiones nuevas y hay que reinstalar a mano.
- No uses `release.yml`: es el de En Croissant.

## Archivos de En Croissant modificados

Base: En Croissant 0.16.2, commit `2da2fc53` (20 de diciembre de 2026). Si esta lista crece, algo va mal.

| Archivo                                                                      | Cambio                                                                                                                                                                |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `README.md`                                                                  | Presentación propia, con la autoría original                                                                                                                          |
| `.oxfmtrc.json`                                                              | No formatear `contract.ts`, que es generado                                                                                                                           |
| `.oxlintrc.json`                                                             | Reglas de estilo que no aportan en las pruebas de `coach`                                                                                                             |
| `.github/workflows/test.yml`                                                 | Versiones de las acciones que ya usan Node 24                                                                                                                         |
| `src-tauri/Cargo.toml`, `Cargo.lock`                                         | Workspace con el crate `coach`, y la app depende de él                                                                                                                |
| `src-tauri/src/main.rs`                                                      | Registro de los comandos de `coach` y apertura de `coach.db`                                                                                                          |
| `src/bindings/generated.ts`                                                  | Generado: incluye los comandos de `coach`                                                                                                                             |
| `src/App.tsx`                                                                | Arranque de la importación y el análisis en segundo plano, y tono de los botones. Sin telemetría no se carga PostHog. La búsqueda de versiones pasa a `coach/updates` |
| `src/state/atoms.ts`                                                         | Telemetría apagada por defecto: sus datos irían a En Croissant. Piezas Cburnett, tablero pizarra y coordenadas por defecto                                            |
| `src/components/Sidebar.tsx`, `Sidebar.module.css`, `src/routes/__root.tsx`  | Barra lateral con rótulos, el perfil en uso, las secciones Partidas, Errores y Biblioteca, y el botón «Actualizar»                                                    |
| `src/components/common/AccountCards.tsx`, `home/Databases.tsx`               | Elegir el perfil en uso en Usuario                                                                                                                                    |
| `src/components/TopBar.tsx`                                                  | Punto azul en los menús cuando hay una versión nueva                                                                                                                  |
| `src/components/tabs/BoardsPage.tsx`, `boards/BoardAnalysis.tsx`             | Paneles Explicar y Apertura junto al tablero, y herramientas solo en modo experto                                                                                     |
| `src/components/tabs/NewTabHome.tsx`, `NewTabHome.module.css`                | Últimas partidas y repaso pendiente en la página de inicio, a todo el ancho                                                                                           |
| `src/components/boards/Board.tsx`, `puzzles/PuzzleBoard.tsx`                 | Enseñar en el tablero las posiciones y flechas de Explicar, la clase de cada jugada y el final de la partida                                                          |
| `src/components/boards/BoardGame.tsx`                                        | Anotar cómo acaba la partida contra el motor                                                                                                                          |
| `src/components/puzzles/Puzzles.tsx`, `AddPuzzle.tsx`                        | Qué hacer sin base de ejercicios, elegirla al descargarla y botones bajo el tablero (ajuste en `atoms.ts`)                                                            |
| `src/utils/puzzles.ts`                                                       | Descargar la base de ejercicios y detectar si falla                                                                                                                   |
| `src/components/boards/EvalListener.tsx`                                     | La valoración de una amenaza no llega a la barra; la de la posición la calcula `coach/PositionScore.tsx`. Las flechas de amenaza, en rojo (`Board.tsx`, `atoms.ts`)   |
| `src/components/boards/EvalBar.tsx`                                          | Porcentaje de cada bando en lugar de peones                                                                                                                           |
| `src/components/settings/BoardSelect.tsx`, `src/chessground/Chessground.tsx` | Tablero pizarra                                                                                                                                                       |
| `src/components/settings/SettingsPage.tsx`, `src/routes/settings.tsx`        | Pestaña Recursos, y abrir Ajustes en ella                                                                                                                             |
| `src/translation/es-ES.json`, `en-US.json`, `i18next.config.ts`              | Textos propios, solo en los dos idiomas                                                                                                                               |
| `src/routeTree.gen.ts`                                                       | Generado: incluye las rutas `/games`, `/mistakes` y `/library`                                                                                                        |

Añadidos fuera de las carpetas propias: `AGENTS.md`, `CLAUDE.md`, `.github/workflows/coach.yml`, `.github/workflows/windows.yml`, `src/routes/games.tsx`, `src/routes/mistakes.tsx`, `src/routes/library.tsx`, `public/board/slate.svg` y `src-tauri/tauri.windows.conf.json`. También `scripts/publish-windows-release.ps1` y `scripts/openings-evidence.test.ts`. `tauri.windows.conf.json` da a L2Chess nombre y carpeta de datos propios y dirige el actualizador a este repositorio; el de En Croissant lo instalaría encima.

## Incorporar mejoras de En Croissant

Una vez al mes, en una rama aparte:

```bash
git remote add upstream https://github.com/franciscoBSalgueiro/en-croissant.git   # solo la primera vez
git fetch --no-tags upstream master
git merge upstream/master
```

Estas ramas se integran en `main` con un **merge commit**. Con squash o rebase se pierde la autoría y la siguiente fusión repite todos los conflictos. Después, actualiza la base indicada arriba.

`git diff --stat <base> HEAD` permite comprobar que la lista de archivos está completa.
