/**
 * AIM VAULT — Hardened Native Windows Desktop Wrapper (Electron Main Process)
 *
 * - Runs with contextIsolation: true, nodeIntegration: false, sandbox: true.
 * - Spawns the embedded AIM VAULT Express backend on localhost:3000.
 * - Includes an automatic Watched-Folder Studio Master Ingestion daemon that hashes
 *   incoming .wav/.flac/.aiff/.mp3 files (SHA-256) and writes immutable local manifests
 *   into a local vault ledger directory (offline-first SQLite/JSON compatible).
 */

const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

const AUDIO_EXTENSIONS = new Set([
  '.wav',
  '.flac',
  '.aif',
  '.aiff',
  '.mp3',
  '.mid',
  '.midi',
  '.smf',
  '.dawproject',
  '.zip',
]);
const PORT = Number(process.env.PORT) || 3000;

let mainWindow = null;
let serverProcess = null;
let activeWatcher = null;
let watchedFolderPath = null;
const ingestedLedger = [];

function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', chunk => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

function getLocalLedgerFile() {
  const dir = path.join(app.getPath('userData'), 'aim-vault-local-ledger');
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, 'watched_folder_ledger.json');
}

function persistLocalLedger() {
  const file = getLocalLedgerFile();
  fs.writeFileSync(file, JSON.stringify({ updatedAt: new Date().toISOString(), entries: ingestedLedger }, null, 2), 'utf8');
}

async function ingestWatchedFile(folderDir, filename) {
  if (!filename) return;
  const ext = path.extname(filename).toLowerCase();
  if (!AUDIO_EXTENSIONS.has(ext)) return;

  const resolvedBase = path.resolve(folderDir);
  const fullPath = path.resolve(resolvedBase, filename);
  if (!fullPath.startsWith(resolvedBase + path.sep)) return;
  if (!fs.existsSync(fullPath)) return;

  const stat = fs.statSync(fullPath);
  if (!stat.isFile() || stat.size === 0) return;

  const sha256 = await sha256File(fullPath);
  const duplicate = ingestedLedger.some(e => e.sha256 === sha256 && e.fullPath === fullPath);
  if (duplicate) return;

  const entry = {
    ingestedAt: new Date().toISOString(),
    filename: path.basename(fullPath),
    fullPath,
    sizeBytes: stat.size,
    sha256,
    status: 'SEALED_LOCAL_LEDGER',
  };
  ingestedLedger.unshift(entry);
  persistLocalLedger();

  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('aim-vault:file-ingested', entry);
  }
}

function startWatchedFolder(folderDir) {
  if (activeWatcher) {
    activeWatcher.close();
    activeWatcher = null;
  }
  watchedFolderPath = path.resolve(folderDir);
  activeWatcher = fs.watch(watchedFolderPath, (_eventType, filename) => {
    if (typeof filename === 'string') {
      setTimeout(() => {
        ingestWatchedFile(watchedFolderPath, filename).catch(err =>
          console.error('[AIM Desktop Watcher]', err)
        );
      }, 450);
    }
  });
}

function startEmbeddedServer() {
  const appRoot = path.resolve(__dirname, '..', '..');
  const serverEntry = path.join(appRoot, 'server.ts');
  const tsxBin = path.join(appRoot, 'node_modules', '.bin', process.platform === 'win32' ? 'tsx.cmd' : 'tsx');

  serverProcess = spawn(tsxBin, [serverEntry], {
    cwd: appRoot,
    env: { ...process.env, NODE_ENV: 'production', PORT: String(PORT) },
    stdio: 'inherit',
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1100,
    minHeight: 720,
    backgroundColor: '#07090e',
    title: 'AIM VAULT — Desktop Forensic Workstation',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.loadURL(`http://127.0.0.1:${PORT}`);
}

ipcMain.handle('aim-vault:select-watch-folder', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Select Studio Masters Watch Folder',
    properties: ['openDirectory'],
  });
  if (res.canceled || res.filePaths.length === 0) return { watchedFolderPath };
  startWatchedFolder(res.filePaths[0]);
  return { watchedFolderPath };
});

ipcMain.handle('aim-vault:get-watcher-status', () => ({
  watchedFolderPath,
  ingestedCount: ingestedLedger.length,
  ledgerFile: getLocalLedgerFile(),
  recent: ingestedLedger.slice(0, 25),
}));

app.whenReady().then(() => {
  startEmbeddedServer();
  setTimeout(createWindow, 1200);
});

app.on('window-all-closed', () => {
  if (activeWatcher) activeWatcher.close();
  if (serverProcess) serverProcess.kill();
  if (process.platform !== 'darwin') app.quit();
});
