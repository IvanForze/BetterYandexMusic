import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('bymInstaller', {
  getStatus: () => ipcRenderer.invoke('installer:status'),
  install: () => ipcRenderer.invoke('installer:install'),
  uninstall: () => ipcRenderer.invoke('installer:uninstall'),
  openUrl: (url: string) => ipcRenderer.invoke('installer:open-url', url),
  close: () => ipcRenderer.send('installer:close'),
  onLog: (callback: (message: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, message: string) => callback(message);
    ipcRenderer.on('installer:log', listener);
    return () => {
      ipcRenderer.removeListener('installer:log', listener);
    };
  },
});
