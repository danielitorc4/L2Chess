---
paths:
  - "src/features/coach/openings/ideas/**"
  - "scripts/openings-evidence.test.ts"
---

# Fichas de aperturas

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
