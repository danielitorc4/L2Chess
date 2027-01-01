# Publica el instalador y latest.json, que es lo que consulta el botón «Actualizar».
param([Parameter(Mandatory)][string]$Version)
$ErrorActionPreference = 'Stop'

$bundle = "$PSScriptRoot\..\src-tauri\target\release\bundle\nsis"
# La caché puede traer instaladores de compilaciones anteriores.
$installer = Get-Item "$bundle\*_${Version}_*-setup.exe"
if (@($installer).Count -ne 1) { throw "Expected one installer for $Version" }

$url = "https://github.com/$env:GITHUB_REPOSITORY/releases/download/v$Version/$($installer.Name)"
$latest = Join-Path $bundle 'latest.json'
@{
    version = $Version
    platforms = @{
        'windows-x86_64' = @{
            signature = (Get-Content "$($installer.FullName).sig" -Raw).Trim()
            url = $url
        }
    }
} | ConvertTo-Json -Depth 3 | Set-Content $latest

# gh sube los archivos a un borrador y solo lo publica cuando están todos.
gh release create "v$Version" $installer.FullName $latest --target $env:GITHUB_SHA --title "L2Chess $Version" --generate-notes
if ($LASTEXITCODE -ne 0) { throw "gh release create failed ($LASTEXITCODE)" }
