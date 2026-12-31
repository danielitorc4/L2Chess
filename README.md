# L2Chess

Aplicación de escritorio para estudiar ajedrez: analiza partidas y explica por qué una jugada es buena o mala.

L2Chess es una versión modificada de [En Croissant](https://github.com/franciscoBSalgueiro/en-croissant), creado por Francisco Salgueiro y sus colaboradores. El historial original se conserva en este repositorio. Las modificaciones empiezan el 31 de diciembre de 2026.

## Desarrollo

Requiere [Rust](https://rustup.rs), Node 24, [pnpm](https://pnpm.io/installation) y los [requisitos de Tauri](https://tauri.app/start/prerequisites/). En Windows, las herramientas de C++ de Visual Studio.

```bash
pnpm install
pnpm dev      # desarrollo
pnpm test     # pruebas de la interfaz
pnpm build    # ejecutable en src-tauri/target/release
```

La estructura, las reglas del código y la forma de incorporar mejoras de En Croissant están en [AGENTS.md](./AGENTS.md).

## Licencia

[GPL-3.0](./LICENSE), igual que En Croissant. Algunos juegos de piezas y el modelo de reconocimiento de imágenes tienen licencias propias, incluidas junto a sus archivos.
