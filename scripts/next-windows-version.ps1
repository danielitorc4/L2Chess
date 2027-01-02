# Da la siguiente versión de una serie: 1.1.0 si es nueva; si no, un parche más.
param([Parameter(Mandatory)][string]$Series)
$ErrorActionPreference = 'Stop'

$tags = gh release list --exclude-drafts --limit 1000 --json tagName --jq '.[].tagName'
# Sin esta comprobación, un fallo de red volvería a empezar la serie.
if ($LASTEXITCODE -ne 0) { throw "gh release list failed ($LASTEXITCODE)" }

$patches = @($tags | Where-Object { $_ -match "^v$([regex]::Escape($Series))\.(\d+)$" } | ForEach-Object { [int]$Matches[1] })
$next = if ($patches.Count) { ($patches | Measure-Object -Maximum).Maximum + 1 } else { 0 }
"$Series.$next"
