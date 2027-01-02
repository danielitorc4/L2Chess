---
paths:
  - "src/features/coach/games/**"
  - "src/features/coach/Game*.tsx"
  - "src/features/coach/ReviewPicker.tsx"
  - "src/features/coach/BoardEnding*"
  - "src/features/coach/ending.ts"
  - "src/features/coach/resources.ts"
  - "src/features/coach/ResourceSettings.tsx"
  - "src-tauri/src/coach/review.rs"
  - "src-tauri/src/coach/highlight.rs"
  - "src-tauri/src/coach/engine.rs"
---

# Importar y analizar partidas

Todo sale de `src/features/coach/games/index.ts`. Al abrir la app se descargan las partidas nuevas, y se analizan las que el usuario ha marcado (`ReviewPicker.tsx`) y las que juegue después. Mientras no elija, 50: antes las de 10 minutos o más y las más recientes (`reviewInterest`, en `pace.ts`).

- Cada partida tiene una pasada rápida por todas las posiciones y otra profunda donde el usuario pudo fallar. Los umbrales están en `src-tauri/src/coach/review.rs`.
- Las jugadas brillantes y geniales las decide `src-tauri/src/coach/highlight.rs`, con las dos mejores jugadas de la posición. Chess.com no publica su criterio.
- Si el análisis añade algo que merezca repetir los guardados, sube `REVIEW_VERSION`: vuelven a la cola sin desaparecer mientras tanto.
- Las notas de cada partida (apertura, momento decisivo, tipo de error, fase y reloj) se deducen del análisis guardado en `notes.ts`; no se guardan aparte. `gameNotes` da los datos y `noteTexts`, las frases. Los fallos con menos del 10 % del reloj se cuentan aparte.
- Las repetidas se reconocen por `gameKey`. Si cambia su formato, los análisis guardados dejan de encontrarse.
- En las partidas por días, Chess.com anota en `%clk` el tiempo gastado, no el restante: se descarta.

## Final de la partida

`BoardEnding.tsx` anima el mate, el abandono, el tiempo agotado y las tablas al llegar a la última jugada, en cualquier tablero que use `Board`. Qué final es lo decide `ending.ts`.

- El mate, el ahogado y el material insuficiente se ven en la posición. Lo demás sale de la etiqueta PGN `Termination`; sin ella solo se dice quién ganó.
- Las bases de En Croissant no guardan `Termination`. Para las partidas importadas se pregunta a Lichess o a Chess.com al llegar a la última jugada (`games/termination.ts`).

## Recursos

Daniel elige hilos y memoria en Ajustes > Recursos (`resources.ts`). Valen para las partidas, Explicar y los ejercicios; el análisis en directo usa los de cada motor.

- Los tiempos de búsqueda se escriben para 4 hilos (`BASE_THREADS`) y `engine.rs` los ajusta en proporción. Así los hilos cambian lo que se tarda, pero no cuánto se analiza, y lo guardado sigue valiendo. No se compensa en ningún otro sitio.
- `reviewSpeedAtom` guarda la velocidad como si fueran 4 hilos; `useReviewSpeed` la da con los elegidos.
