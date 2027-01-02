---
paths:
  - "src/features/coach/openings/**"
  - "src-tauri/src/coach/store/opening.rs"
  - "src-tauri/src/coach/store/repertoire.rs"
  - "src-tauri/src/coach/opening.rs"
---

# Aperturas

En las pestañas de análisis, `StudyPanel.tsx` reparte el sitio de Explicar en dos vistas: «Explicar» y «Apertura». Jugando o con ejercicios no aparece.

- `stats.ts` decide de dónde salen las partidas: lo guardado hace menos de 30 días, Lichess, lo guardado más antiguo y, por último, la base local con los mismos filtros. Lichess exige sesión iniciada. Si no se enseña lo que se pidió, la vista lo dice.
- Lo descargado va a la tabla `explorer_cache`, por fuente, filtros y posición sin contadores: el orden de las jugadas no importa. Si cambia el formato de la clave, lo guardado deja de encontrarse.
- «Mi nivel» es la puntuación de Lichess o, sin ella, el nivel elegido en Explicar. La base local no distingue ritmos, y «maestros» son en ella los de 2400 o más.
- La descarga y la búsqueda local son las de En Croissant (`utils/lichess/api.tsx`, `utils/db.ts`). Su pestaña Base de datos sigue en el modo experto, con las partidas y más filtros.
- `scores.ts` lanza un solo motor a la vez y las valoraciones no se guardan. Se enseñan desde las blancas, como en el resto de la app.

## Nombres en castellano

El catálogo de `src-tauri/data` solo trae los nombres en inglés y no se modifica. En inglés se guardan en `coach.db` y se agrupan en las tendencias: se traducen solo al enseñarlos, con `useOpeningName` (`openings/names/`). Un nombre del catálogo nunca se enseña sin pasar por ahí.

- No hay una lista de nombres traducidos: `names.ts` los compone con las piezas de `es.json`, que son adjetivos y complementos (`words`) y las frases que no siguen la regla (`phrases`). Los nombres propios se quedan como están.
- Las mayúsculas siguen las de las fichas: «Defensa Siciliana: variante del Cambio».
- Si la fusión mensual trae nombres nuevos, `names.test.ts` avisa de las palabras inglesas más comunes que queden sin traducir. Las raras hay que mirarlas a mano.

## Repertorio y huecos

La página Repertorio (`openings/repertoire/`) no pide al usuario que escriba su repertorio: lo deduce de sus partidas, y lo que elige en la página manda sobre lo jugado.

- Una respuesta se da por sabida si se ha jugado en el equivalente a dos partidas de 10 minutos y es habitual en la posición. Puede haber varias: variar entre jugadas conocidas no es un hueco. Si algún análisis la da por error, sí lo es. Los números están en `gaps.ts` y los pesos, en `gameWeight`.
- `findGaps` avanza media jugada a la vez por todas las líneas, para juntar las que llegan a la misma posición por otro orden. Tras un hueco no sigue: hasta que no haya respuesta, no se sabe qué viene después.
- Las respuestas del rival son las de su nivel en Lichess y, donde faltan, las de sus propias partidas. No se usa la base local: no distingue ritmos, y aquí se consultan decenas de posiciones seguidas.
- `proposals.ts` propone hasta tres jugadas: la del motor, la de los maestros y la que deja un esquema de peones y pieza que ya ha tenido. Ninguna pierde más que una imprecisión respecto a la mejor.
- Lo elegido va a la tabla `repertoire`, con una fila por cada nombre del perfil. En la cola de repaso su clave es la posición y la jugada: al elegir otra, el repaso empieza de cero. Ahí solo vale la jugada elegida.
