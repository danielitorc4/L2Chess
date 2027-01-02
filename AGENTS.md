# L2Chess: instrucciones para agentes

App de escritorio para estudiar ajedrez, para uso personal en Windows. Es un fork de En Croissant (Tauri 2, React, Rust; GPL-3.0). Lo propio es el botón Explicar y el estudio construido a su alrededor.

El plan de diseño manda: https://claude.ai/code/artifact/146443b1-5599-4258-af49-d03a393be438. No se empieza una fase sin aceptar la anterior. Fase actual: **3**, aperturas. Daniel ha pedido avanzar con ella aunque la 1 y la 2 siguen sin aceptar.

## Reglas

1. Lo nuevo vive en `src-tauri/src/coach` y `src/features/coach`. `src-tauri/src/coach_commands` solo conecta los dos.
2. Los archivos de En Croissant solo se tocan para menús, rutas, el botón y la configuración. Cada archivo tocado se anota en `.claude/rules/en-croissant.md`, en el mismo commit.
3. El motor y las reglas deciden; la IA solo redacta. Ningún texto afirma algo que no esté en la lista de hechos.
4. `coach` no depende de Tauri ni de los módulos de En Croissant. Quien lo use le pasa rutas y configuración.
5. Todo texto visible va en castellano (`es-ES`) y en inglés (`en-US`), con las claves de `src/translation`.
6. Nada de imágenes generadas por IA.
7. Cada tarea termina con una prueba automática. No se añaden dependencias ni abstracciones sin una necesidad presente.
8. Identificadores y mensajes de error en inglés; comentarios de lo propio en castellano, solo si explican un porqué.

## Guías por zona

Claude Code carga cada una sola al leer un archivo de su zona. Si no la ves, o vas a editar sin leer antes, ábrela tú. Las demás no hacen falta.

| Guía en `.claude/rules/` | Qué cubre                                                          |
| ------------------------ | ------------------------------------------------------------------ |
| `explicar.md`            | Crate `coach`, contrato de Explicar, comandos y `coach.db`         |
| `partidas.md`            | Importar y analizar partidas, final de la partida, hilos y memoria |
| `errores.md`             | Tendencias, notas de estilo, ejercicios y repasos                  |
| `aperturas.md`           | Vista Apertura, repertorio y huecos                                |
| `fichas.md`              | Fichas de aperturas: formato, controles y de dónde salen           |
| `reportes.md`            | Textos marcados como dudosos: envío, servicio y revisión           |
| `biblioteca.md`          | Catálogo de libros                                                 |
| `perfiles.md`            | Perfil en uso: qué depende de él y qué es común                    |
| `en-croissant.md`        | Archivos ajenos ya modificados y fusión mensual con En Croissant   |
| `versiones.md`           | Publicación, firma y botón «Actualizar»                            |

## Mapa de módulos

No hace falta leer todo: son unas 47.000 líneas ajenas. Busca aquí primero.

Propio:

- `src-tauri/src/coach/`: reglas (`rules/`), motor, redactor y verificador (`text/`), base de datos (`store/`).
- `src/features/coach/`: en la raíz, el panel Explicar, la página Partidas y los paneles de inicio. Aparte, `games/` (importar y analizar), `trends/` y `mistakes/` (sección Errores), `books/` (Biblioteca), `profiles/` (perfil en uso: las cuentas del usuario se piden ahí, no a `sessionsAtom`), `openings/` (vista Apertura; en `ideas/`, las fichas, y en `repertoire/`, la página Repertorio), `reports/` (textos dudosos) y `updates/` (botón «Actualizar»).
- `reports/`: servicio de Cloudflare que recibe los textos dudosos.

De En Croissant:

- `src-tauri/src/main.rs`: registro de comandos y eventos de Tauri, estado global.
- `src-tauri/src/engine/` y `src-tauri/src/chess.rs`: procesos UCI, análisis en directo y de partidas.
- `src-tauri/src/db/`: bases de partidas (DuckDB) y búsqueda por posición.
- `src-tauri/src/`: `game.rs` (partidas contra el motor), `opening.rs` (catálogo de aperturas), `pgn.rs` y `lexer.rs` (PGN), `puzzle.rs`, `vision.rs` (tablero desde imagen), `oauth.rs` (sesión de Lichess).
- `src/routes/`: páginas (TanStack Router).
- `src/state/`: `atoms.ts` (Jotai) y `store/tree.ts` (árbol de jugadas, Zustand).
- `src/components/boards/`: tablero, análisis y partida. `src/components/panels/`: paneles junto al tablero.
- `src/utils/score.ts`: evaluación a probabilidad de ganar; `coach` usa la misma curva.

Generados, no se editan ni se leen enteros: `src/bindings/generated.ts`, `src/routeTree.gen.ts` y `src/features/coach/contract.ts`.

## Comandos

En `src-tauri`:

- `cargo test -p coach`: pruebas de lo propio, en segundos y sin compilar la app. Con `UPDATE_CONTRACT=1` regenera `contract.ts`.
- `cargo run`: regenera `generated.ts` al arrancar, aunque no haya pantalla. En la nube necesita `libwebkit2gtk-4.1-dev` y un `aixchess.duckdb_extension` vacío en la raíz.

En la raíz:

- `pnpm test`: pruebas de la interfaz. Con una ruta detrás, solo esas.
- `pnpm lint:ci`: tipos, formato, estilo y traducciones.
- `pnpm dev` y `pnpm build`: arrancar o compilar la app; la primera vez tarda por DuckDB.

Cada cambio en `main` publica una versión para el usuario, salvo los que solo tocan archivos `.md`.

## Documentación

- Cada PR actualiza, en el mismo commit, lo que deja de ser cierto: la guía de su zona y, si cambia algo que el usuario ve o hace, el `README.md`.
- Aquí solo va lo que necesita cualquier tarea; este archivo se carga en todas. Lo de una zona va en su guía. Una zona nueva, en una guía nueva con sus `paths`.
- Se escribe lo que el código no dice: decisiones, trampas y porqués. Ni historial ni listas que se sacan con una búsqueda.
- `scripts/docs.test.ts` comprueba que las rutas citadas existen y que este archivo no crece.
