# AIM VAULT — Windows 10/11 Portable Workstation Guide (v1.4.0)

Run AIM VAULT completely locally on Windows 10 or Windows 11 with zero cloud lock-in, full offline audio/MIDI/`.dawproject` forensics, C2PA v2.2 sealing, and portable backup archives.

## 1. Prerequisites (Portable or Standard Windows)
- **Node.js v20+ LTS** (either installed normally OR extracted from the official `node-v20.x.x-win-x64.zip` portable archive into a subfolder named `node-portable\` right next to `Start-AIM-Vault.bat`).
- Modern Chromium/Edge/Firefox browser (Web Audio API & Web Crypto API).

## 2. Folder Layout for a True USB / Portable Windows Folder
```text
AIM-VAULT-Portable\
├── Start-AIM-Vault.bat              <-- Double-click to launch on Windows
├── Start-AIM-Vault.ps1              <-- PowerShell launcher with --Port & --Rebuild
├── Build-Windows-Portable-Zip.ps1   <-- Creates a clean distributable .zip
├── .env                             <-- Optional: add GEMINI_API_KEY & Ed25519/S3 keys
├── node-portable\                   <-- Optional: extracted Node.js Windows x64 zip
├── server.ts
├── package.json
├── src\
├── dist\                            <-- Pre-built frontend bundle
├── desktop\                         <-- Electron, Tauri v2 & Watched-Folder Daemon (.wav/.flac/.mp3/.mid/.dawproject/.zip)
└── docs\
    ├── PRD_AIM_VAULT.md
    ├── DEVELOPER_GUIDE.md
    ├── PROVENANCE_STANDARDS_2026_GUIDE.md
    ├── VALUATION_AUD_GUIDE.md
    ├── API_KEYS_AND_SECRETS_GUIDE.md
    └── WINDOWS_PORTABLE_GUIDE.md
```

## 3. Quick Start (Double-Click Launch)
1. Copy the scripts from `portable\` in this ZIP into your AIM VAULT project root folder.
2. *(Optional)* Copy `.env.example` to `.env` and set `GEMINI_API_KEY` if you want live AI 4-Stem Calibration and AI Mastering Remediation. All core DSP, LUFS, 6-Bus Multi-Stem Forensic Isolation, MIDI/`.dawproject` Piano Roll, C2PA v2.2 sealing, DDEX ERN 4.3 XML, Signed Master PDF, AUD Valuation, and ZIP exports work **100% offline** even without an API key.
3. Double-click **`Start-AIM-Vault.bat`** (or right-click **`Start-AIM-Vault.ps1`** -> *Run with PowerShell*).
4. The launcher automatically detects `node-portable\node.exe`, installs dependencies if missing, builds `dist\`, starts Express on `http://localhost:3000`, and opens AIM VAULT in your browser.

## 4. Zero-Install Windows Watched-Folder Auto-Hashing Daemon
Monitor any DAW export folder for incoming `.wav`, `.flac`, `.aiff`, `.mp3`, `.mid`, `.midi`, `.smf`, `.dawproject`, and `.zip` sessions:
```powershell
.\desktop\Watch-StudioFolder.ps1 -WatchFolder "D:\StudioMasters\Dropzone" -SubmitToLocalServer
```

## 5. Packaging a Clean Portable Windows ZIP
Run from PowerShell inside your project root:
```powershell
.\portable\Build-Windows-Portable-Zip.ps1 -OutputPath ".\AIM-VAULT-Windows-Portable-v1.4.zip"
```
This automatically excludes `.env` (so private API keys are never leaked), `.git`, and temporary caches while including `dist\`, `server.ts`, `docs\`, `desktop\`, and the Windows launcher scripts.

## 6. Portable Backup & Migration Between Machines
- Inside AIM VAULT, click **Export Backup JSON** in the footer to export a SHA-256-signed JSON archive.
- On another Windows machine, open AIM VAULT and click **Restore Backup** — the app verifies the 64-character `manifestIntegritySha256` and audit chain before mounting records.
