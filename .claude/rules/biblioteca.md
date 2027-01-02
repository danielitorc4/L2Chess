---
paths:
  - "src/features/coach/books/**"
  - "src-tauri/src/coach/store/reading.rs"
---

# Biblioteca

El catálogo es `src/features/coach/books/catalog.ts`: viene con la app y solo tiene referencias, nunca contenido. En `coach.db`, la tabla `reading` guarda lo que anota el usuario, enlazado por el `id` del libro, que no se cambia nunca.

- Ningún libro entra de memoria. Cada edición lleva en `source` la página de la editorial o librería donde se comprobó, y cada título de GM o MI, la ficha de la FIDE. La FIDE retira las fichas de los fallecidos: en ese caso vale una federación.
- El catálogo es amplio a propósito: Daniel quiere saber qué libros existen. Caben los agotados, los autores sin título (`title: null`) y los divulgadores actuales, como Levy Rozman. Lo que no cabe es un dato sin comprobar.
- Cada mes, una tarea programada busca libros y autores nuevos y los propone en un PR.
- `source` es también el enlace que abre la app: tiene que ser una tienda o editorial de Europa, mejor si es española. La lista admitida está en `catalog.test.ts`.
- Los temas (`Topic`) sirven para sugerir lecturas según los fallos; `opening`, para enlazar con las fichas de aperturas de la fase 3.
- El aviso de antigüedad cuenta desde la edición más antigua: una traducción reciente no pone al día la teoría.
