param(
  [string]$OutputPath = ".\AIM-VAULT-Windows-Portable-v1.2.zip"
)

$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RootDir = if (Test-Path (Join-Path $ScriptDir "package.json")) { $ScriptDir } else { Split-Path -Parent $ScriptDir }
Set-Location $RootDir

Write-Host "[1/3] Compiling fresh production dist/ bundle..." -ForegroundColor Cyan
npm run build

$Stage = Join-Path ([System.IO.Path]::GetTempPath()) ("aim-vault-portable-" + [System.Guid]::NewGuid().ToString("N").Substring(0,8))
New-Item -ItemType Directory -Path $Stage | Out-Null

$IncludeItems = @("package.json", "tsconfig.json", "vite.config.ts", "index.html", "metadata.json", "server.ts", ".env.example", "src", "dist", "docs", "portable")
Write-Host "[2/3] Staging clean portable files (excluding .env secrets and caches)..." -ForegroundColor Cyan
foreach ($item in $IncludeItems) {
  $srcPath = Join-Path $RootDir $item
  if (Test-Path $srcPath) {
    Copy-Item -Path $srcPath -Destination (Join-Path $Stage $item) -Recurse -Force
  }
}

# Place Start-AIM-Vault.bat at archive root for one-click launch
if (Test-Path (Join-Path $Stage "portable\Start-AIM-Vault.bat")) {
  Copy-Item (Join-Path $Stage "portable\Start-AIM-Vault.bat") (Join-Path $Stage "Start-AIM-Vault.bat") -Force
}

if (Test-Path $OutputPath) { Remove-Item $OutputPath -Force }
Write-Host "[3/3] Creating ZIP archive at $OutputPath ..." -ForegroundColor Green
Compress-Archive -Path (Join-Path $Stage "*") -DestinationPath $OutputPath -CompressionLevel Optimal
Remove-Item -Path $Stage -Recurse -Force
Write-Host "[DONE] Windows Portable ZIP ready: $OutputPath" -ForegroundColor Green
