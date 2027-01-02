---
paths:
  - "src/{App.tsx,routeTree.gen.ts}"
  - "src/{components,state,routes,utils,chessground,hooks,styles}/**"
  - "src-tauri/src/*.rs"
  - "src-tauri/src/{db,engine}/**"
  - "src-tauri/Cargo.toml"
  - "i18next.config.ts"
  - ".oxfmtrc.json"
---

# Archivos de En Croissant modificados

Base: En Croissant 0.16.2, commit `2da2fc53` (20 de diciembre de 2026). Si esta lista crece, algo va mal.

- `README.md`: presentación propia, con la autoría original
- `.oxfmtrc.json`: no formatear `contract.ts`, que es generado
- `.oxlintrc.json`: reglas de estilo que no aportan en las pruebas de `coach`
- `.github/workflows/test.yml`: versiones de las acciones que ya usan Node 24
- `src-tauri/Cargo.toml`, `Cargo.lock`: workspace con el crate `coach`, y la app depende de él
- `src-tauri/src/opening.rs`: el nombre de una apertura no depende de los contadores de jugadas, para reconocerla por cualquier orden, y `list_openings` da la lista entera
- `src/components/common/OpeningName.tsx`, `panels/info/FenSearch.tsx`: enseñar y buscar las aperturas por su nombre en castellano
- `src-tauri/src/main.rs`: registro de los comandos de `coach` y apertura de `coach.db`
- `src/bindings/generated.ts`: generado; incluye los comandos de `coach`
- `src/App.tsx`: arranque de la importación y el análisis en segundo plano, envío de los textos dudosos pendientes, y tono de los botones. Sin telemetría no se carga PostHog. La búsqueda de versiones pasa a `coach/updates`
- `src/state/atoms.ts`: telemetría apagada por defecto: sus datos irían a En Croissant. Piezas Cburnett, tablero pizarra y coordenadas por defecto
- `src/components/Sidebar.tsx`, `Sidebar.module.css`, `src/routes/__root.tsx`: barra lateral con rótulos, el perfil en uso, las secciones Partidas, Errores, Repertorio y Biblioteca, y el botón «Actualizar»
- `src/components/common/AccountCards.tsx`, `home/Databases.tsx`: elegir el perfil en uso en Usuario
- `src/components/TopBar.tsx`: punto azul en los menús cuando hay una versión nueva
- `src/components/tabs/BoardsPage.tsx`, `boards/BoardAnalysis.tsx`: paneles Explicar y Apertura junto al tablero, y herramientas solo en modo experto
- `src/components/tabs/NewTabHome.tsx`, `NewTabHome.module.css`: últimas partidas y repaso pendiente en la página de inicio, a todo el ancho
- `src/components/boards/Board.tsx`, `puzzles/PuzzleBoard.tsx`: enseñar en el tablero las posiciones y flechas de Explicar, la clase de cada jugada y el final de la partida
- `src/components/boards/BoardGame.tsx`: anotar cómo acaba la partida contra el motor
- `src/components/puzzles/Puzzles.tsx`, `AddPuzzle.tsx`: qué hacer sin base de ejercicios, elegirla al descargarla y botones bajo el tablero (ajuste en `atoms.ts`)
- `src/utils/puzzles.ts`: descargar la base de ejercicios y detectar si falla
- `src/components/boards/EvalListener.tsx`: la valoración de una amenaza no llega a la barra; la de la posición la calcula `coach/PositionScore.tsx`. Las flechas de amenaza, en rojo (`Board.tsx`, `atoms.ts`)
- `src/components/boards/EvalBar.tsx`: porcentaje de cada bando en lugar de peones
- `src/components/settings/BoardSelect.tsx`, `src/chessground/Chessground.tsx`: tablero pizarra
- `src/components/settings/SettingsPage.tsx`, `src/routes/settings.tsx`: pestaña Recursos, y abrir Ajustes en ella
- `src/translation/es-ES.json`, `en-US.json`, `i18next.config.ts`: textos propios, solo en los dos idiomas
- `src/routeTree.gen.ts`: generado; incluye las rutas `/games`, `/mistakes`, `/repertoire` y `/library`

Añadidos fuera de las carpetas propias: `AGENTS.md`, `CLAUDE.md`, `.claude/rules/`, `.github/workflows/coach.yml`, `.github/workflows/windows.yml`, `.github/workflows/reports.yml`, `src/routes/games.tsx`, `src/routes/mistakes.tsx`, `src/routes/repertoire.tsx`, `src/routes/library.tsx`, `public/board/slate.svg`, `reports/` y `src-tauri/tauri.windows.conf.json`. También `scripts/publish-windows-release.ps1`, `scripts/openings-evidence.test.ts` y `scripts/docs.test.ts`. `tauri.windows.conf.json` da a L2Chess nombre y carpeta de datos propios y dirige el actualizador a este repositorio; el de En Croissant lo instalaría encima.

## Incorporar mejoras de En Croissant

Una vez al mes, en una rama aparte:

```bash
git remote add upstream https://github.com/franciscoBSalgueiro/en-croissant.git   # solo la primera vez
git fetch --no-tags upstream master
git merge upstream/master
```

Estas ramas se integran en `main` con un **merge commit**. Con squash o rebase se pierde la autoría y la siguiente fusión repite todos los conflictos. Después, actualiza la base indicada arriba.

`git diff --stat <base> HEAD` permite comprobar que la lista de archivos está completa.
