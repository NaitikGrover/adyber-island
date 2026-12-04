import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('islandAPI', {
  setIgnoreMouseEvents: (ignore: boolean) => {
    ipcRenderer.send('island:set-ignore-mouse', ignore);
  },
  getThemes: () => ipcRenderer.invoke('island:get-themes'),
  getSettings: () => ipcRenderer.invoke('island:get-settings'),
  saveSettings: (settings: Record<string, unknown>) =>
    ipcRenderer.invoke('island:save-settings', settings),
  quit: () => ipcRenderer.send('island:quit'),
  sendMediaCommand: (cmd: string) => ipcRenderer.send('island:media-command', cmd),
  onCursorMove: (cb: (pos: { dx: number; dy: number }) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, pos: { dx: number; dy: number }) =>
      cb(pos);
    ipcRenderer.on('island:cursor-move', handler);
    return () => ipcRenderer.removeListener('island:cursor-move', handler);
  },
  onSystemState: (cb: (state: unknown) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, state: unknown) => cb(state);
    ipcRenderer.on('island:system-state', handler);
    return () => ipcRenderer.removeListener('island:system-state', handler);
  },
});
