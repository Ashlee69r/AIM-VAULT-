@echo off
setlocal EnableExtensions
title AIM VAULT - Windows Portable Workstation
cd /d "%~dp0"
if exist "..\package.json" cd /d "%~dp0.."

echo ==================================================================
echo   AIM VAULT - Windows Portable Forensic Audio Workstation (v1.2)
echo ==================================================================

set "NODE_BIN=node"
set "NPM_BIN=npm"
if exist "%CD%\node-portable\node.exe" (
  set "PATH=%CD%\node-portable;%PATH%"
  set "NODE_BIN=%CD%\node-portable\node.exe"
  set "NPM_BIN=%CD%\node-portable\npm.cmd"
  echo [OK] Using bundled portable Node.js runtime.
) else (
  where node >nul 2>&1
  if errorlevel 1 (
    echo [ERROR] Node.js v20+ was not found in PATH or .\node-portable\
    echo         Download Windows x64 ZIP from https://nodejs.org and extract to .\node-portable\
    pause
    exit /b 1
  )
)

if not exist ".env" if exist ".env.example" (
  copy /Y ".env.example" ".env" >nul
  echo [INFO] Created .env from .env.example. Edit .env to add GEMINI_API_KEY if desired.
)

if not exist "node_modules" (
  echo [STEP 1/3] Installing workstation dependencies...
  call "%NPM_BIN%" install
  if errorlevel 1 (
    echo [ERROR] npm install failed.
    pause
    exit /b 1
  )
)

if not exist "dist\index.html" (
  echo [STEP 2/3] Building production web workstation...
  call "%NPM_BIN%" run build
  if errorlevel 1 (
    echo [ERROR] Production build failed.
    pause
    exit /b 1
  )
)

set "NODE_ENV=production"
set "PORT=3000"
echo [STEP 3/3] Starting AIM VAULT on http://localhost:%PORT%
start "" "http://localhost:%PORT%"
call npx tsx server.ts
pause
