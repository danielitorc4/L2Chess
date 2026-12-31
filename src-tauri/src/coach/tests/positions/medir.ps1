# Mide la fase 0 en este PC: descarga lo que falte y explica las 60 posiciones.
#   powershell -ExecutionPolicy Bypass -File medir.ps1 [-Solo tactic-01]
# Espera junto a este archivo phase0.exe y syzygy.zip. Todo queda en esta carpeta.
param([string]$Solo = "")
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

function Get-Archivo($url, $destino) {
    if (Test-Path $destino) { return }
    Write-Host "Descargando $destino"
    # Con otro nombre hasta terminar: una descarga cortada se reanuda y nunca
    # se confunde con una completa.
    curl.exe -L --fail --retry 3 -C - -o "$destino.parte" $url
    if ($LASTEXITCODE -ne 0) { throw "No se pudo descargar $url" }
    Move-Item "$destino.parte" $destino
}
function Expand-EnCarpeta($zip, $carpeta) {
    if (-not (Test-Path $carpeta)) { Expand-Archive $zip $carpeta }
}

$llama = "https://github.com/ggml-org/llama.cpp/releases/download/b12939"
Get-Archivo "https://github.com/official-stockfish/Stockfish/releases/download/sf_19/stockfish-windows-x86-64-universal.zip" "stockfish.zip"
Get-Archivo "$llama/llama-b12939-bin-win-cuda-12.4-x64.zip" "llama.zip"
Get-Archivo "$llama/cudart-llama-bin-win-cuda-12.4-x64.zip" "cudart.zip"
foreach ($m in "9B", "4B") {
    Get-Archivo "https://huggingface.co/unsloth/Qwen3.5-$m-GGUF/resolve/main/Qwen3.5-$m-Q4_K_M.gguf" "Qwen3.5-$m-Q4_K_M.gguf"
}
Expand-EnCarpeta "stockfish.zip" "stockfish"
Expand-EnCarpeta "syzygy.zip" "syzygy"
if (-not (Test-Path "llama")) {
    Expand-Archive "llama.zip" "llama"
    Expand-Archive "cudart.zip" "llama" -Force
}
$motor = (Get-ChildItem stockfish -Recurse -Filter "stockfish*.exe" | Select-Object -First 1).FullName
$servidor = (Get-ChildItem llama -Recurse -Filter "llama-server.exe" | Select-Object -First 1).FullName
if (-not $motor -or -not $servidor) { throw "Falta stockfish o llama-server en las descargas" }

$filtro = if ($Solo) { @("--only", $Solo) } else { @() }
& .\phase0.exe --engine $motor --syzygy syzygy --server $servidor `
    --model "Qwen3.5-9B=Qwen3.5-9B-Q4_K_M.gguf" --model "Qwen3.5-4B=Qwen3.5-4B-Q4_K_M.gguf" `
    --out resultados @filtro
if ($LASTEXITCODE -ne 0) { throw "La prueba ha fallado" }
Get-Content resultados\report.md -Encoding UTF8
