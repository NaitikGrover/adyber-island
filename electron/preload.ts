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
  startScreenshot: () => ipcRenderer.send('island:start-screenshot'),
  startQrScan: () => ipcRenderer.send('island:start-qr-scan'),
  sendSnipComplete: (rect: { x: number; y: number; width: number; height: number }) =>
    ipcRenderer.send('island:snip-complete', rect),
  sendSnipCancel: () => ipcRenderer.send('island:snip-cancel'),
  onScreenshotSaved: (cb: (payload: { filePath: string; dataUrl: string }) => void) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      payload: { filePath: string; dataUrl: string }
    ) => cb(payload);
    ipcRenderer.on('island:screenshot-saved', handler);
    return () => ipcRenderer.removeListener('island:screenshot-saved', handler);
  },
  openCaptureFolder: (filePath: string) =>
    ipcRenderer.send('island:open-capture-folder', filePath),
  openImageEditor: (payload: { filePath: string; dataUrl: string }) =>
    ipcRenderer.send('island:open-image-editor', payload),
  getEditorImage: () => ipcRenderer.invoke('island:get-editor-image'),
  onEditorLoad: (cb: (payload: { filePath: string; dataUrl: string }) => void) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      payload: { filePath: string; dataUrl: string }
    ) => cb(payload);
    ipcRenderer.on('island:editor-load', handler);
    return () => ipcRenderer.removeListener('island:editor-load', handler);
  },
  editorCopyImage: (dataUrl: string) => ipcRenderer.invoke('island:editor-copy-image', dataUrl),
  editorSaveImage: (dataUrl: string, filePath: string) =>
    ipcRenderer.invoke('island:editor-save-image', dataUrl, filePath),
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
