---
paths:
  - "src/features/coach/profiles/**"
  - "src/features/coach/games/{index,library,queue}.ts"
  - "src/features/coach/mistakes/useStudyQueue.ts"
  - "src-tauri/src/coach/store/study.rs"
  - "src/components/common/AccountCards.tsx"
---

# Perfiles

Un perfil son las cuentas que En Croissant agrupa bajo el mismo nombre de jugador. Se elige en la barra lateral o en Usuario, y todo sale de `src/features/coach/profiles`.

- Dependen del perfil en uso las partidas, su cola de análisis, los ejercicios y repasos, el repertorio, las tendencias, el inicio, el nivel de Explicar y «Mi nivel» de las aperturas. Lo demás es común. Lo que necesite las cuentas del usuario pide `activeProfileAtom`; `sessionsAtom` solo sirve para descargar y para la sesión de Lichess.
- `coach.db` no guarda perfiles; el repertorio elegido va por nombre de jugador. De quién es un análisis se deduce de su clave, que empieza por `blancas|negras|`, y del bando analizado: mover una cuenta a otro perfil se lleva sus análisis y repasos.
- Las partidas de un PGN que no son de ninguna cuenta salen en todos los perfiles.
- El repaso va por posición: si dos perfiles fallan en la misma, comparten su fecha.
- Los ajustes por perfil se crean con `atomPerProfile`, que los guarda por cuenta. Una página que conserve datos entre cargas lleva `key={useProfileKey()}`.
