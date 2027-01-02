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

# Las versiones importantes llevan su lista de cambios escrita; las demás, la de GitHub.
$written = "$PSScriptRoot\..\docs\releases\$Version.md"
$notes = @(if (Test-Path $written) { '--notes-file', $written } else { '--generate-notes' })

# gh sube los archivos a un borrador y solo lo publica cuando están todos.
gh release create "v$Version" $installer.FullName $latest --target $env:GITHUB_SHA --title "L2Chess $Version" @notes
if ($LASTEXITCODE -ne 0) { throw "gh release create failed ($LASTEXITCODE)" }
