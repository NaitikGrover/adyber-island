import { app, BrowserWindow, ipcMain, screen } from 'electron';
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
const OVERLAY_HEIGHT = 320;

let mainWindow: BrowserWindow | null = null;
let bridgeProcess: ChildProcessWithoutNullStreams | null = null;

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
    media: unknown;
  } = {
    gpuPct: 0,
    netDownBps: 0,
    netUpBps: 0,
    media: null,
  };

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
      media: latestBridgeData.media ?? null,
    });
  }, 850);

  bridgeProcess.on('exit', () => {
    clearInterval(telemetryTimer);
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
    app.quit();
  });

  ipcMain.on('island:media-command', (_event, cmd: string) => {
    if (bridgeProcess && !bridgeProcess.killed) {
      bridgeProcess.stdin.write(`${cmd}\n`);
    }
  });

  createOverlayWindow();
  startWindowsBridge();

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
