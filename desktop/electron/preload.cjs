const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('aimVaultDesktop', {
  selectWatchFolder: () => ipcRenderer.invoke('aim-vault:select-watch-folder'),
  getWatcherStatus: () => ipcRenderer.invoke('aim-vault:get-watcher-status'),
  onFileIngested: callback => {
    const handler = (_event, entry) => callback(entry);
    ipcRenderer.on('aim-vault:file-ingested', handler);
    return () => ipcRenderer.removeListener('aim-vault:file-ingested', handler);
  },
});
