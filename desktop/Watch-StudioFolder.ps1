<#
.SYNOPSIS
  AIM VAULT — Zero-Install Windows Watched-Folder Auto-Ingestion Daemon
.DESCRIPTION
  Monitors a local Windows mastering folder for new .wav/.flac/.aiff/.mp3 files,
  computes canonical SHA-256 digests immediately without modifying source bytes,
  writes append-only receipts to a local ledger JSON, and optionally submits batch
  jobs to a running local AIM VAULT server (http://127.0.0.1:3000/api/jobs/audio).
#>
param(
  [string]$WatchFolder = "$env:USERPROFILE\Documents\AIM_VAULT_Dropzone",
  [string]$ServerUrl = "http://127.0.0.1:3000",
  [switch]$SubmitToLocalServer
)

$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $WatchFolder | Out-Null
$LedgerPath = Join-Path $WatchFolder "_aim_vault_watched_ledger.jsonl"

Write-Host "============================================================" -ForegroundColor Cyan
Write-Host " AIM VAULT — Windows Watched-Folder Master Ingestion Daemon" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host " Watching : $WatchFolder" -ForegroundColor Green
Write-Host " Ledger   : $LedgerPath" -ForegroundColor Green
Write-Host " Press Ctrl+C to stop watching." -ForegroundColor Yellow

$watcher = New-Object System.IO.FileSystemWatcher
$watcher.Path = $WatchFolder
$watcher.IncludeSubdirectories = $false
$watcher.EnableRaisingEvents = $true

$allowedExt = @(".wav", ".flac", ".aif", ".aiff", ".mp3", ".mid", ".midi", ".smf", ".dawproject", ".zip")

$action = {
  $fullPath = $Event.SourceEventArgs.FullPath
  $name = $Event.SourceEventArgs.Name
  $ext = [System.IO.Path]::GetExtension($name).ToLowerInvariant()
  if ($allowedExt -notcontains $ext) { return }
  Start-Sleep -Milliseconds 500
  if (-not (Test-Path $fullPath)) { return }

  $item = Get-Item $fullPath
  $sha256 = (Get-FileHash -Path $fullPath -Algorithm SHA256).Hash.ToLowerInvariant()
  $record = [ordered]@{
    ingestedAt = (Get-Date).ToUniversalTime().ToString("o")
    filename   = $name
    fullPath   = $fullPath
    sizeBytes  = $item.Length
    sha256     = $sha256
    status     = "SEALED_LOCAL_LEDGER"
  }
  ($record | ConvertTo-Json -Compress) | Add-Content -Path $using:LedgerPath -Encoding UTF8
  Write-Host "[SEALED] $name | $($item.Length) bytes | SHA-256: $($sha256.Substring(0,16))..." -ForegroundColor Green

  if ($using:SubmitToLocalServer) {
    try {
      $body = @{
        albumOrBatchTitle = "Watched Folder Ingest: $name"
        artist            = $env:USERNAME
        pipelineMode      = "LONGFORM_ALBUM_SEAL"
        tracks            = @(@{ filename = $name; sizeBytes = $item.Length; sha256 = $sha256 })
      } | ConvertTo-Json -Depth 4
      Invoke-RestMethod -Method Post -Uri "$using:ServerUrl/api/jobs/audio" -ContentType "application/json" -Body $body | Out-Null
      Write-Host "  -> Submitted to local AIM VAULT batch queue ($using:ServerUrl)" -ForegroundColor Cyan
    } catch {
      Write-Warning "  -> Local server offline; record safely preserved in $using:LedgerPath"
    }
  }
}

Register-ObjectEvent $watcher "Created" -Action $action | Out-Null
while ($true) { Start-Sleep -Seconds 2 }
