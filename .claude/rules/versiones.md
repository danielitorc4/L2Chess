---
paths:
  - ".github/workflows/**"
  - "scripts/**"
  - "docs/releases/**"
  - "src-tauri/tauri*.json"
  - "src/features/coach/updates/**"
---

# Versiones y actualizaciones

- Cada cambio en `main`, salvo los que solo tocan documentación, lanza el flujo `Windows`: compila, pasa las pruebas y publica en GitHub el siguiente parche: 1.1.0, 1.1.1, 1.1.2… Tarda unos 10 minutos; sin caché, hora y media.
- Para pasar a la 1.2, cambia `SERIES` en `windows.yml` y escribe sus novedades para el usuario en `docs/releases/1.2.0.md`. Los parches llevan la lista que genera GitHub. Cuándo se cambia de serie lo decide Daniel.
- En otra rama se lanza a mano, con «Run workflow»: deja el instalador como artefacto y no publica nada.
- La app consulta `latest.json` de la última versión al abrirse y cada hora. Si hay una nueva, aparecen el botón «Actualizar» y un punto azul en el menú Ayuda y en «Buscar actualizaciones».
- Las versiones van firmadas con el secreto `TAURI_PRIVATE_KEY` del repositorio. La clave pública está en `tauri.windows.conf.json`. Si se cambian, las apps ya instaladas rechazan las versiones nuevas y hay que reinstalar a mano.
- No uses `release.yml`: es el de En Croissant.
- También son nuestros `docs/releases/` y `scripts/next-windows-version.ps1`, que da el número de cada publicación.
