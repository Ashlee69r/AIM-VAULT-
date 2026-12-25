<#
.SYNOPSIS
  AIM VAULT — Build Native Windows Installer (.exe) & Portable Executable
.DESCRIPTION
  Builds the Vite production bundle and invokes electron-builder from desktop\electron
  to produce both an NSIS Windows Installer (.exe) and a single-file Portable .exe.
#>
$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $RepoRoot

Write-Host "[1/3] Building AIM VAULT production frontend bundle..." -ForegroundColor Cyan
npm run build

Write-Host "[2/3] Installing Electron desktop packager dependencies..." -ForegroundColor Cyan
Set-Location (Join-Path $RepoRoot "desktop\electron")
npm install

Write-Host "[3/3] Packaging Windows NSIS Installer (.exe) and Portable Executable..." -ForegroundColor Cyan
npm run dist:win

Write-Host "Build complete! Output binaries are located in desktop\electron\dist\" -ForegroundColor Green
