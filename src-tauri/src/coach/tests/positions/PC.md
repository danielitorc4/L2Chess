# Medir la fase 0 en el PC de Daniel

Los tiempos y la memoria solo valen medidos aquí: Windows, Ryzen 7 9800X3D y RTX 3070 Ti de 8 GB. Una medición en la nube no cuenta como resultado.

## Qué hace falta

Todo en una carpeta fuera del repositorio, por ejemplo `C:\L2Chess-fase0`. Ocupa unos 10 GB.

| Pieza | De dónde |
| --- | --- |
| Rust | https://rustup.rs, con las herramientas de C++ de Visual Studio |
| Stockfish 19 | https://github.com/official-stockfish/Stockfish/releases/tag/sf_19 |
| llama.cpp para Windows con CUDA, más el paquete de CUDA que indica | https://github.com/ggml-org/llama.cpp/releases |
| Qwen3.5-9B y Qwen3.5-4B en GGUF, cuantización `Q4_K_M` | https://huggingface.co/unsloth/Qwen3.5-9B-GGUF y https://huggingface.co/unsloth/Qwen3.5-4B-GGUF |
| Tablas Syzygy de 3 y 4 piezas | carpeta `data/syzygy/regular` de https://github.com/niklasf/python-chess |

## Ejecutarlo

Con la GPU libre: sin juegos ni otros programas que la usen. Desde `src-tauri`, en PowerShell:

```powershell
$f = "C:\L2Chess-fase0"
cargo run --release -p coach --example phase0 -- `
  --engine "$f\stockfish.exe" --syzygy "$f\syzygy" `
  --server "$f\llama\llama-server.exe" `
  --model "Qwen3.5-9B=$f\Qwen3.5-9B-Q4_K_M.gguf" `
  --model "Qwen3.5-4B=$f\Qwen3.5-4B-Q4_K_M.gguf" `
  --out "$f\resultados"
```

Son 360 explicaciones y cada una carga la IA desde cero, que es el caso lento. Se guarda tras cada una. Para una prueba corta, añade `--only tactic-01`.

## Qué sale

- `report.md`: tiempos, memoria y cuántos textos escribió de verdad cada redactor. Comprueba que la columna «En GPU» está completa: si no, el modelo no cabía y se midió el procesador.
- `results.json`: todos los textos, con sus hechos. De ahí sale el porcentaje de aciertos, con `python grade.py results.json` para los hechos y con la revisión que describe el `README.md` para las frases.
