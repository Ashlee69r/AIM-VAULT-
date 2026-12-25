param(
  [int]$Port = 3000,
  [switch]$Rebuild,
  [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RootDir = if (Test-Path (Join-Path $ScriptDir "package.json")) { $ScriptDir } else { Split-Path -Parent $ScriptDir }
Set-Location $RootDir

$PortableNode = Join-Path $RootDir "node-portable"
if (Test-Path (Join-Path $PortableNode "node.exe")) {
  $env:PATH = "$PortableNode;$env:PATH"
  Write-Host "[OK] Using portable Node.js in $PortableNode" -ForegroundColor Green
}

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Error "Node.js v20+ is required. Install Node.js or extract node-win-x64.zip into .\node-portable\."
  exit 1
}

if (-not (Test-Path ".env") -and (Test-Path ".env.example")) {
  Copy-Item ".env.example" ".env"
  Write-Host "[INFO] Created .env from .env.example (optional GEMINI_API_KEY)." -ForegroundColor Yellow
}

if (-not (Test-Path "node_modules")) {
  Write-Host "[1/3] Installing dependencies..." -ForegroundColor Cyan
  npm install
}

if ($Rebuild -or -not (Test-Path "dist\index.html")) {
  Write-Host "[2/3] Building AIM VAULT production bundle..." -ForegroundColor Cyan
  npm run build
}

$env:NODE_ENV = "production"
$env:PORT = "$Port"
$Url = "http://localhost:$Port"
Write-Host "[3/3] Launching AIM VAULT at $Url ..." -ForegroundColor Green

if (-not $NoBrowser) {
  Start-Job -ScriptBlock {
    param($TargetUrl)
    for ($i = 0; $i -lt 30; $i++) {
      Start-Sleep -Milliseconds 400
      try {
        $res = Invoke-WebRequest -Uri "$TargetUrl/api/health" -UseBasicParsing -TimeoutSec 2
        if ($res.StatusCode -eq 200) { Start-Process $TargetUrl; break }
      } catch {}
    }
  } -ArgumentList $Url | Out-Null
}

npx tsx server.ts
