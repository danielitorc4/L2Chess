# Medir la fase 0 en el PC de Daniel

Los tiempos y la memoria solo valen medidos ahí: Windows, Ryzen 7 9800X3D y RTX 3070 Ti de 8 GB. Una medición en la nube no cuenta como resultado.

1. En una carpeta vacía con 12 GB libres, junta `medir.ps1`, `phase0.exe` y `syzygy.zip` (las tablas de 3 y 4 piezas, comprimidas sin carpeta).
2. Deja la GPU libre: sin juegos ni otros programas que la usen.
3. Ejecuta `powershell -ExecutionPolicy Bypass -File medir.ps1 -Solo tactic-01` para una prueba corta y, si va bien, repite sin `-Solo`.

El script descarga una sola vez Stockfish 19, llama.cpp con CUDA y los dos modelos. Son 360 explicaciones y cada una carga la IA desde cero, que es el caso lento. Los resultados se guardan tras cada una.

`phase0.exe` se compila en Windows con `cargo build --release -p coach --example phase0`, o desde Linux añadiendo `--target x86_64-pc-windows-gnu`.

## Qué sale en `resultados`

- `report.md`: tiempos, memoria y cuántos textos escribió de verdad cada redactor. Comprueba que la columna «En GPU» está completa: si no, el modelo no cabía y se midió el procesador.
- `results.json`: todos los textos, con sus hechos. De ahí sale el porcentaje de aciertos: `python grade.py results.json` para los hechos y `review.py` para las frases, que revisa a ciegas otra persona o modelo.
