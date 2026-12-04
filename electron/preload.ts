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
  setSoftwareBrightness: (pct: number) =>
    ipcRenderer.send('island:set-software-brightness', pct),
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
  getClipboardHistory: () => ipcRenderer.invoke('island:get-clipboard'),
  copyClipboardItem: (id: string) => ipcRenderer.invoke('island:copy-clipboard-item', id),
  togglePinClipboardItem: (id: string) => ipcRenderer.invoke('island:toggle-pin-clipboard', id),
  deleteClipboardItem: (id: string) => ipcRenderer.invoke('island:delete-clipboard-item', id),
  clearClipboardHistory: () => ipcRenderer.invoke('island:clear-clipboard'),
  onClipboardCopied: (cb: (entry: unknown) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, entry: unknown) => cb(entry);
    ipcRenderer.on('island:clipboard-copied', handler);
    return () => ipcRenderer.removeListener('island:clipboard-copied', handler);
  },
  onClipboardUpdated: (cb: (items: unknown[]) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, items: unknown[]) => cb(items);
    ipcRenderer.on('island:clipboard-updated', handler);
    return () => ipcRenderer.removeListener('island:clipboard-updated', handler);
  },
});
