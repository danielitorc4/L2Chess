---
paths:
  - "src/features/coach/trends/**"
  - "src/features/coach/mistakes/**"
  - "src/features/coach/games/pace.ts"
  - "src-tauri/src/coach/store/study*"
  - "src-tauri/src/coach/exercise.rs"
---

# Tendencias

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

- La cola está en `store/study.rs`. De los fallos, pasan a ejercicio los errores graves y los errores repetidos en la misma posición, sin contar los contadores de jugadas del FEN. Cada partida pesa según su tiempo (`games/pace.ts`): van primero los de partidas de 10 minutos o más, y un error grave suelto en una de un minuto no entra.
- `study_item` solo guarda lo ya practicado, con una clase (`kind`): los fallos y las respuestas del repertorio comparten cola, y los finales la usarán. Los errores sin practicar se deducen de `mistake`, y `study_log` es el historial.
- Entran 10 nuevos al día como máximo, a medias entre errores y repertorio si hay de los dos, y ninguno el día en que hay repasos atrasados, aunque se pongan al día.
- La fecha la calcula la interfaz con `ts-fsrs` (`mistakes/schedule.ts`), por días enteros. Solo cuenta la primera respuesta.
- En los errores vale cualquier jugada a menos de 3 puntos de la mejor. Si no está en las líneas guardadas, `exercise.rs` la analiza el mismo tiempo que ellas; si cambia el de `review.rs`, cambia también ese.
