---
paths:
  - "src/features/coach/openings/**"
  - "src-tauri/src/coach/store/opening.rs"
  - "src-tauri/src/coach/opening.rs"
---

# Aperturas

En las pestañas de análisis, `StudyPanel.tsx` reparte el sitio de Explicar en dos vistas: «Explicar» y «Apertura». Jugando o con ejercicios no aparece.

- `stats.ts` decide de dónde salen las partidas: lo guardado hace menos de 30 días, Lichess, lo guardado más antiguo y, por último, la base local con los mismos filtros. Lichess exige sesión iniciada. Si no se enseña lo que se pidió, la vista lo dice.
- Lo descargado va a la tabla `explorer_cache`, por fuente, filtros y posición sin contadores: el orden de las jugadas no importa. Si cambia el formato de la clave, lo guardado deja de encontrarse.
- «Mi nivel» es la puntuación de Lichess o, sin ella, el nivel elegido en Explicar. La base local no distingue ritmos, y «maestros» son en ella los de 2400 o más.
- La descarga y la búsqueda local son las de En Croissant (`utils/lichess/api.tsx`, `utils/db.ts`). Su pestaña Base de datos sigue en el modo experto, con las partidas y más filtros.
- `scores.ts` lanza un solo motor a la vez y las valoraciones no se guardan. Se enseñan desde las blancas, como en el resto de la app.
