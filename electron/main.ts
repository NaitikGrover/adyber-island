import { app, BrowserWindow, clipboard, ClipboardItem, ipcMain, nativeImage, screen } from 'electron';
import { spawn, type ChildProcessWithoutNullStreams } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

export interface IslandTheme {
  id: string;
  name: string;
  author?: string;
  version?: string;
  description?: string;
  tokens: {
    surfaceBg: string;
    surfaceBorder: string;
    surfaceShadow: string;
    surfaceGlow: string;
    textPrimary: string;
    textSecondary: string;
    accent: string;
    pillRadius: string;
    expandedRadius: string;
    closedWidth: string;
    closedHeight: string;
    expandedWidth: string;
    expandedHeight: string;
    backdropBlur: string;
  };
}

export interface IslandSettings {
  activeThemeId: string;
  triggerMode: 'hover' | 'click';
}

const OVERLAY_WIDTH = 640;
const OVERLAY_HEIGHT = 380;

export interface ClipboardEntry {
  id: string;
  kind: 'text' | 'image' | 'files';
  preview: string;
  text?: string;
  imageDataUrl?: string;
  files?: string[];
  pinned: boolean;
  createdAt: number;
  signature: string;
}

const MAX_CLIPBOARD_ITEMS = 50;
let clipboardHistory: ClipboardEntry[] = [];
let lastSeenSignature = '';
let ignoreNextSignature = '';

function getClipboardHistoryPath(): string {
  return path.join(app.getPath('userData'), 'clipboard-history.json');
}

function loadClipboardHistory(): void {
  try {
    const raw = fs.readFileSync(getClipboardHistoryPath(), 'utf-8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      clipboardHistory = parsed;
    }
  } catch {
    clipboardHistory = [];
  }
}

function saveClipboardHistory(): void {
  try {
    const dir = path.dirname(getClipboardHistoryPath());
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    // Only pinned items persist across app/computer restarts
    const pinnedOnly = clipboardHistory.filter((entry) => entry.pinned);
    fs.writeFileSync(getClipboardHistoryPath(), JSON.stringify(pinnedOnly), 'utf-8');
  } catch {
    // Ignore write errors
  }
}

function parseDropFilesBuffer(buf: Buffer): string[] {
  if (buf.length > 20) {
    const offset = buf.readUInt32LE(0);
    const isWide = buf.readUInt32LE(16) === 1;
    if (offset < buf.length) {
      const slice = buf.subarray(offset);
      const decoded = isWide ? slice.toString('utf16le') : slice.toString('latin1');
      const paths = decoded
        .split('\0')
        .map((s: string) => s.trim())
        .filter((s: string) => s.length > 0);
      if (paths.length > 0) return paths;
    }
  }
  return [];
}

async function readCurrentClipboardSnapshot(): Promise<Omit<
  ClipboardEntry,
  'id' | 'pinned' | 'createdAt'
> | null> {
  try {
    const items = await clipboard.read();
    for (const item of items) {
      // 1. Files (CF_HDROP / FileNameW / text/uri-list)
      const hdropType = item.types.find((t) => t.includes('CF_HDROP'));
      if (hdropType) {
        const blob = (await item.getType(hdropType)) as Blob;
        const buf = Buffer.from(await blob.arrayBuffer());
        const files = parseDropFilesBuffer(buf);
        if (files.length > 0) {
          const first = path.basename(files[0]);
          const preview = files.length === 1 ? first : `${first} (+${files.length - 1} more)`;
          return {
            kind: 'files',
            preview,
            files,
            signature: `files:${files.join('|')}`,
          };
        }
      }

      const fileNameType = item.types.find((t) => t.includes('FileNameW'));
      if (fileNameType) {
        const blob = (await item.getType(fileNameType)) as Blob;
        const buf = Buffer.from(await blob.arrayBuffer());
        const filePath = buf.toString('utf16le').replace(/\0+$/, '').trim();
        if (filePath.length > 0) {
          return {
            kind: 'files',
            preview: path.basename(filePath),
            files: [filePath],
            signature: `files:${filePath}`,
          };
        }
      }

      const uriListType = item.types.find((t) => t === 'text/uri-list');
      if (uriListType) {
        const blob = (await item.getType(uriListType)) as Blob;
        const raw = await blob.text();
        const files = raw
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l.length > 0 && !l.startsWith('#'))
          .map((u) => (u.startsWith('file:///') ? decodeURIComponent(u.slice(8)).replace(/\//g, '\\') : u));
        if (files.length > 0) {
          const first = path.basename(files[0]);
          const preview = files.length === 1 ? first : `${first} (+${files.length - 1} more)`;
          return {
            kind: 'files',
            preview,
            files,
            signature: `files:${files.join('|')}`,
          };
        }
      }

      // 2. Images
      const imgType = item.types.find((t) => t === 'image/png' || t === 'image/jpeg');
      if (imgType) {
        const blob = (await item.getType(imgType)) as Blob;
        const buf = Buffer.from(await blob.arrayBuffer());
        if (buf.length > 0) {
          const img = nativeImage.createFromBuffer(buf);
          const size = img.getSize();
          const dataUrl = `data:${imgType};base64,${buf.toString('base64')}`;
          const sigSample = buf.subarray(0, Math.min(256, buf.length)).toString('base64');
          return {
            kind: 'image',
            preview: size.width > 0 ? `Image (${size.width}×${size.height})` : 'Copied Image',
            imageDataUrl: dataUrl,
            signature: `image:${size.width}x${size.height}:${buf.length}:${sigSample}`,
          };
        }
      }
    }

    // 3. Plain text
    const text = await clipboard.readText();
    if (text && text.trim().length > 0) {
      const clean = text.trim();
      const preview = clean.length > 90 ? `${clean.slice(0, 90)}…` : clean;
      return {
        kind: 'text',
        preview,
        text,
        signature: `text:${text}`,
      };
    }
  } catch {
    // Ignore transient clipboard lock errors on Windows
  }

  return null;
}

function startClipboardWatcher(): void {
  loadClipboardHistory();
  let polling = false;

  void readCurrentClipboardSnapshot().then((initial) => {
    if (initial) {
      lastSeenSignature = initial.signature;
    }
  });

  setInterval(async () => {
    if (polling) return;
    polling = true;
    try {
      const snap = await readCurrentClipboardSnapshot();
      if (!snap) return;
      if (snap.signature === lastSeenSignature) return;
      lastSeenSignature = snap.signature;

      if (snap.signature === ignoreNextSignature) {
        ignoreNextSignature = '';
        return;
      }

      const existingIdx = clipboardHistory.findIndex((item) => item.signature === snap.signature);
      let entry: ClipboardEntry;
      if (existingIdx !== -1) {
        const existing = clipboardHistory.splice(existingIdx, 1)[0];
        entry = { ...existing, createdAt: Date.now() };
      } else {
        entry = {
          ...snap,
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          pinned: false,
          createdAt: Date.now(),
        };
      }

      clipboardHistory.unshift(entry);
      const pinned = clipboardHistory.filter((i) => i.pinned);
      const unpinned = clipboardHistory.filter((i) => !i.pinned).slice(0, MAX_CLIPBOARD_ITEMS);
      clipboardHistory = [...pinned, ...unpinned].sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.createdAt - a.createdAt;
      });

      saveClipboardHistory();

      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('island:clipboard-copied', entry);
        mainWindow.webContents.send('island:clipboard-updated', clipboardHistory);
      }
    } finally {
      polling = false;
    }
  }, 450);
}
let mainWindow: BrowserWindow | null = null;
let dimmerWindow: BrowserWindow | null = null;
let softwareBrightnessPct = 100;
let bridgeProcess: ChildProcessWithoutNullStreams | null = null;

function applySoftwareBrightness(pct: number): void {
  softwareBrightnessPct = Math.max(15, Math.min(100, Math.round(pct)));
  const opacity = ((100 - softwareBrightnessPct) / 85) * 0.72;

  if (opacity <= 0.01) {
    if (dimmerWindow && !dimmerWindow.isDestroyed()) {
      dimmerWindow.hide();
    }
    return;
  }

  if (!dimmerWindow || dimmerWindow.isDestroyed()) {
    const primary = screen.getPrimaryDisplay();
    dimmerWindow = new BrowserWindow({
      x: primary.bounds.x,
      y: primary.bounds.y,
      width: primary.bounds.width,
      height: primary.bounds.height,
      frame: false,
      transparent: false,
      backgroundColor: '#000000',
      alwaysOnTop: true,
      skipTaskbar: true,
      resizable: false,
      movable: false,
      focusable: false,
      hasShadow: false,
    });
    dimmerWindow.setIgnoreMouseEvents(true, { forward: true });
    dimmerWindow.setAlwaysOnTop(true, 'screen-saver');
    dimmerWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    dimmerWindow.loadURL('data:text/html,<html><body style="margin:0;background:#000"></body></html>');
  }

  dimmerWindow.setOpacity(opacity);
  if (!dimmerWindow.isVisible()) {
    dimmerWindow.showInactive();
  }
  // Keep Adyber Island above the dimmer overlay
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setAlwaysOnTop(true, 'screen-saver', 1);
    mainWindow.moveTop();
  }
}

function readCpuUsage(): () => number {
  let prev = os.cpus().map((c) => ({ ...c.times }));
  return () => {
    const curr = os.cpus().map((c) => ({ ...c.times }));
    let idleDiff = 0;
    let totalDiff = 0;
    for (let i = 0; i < curr.length; i++) {
      const p = prev[i];
      const c = curr[i];
      if (!p || !c) continue;
      const pTotal = p.user + p.nice + p.sys + p.idle + p.irq;
      const cTotal = c.user + c.nice + c.sys + c.idle + c.irq;
      idleDiff += c.idle - p.idle;
      totalDiff += cTotal - pTotal;
    }
    prev = curr;
    if (totalDiff <= 0) return 0;
    return Math.round(((totalDiff - idleDiff) / totalDiff) * 100);
  };
}

function startWindowsBridge(): void {
  const scriptPath = path.resolve(__dirname, '..', 'electron', 'windows-bridge.ps1');
  if (!fs.existsSync(scriptPath)) return;

  const getCpuPct = readCpuUsage();
  let latestBridgeData: {
    gpuPct: number;
    netDownBps: number;
    netUpBps: number;
    volumePct: number;
    brightnessPct: number;
    wifiSsid: string;
    wifiEnabled: boolean;
    bluetoothCount: number;
    bluetoothEnabled: boolean;
    airplaneMode: boolean;
    hotspotEnabled: boolean;
    battery: { hasBattery: boolean; pct: number; charging: boolean };
    media: unknown;
  } = {
    gpuPct: 0,
    netDownBps: 0,
    netUpBps: 0,
    volumePct: 50,
    brightnessPct: -1,
    wifiSsid: '',
    wifiEnabled: false,
    bluetoothCount: 0,
    bluetoothEnabled: false,
    airplaneMode: false,
    hotspotEnabled: false,
    battery: { hasBattery: false, pct: 100, charging: true },
    media: null,
  };

  let latestWeather: { tempC: number; code: number } | null = null;
  const refreshWeather = async () => {
    try {
      const geoRes = await fetch('https://ipapi.co/json/');
      if (!geoRes.ok) return;
      const geo = (await geoRes.json()) as { latitude?: number; longitude?: number };
      if (typeof geo.latitude !== 'number' || typeof geo.longitude !== 'number') return;
      const wRes = await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${geo.latitude}&longitude=${geo.longitude}&current_weather=true`
      );
      if (!wRes.ok) return;
      const wJson = (await wRes.json()) as {
        current_weather?: { temperature?: number; weathercode?: number };
      };
      if (typeof wJson.current_weather?.temperature === 'number') {
        latestWeather = {
          tempC: Math.round(wJson.current_weather.temperature),
          code: wJson.current_weather.weathercode ?? 0,
        };
      }
    } catch {
      // Ignore offline/network errors
    }
  };
  void refreshWeather();
  const weatherTimer = setInterval(() => void refreshWeather(), 15 * 60 * 1000);

  bridgeProcess = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
    { windowsHide: true }
  );

  let buffer = '';
  bridgeProcess.stdout.on('data', (chunk: Buffer) => {
    buffer += chunk.toString('utf8');
    let idx = buffer.indexOf('\n');
    while (idx !== -1) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (line) {
        try {
          latestBridgeData = JSON.parse(line);
        } catch {
          // Ignore partial/malformed lines
        }
      }
      idx = buffer.indexOf('\n');
    }
  });

  const telemetryTimer = setInterval(() => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const totalMem = os.totalmem();
    const usedMem = totalMem - os.freemem();
    const ramPct = totalMem > 0 ? Math.round((usedMem / totalMem) * 100) : 0;

    mainWindow.webContents.send('island:system-state', {
      cpuPct: getCpuPct(),
      ramPct,
      gpuPct: latestBridgeData.gpuPct ?? 0,
      netDownBps: latestBridgeData.netDownBps ?? 0,
      netUpBps: latestBridgeData.netUpBps ?? 0,
      volumePct: latestBridgeData.volumePct ?? 50,
      brightnessPct: latestBridgeData.brightnessPct ?? -1,
      wifiSsid: latestBridgeData.wifiSsid ?? '',
      wifiEnabled: Boolean(latestBridgeData.wifiEnabled),
      bluetoothCount: latestBridgeData.bluetoothCount ?? 0,
      bluetoothEnabled: Boolean(latestBridgeData.bluetoothEnabled),
      airplaneMode: Boolean(latestBridgeData.airplaneMode),
      hotspotEnabled: Boolean(latestBridgeData.hotspotEnabled),
      battery: latestBridgeData.battery ?? { hasBattery: false, pct: 100, charging: true },
      weather: latestWeather,
      media: latestBridgeData.media ?? null,
    });
  }, 850);

  bridgeProcess.on('exit', () => {
    clearInterval(telemetryTimer);
    clearInterval(weatherTimer);
    bridgeProcess = null;
  });
}

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
}

function getThemesDir(): string {
  // In dev, load from workspace `themes/`; in packaged builds, also check userData/themes
  const workspaceThemes = path.resolve(__dirname, '..', 'themes');
  if (fs.existsSync(workspaceThemes)) {
    return workspaceThemes;
  }
  const userThemes = path.join(app.getPath('userData'), 'themes');
  if (!fs.existsSync(userThemes)) {
    fs.mkdirSync(userThemes, { recursive: true });
  }
  return userThemes;
}

function getSettingsPath(): string {
  return path.join(app.getPath('userData'), 'settings.json');
}

function readSettings(): IslandSettings {
  const defaults: IslandSettings = {
    activeThemeId: 'obsidian-black',
    triggerMode: 'hover',
  };
  try {
    const raw = fs.readFileSync(getSettingsPath(), 'utf-8');
    return { ...defaults, ...JSON.parse(raw) };
  } catch {
    return defaults;
  }
}

function writeSettings(next: IslandSettings): IslandSettings {
  const dir = path.dirname(getSettingsPath());
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(getSettingsPath(), JSON.stringify(next, null, 2), 'utf-8');
  return next;
}

function loadAllThemes(): IslandTheme[] {
  const dirs = [
    path.resolve(__dirname, '..', 'themes'),
    path.join(app.getPath('userData'), 'themes'),
  ];

  const themeMap = new Map<string, IslandTheme>();
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith('.json')) continue;
      try {
        const parsed = JSON.parse(
          fs.readFileSync(path.join(dir, file), 'utf-8')
        ) as IslandTheme;
        if (parsed.id && parsed.tokens) {
          themeMap.set(parsed.id, parsed);
        }
      } catch {
        // Skip malformed theme manifests
      }
    }
  }
  return Array.from(themeMap.values());
}

function createOverlayWindow(): void {
  const primary = screen.getPrimaryDisplay();
  const x = Math.round(primary.bounds.x + (primary.bounds.width - OVERLAY_WIDTH) / 2);
  const y = primary.bounds.y;

  mainWindow = new BrowserWindow({
    width: OVERLAY_WIDTH,
    height: OVERLAY_HEIGHT,
    x,
    y,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    hasShadow: false,
    focusable: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.setAlwaysOnTop(true, 'screen-saver', 1);
  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  mainWindow.setIgnoreMouseEvents(true, { forward: true });
  mainWindow.setContentProtection(true);

  const enforceTopMost = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.setAlwaysOnTop(true, 'screen-saver', 1);
    mainWindow.moveTop();
  };

  mainWindow.on('blur', enforceTopMost);
  const topMostTimer = setInterval(enforceTopMost, 1500);

  const devUrl =
    process.env.VITE_DEV_SERVER_URL ||
    (process.argv.includes('--dev') ? 'http://127.0.0.1:5173' : undefined);
  if (devUrl) {
    console.log('[Adyber] Dev mode — loading:', devUrl);
    mainWindow.loadURL(devUrl);
  } else {
    console.log('[Adyber] Production mode — loading dist/index.html');
    mainWindow.loadFile(path.resolve(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    clearInterval(topMostTimer);
    mainWindow = null;
  });

  // Broadcast global cursor position at 60fps when cursor moves
  let lastX = -1;
  let lastY = -1;
  const cursorTimer = setInterval(() => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      clearInterval(cursorTimer);
      return;
    }
    const cursor = screen.getCursorScreenPoint();
    if (cursor.x === lastX && cursor.y === lastY) return;
    lastX = cursor.x;
    lastY = cursor.y;
    const bounds = mainWindow.getBounds();
    const centerX = bounds.x + bounds.width / 2;
    const centerY = bounds.y + 17;
    mainWindow.webContents.send('island:cursor-move', {
      dx: cursor.x - centerX,
      dy: cursor.y - centerY,
    });
  }, 16);
}

app.whenReady().then(() => {
  // Ensure userData themes directory exists for future 1-click theme installs
  getThemesDir();

  ipcMain.on('island:set-ignore-mouse', (_event, ignore: boolean) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.setIgnoreMouseEvents(ignore, { forward: true });
  });

  ipcMain.handle('island:get-themes', () => loadAllThemes());
  ipcMain.handle('island:get-settings', () => readSettings());
  ipcMain.handle('island:save-settings', (_event, partial: Partial<IslandSettings>) => {
    const updated = { ...readSettings(), ...partial };
    return writeSettings(updated);
  });

  ipcMain.on('island:quit', () => {
    bridgeProcess?.kill();
    if (dimmerWindow && !dimmerWindow.isDestroyed()) {
      dimmerWindow.close();
    }
    app.quit();
  });

  ipcMain.on('island:set-software-brightness', (_event, pct: number) => {
    applySoftwareBrightness(pct);
  });

  ipcMain.on('island:media-command', (_event, cmd: string) => {
    if (bridgeProcess && !bridgeProcess.killed) {
      bridgeProcess.stdin.write(`${cmd}\n`);
    }
  });

  ipcMain.handle('island:get-clipboard', () => clipboardHistory);

  ipcMain.handle('island:copy-clipboard-item', async (_event, id: string) => {
    const item = clipboardHistory.find((entry) => entry.id === id);
    if (!item) return false;
    ignoreNextSignature = item.signature;
    if (item.kind === 'text' && item.text !== undefined) {
      await clipboard.writeText(item.text);
      return true;
    }
    if (item.kind === 'image' && item.imageDataUrl) {
      const base64 = item.imageDataUrl.split(',')[1];
      if (!base64) return false;
      const buf = Buffer.from(base64, 'base64');
      await clipboard.write([
        new ClipboardItem({ 'image/png': new Blob([buf], { type: 'image/png' }) }),
      ]);
      return true;
    }
    if (item.kind === 'files' && item.files && item.files.length > 0) {
      const header = Buffer.alloc(20);
      header.writeUInt32LE(20, 0);
      header.writeUInt32LE(1, 16);
      const body = Buffer.from(`${item.files.join('\0')}\0\0`, 'utf16le');
      const hdropBuf = Buffer.concat([header, body]);
      await clipboard.write([
        new ClipboardItem({
          'electron application/osclipboard;format="CF_HDROP"': new Blob([hdropBuf]),
        }),
      ]);
      return true;
    }
    return false;
  });

  ipcMain.handle('island:toggle-pin-clipboard', (_event, id: string) => {
    clipboardHistory = clipboardHistory
      .map((entry) => (entry.id === id ? { ...entry, pinned: !entry.pinned } : entry))
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.createdAt - a.createdAt;
      });
    saveClipboardHistory();
    return clipboardHistory;
  });

  ipcMain.handle('island:delete-clipboard-item', (_event, id: string) => {
    clipboardHistory = clipboardHistory.filter((entry) => entry.id !== id);
    saveClipboardHistory();
    return clipboardHistory;
  });

  ipcMain.handle('island:clear-clipboard', () => {
    clipboardHistory = clipboardHistory.filter((entry) => entry.pinned);
    saveClipboardHistory();
    return clipboardHistory;
  });

  createOverlayWindow();
  startWindowsBridge();
  startClipboardWatcher();

  screen.on('display-metrics-changed', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const primary = screen.getPrimaryDisplay();
    const x = Math.round(primary.bounds.x + (primary.bounds.width - OVERLAY_WIDTH) / 2);
    mainWindow.setPosition(x, primary.bounds.y);
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
