import { app, BrowserWindow, clipboard, ClipboardItem, desktopCapturer, dialog, globalShortcut, ipcMain, Menu, nativeImage, screen, shell, Tray } from 'electron';
import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as zlib from 'zlib';
import jsQR from 'jsqr';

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
  character: 'eyes' | 'legs' | 'cat' | 'robot' | 'ghost' | 'spark' | 'none';
  characterSize: 'small' | 'usual' | 'large';
  eyesFollowCursor?: boolean;
  musicBuddy: 'bars' | 'bounce' | 'pulse';
  language: string;
  startWithWindows: boolean;
  hideInFullscreen: boolean;
  showInCapture: boolean;
  autoHide: boolean;
  stayOnDesktop: boolean;
  chosenAppsMode: 'hide' | 'keep';
  chosenApps: string;
  islandShape: 'notch' | 'pill';
  themeMode: 'dark' | 'light' | 'system' | 'glass';
  islandColor: string;
  accentColor: string;
  islandSize: 'compact' | 'default' | 'large';
  openIslandSize: 'compact' | 'default' | 'large';
  foldedTransparency: number;
  openTransparency: number;
  timeFormat: 'auto' | '24h' | '12h';
  openDelayMs: number;
  closeDelayMs: number;
  hotkeys: {
    toggleIsland: string;
    openClipboard: string;
    screenshot: string;
    qrScan: string;
    mediaToggle: string;
    screenRecord?: string;
    openCommand?: string;
    quickNote?: string;
    colorPicker?: string;
    ocrSnip?: string;
  };
  importWinClipboard: boolean;
  maxClipboardItems: number;
  closedPillItems?: { id: 'avatar' | 'clock' | 'music' | 'weather'; enabled: boolean; slot: 'left' | 'mid' | 'right' }[];
  extendedMenuOrder?: ('home' | 'clipboard' | 'shelf' | 'command' | 'calendar' | 'media' | 'notepad' | 'tools')[];
  hiddenTabs?: ('home' | 'clipboard' | 'shelf' | 'command' | 'calendar' | 'media' | 'notepad' | 'tools')[];
  showClipboard?: boolean;
  onboardingCompleted?: boolean;
}

const OVERLAY_WIDTH = 760;
const OVERLAY_HEIGHT = 440;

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

function importWindowsClipboardHistory(): void {
  const psScript = [
    '$ErrorActionPreference = "SilentlyContinue"',
    'Add-Type -AssemblyName System.Runtime.WindowsRuntime',
    'Add-Type -AssemblyName System.Drawing',
    '[Windows.ApplicationModel.DataTransfer.Clipboard, Windows.ApplicationModel.DataTransfer, ContentType = WindowsRuntime] | Out-Null',
    '[Windows.ApplicationModel.DataTransfer.StandardDataFormats, Windows.ApplicationModel.DataTransfer, ContentType = WindowsRuntime] | Out-Null',
    '[Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime] | Out-Null',
    '[Windows.Storage.Streams.IInputStream, Windows.Storage.Streams, ContentType = WindowsRuntime] | Out-Null',
    '$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq "AsTask" -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq \'IAsyncOperation`1\' })[0]',
    '$asStream = [System.IO.WindowsRuntimeStreamExtensions].GetMethod("AsStreamForRead", [Type[]]@([Windows.Storage.Streams.IInputStream]))',
    '$res = $asTask.MakeGenericMethod([Windows.ApplicationModel.DataTransfer.ClipboardHistoryItemsResult]).Invoke($null, @([Windows.ApplicationModel.DataTransfer.Clipboard]::GetHistoryItemsAsync())).GetAwaiter().GetResult()',
    'if ($null -eq $res -or $res.Status -ne "Success") { exit 0 }',
    'foreach ($item in ($res.Items | Select-Object -First 20)) {',
    '  try {',
    '    $c = $item.Content',
    '    $ts = $item.Timestamp.ToUnixTimeMilliseconds()',
    '    if ($c.Contains([Windows.ApplicationModel.DataTransfer.StandardDataFormats]::Bitmap)) {',
    '      $ref = $asTask.MakeGenericMethod([Windows.Storage.Streams.RandomAccessStreamReference]).Invoke($null, @($c.GetBitmapAsync())).GetAwaiter().GetResult()',
    '      $rs = $asTask.MakeGenericMethod([Windows.Storage.Streams.IRandomAccessStreamWithContentType]).Invoke($null, @($ref.OpenReadAsync())).GetAwaiter().GetResult()',
    '      $ns = $asStream.Invoke($null, @($rs))',
    '      $img = [System.Drawing.Image]::FromStream($ns)',
    '      $ms = New-Object System.IO.MemoryStream',
    '      $img.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)',
    '      $bytes = $ms.ToArray()',
    '      $w = $img.Width; $h = $img.Height',
    '      $ms.Dispose(); $img.Dispose(); $ns.Dispose()',
    '      if ($bytes.Length -gt 0 -and $bytes.Length -le 2097152) {',
    '        $b64 = [Convert]::ToBase64String($bytes)',
    '        @{ kind = "image"; w = $w; h = $h; b64 = $b64; ts = $ts } | ConvertTo-Json -Compress',
    '      }',
    '    } elseif ($c.Contains([Windows.ApplicationModel.DataTransfer.StandardDataFormats]::Text)) {',
    '      $txt = $asTask.MakeGenericMethod([string]).Invoke($null, @($c.GetTextAsync())).GetAwaiter().GetResult()',
    '      if ($txt -and $txt.Trim().Length -gt 0) {',
    '        @{ kind = "text"; text = $txt; ts = $ts } | ConvertTo-Json -Compress',
    '      }',
    '    }',
    '  } catch {}',
    '}',
  ].join('\n');

  const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
  const proc = spawn('powershell.exe', [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-EncodedCommand',
    encoded,
  ]);

  let buf = '';
  const processLines = (lines: string[]) => {
    let changed = false;
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('{')) continue;
      try {
        const raw = JSON.parse(trimmed) as {
          kind?: string;
          text?: string;
          b64?: string;
          w?: number;
          h?: number;
          ts?: number;
        };
        if (raw.kind === 'image' && raw.b64) {
          const imgBuf = Buffer.from(raw.b64, 'base64');
          const sigSample = imgBuf.subarray(0, Math.min(256, imgBuf.length)).toString('base64');
          const signature = `image:${raw.w ?? 0}x${raw.h ?? 0}:${imgBuf.length}:${sigSample}`;
          if (!clipboardHistory.some((e) => e.signature === signature)) {
            clipboardHistory.push({
              id: `win-${raw.ts ?? Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              kind: 'image',
              preview: raw.w && raw.h ? `Image (${raw.w}×${raw.h})` : 'Copied Image',
              imageDataUrl: `data:image/png;base64,${raw.b64}`,
              pinned: false,
              createdAt: raw.ts ?? Date.now(),
              signature,
            });
            changed = true;
          }
        } else if (raw.kind === 'text' && raw.text) {
          const clean = raw.text.trim();
          const signature = `text:${raw.text}`;
          if (!clipboardHistory.some((e) => e.signature === signature)) {
            clipboardHistory.push({
              id: `win-${raw.ts ?? Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              kind: 'text',
              preview: clean.length > 90 ? `${clean.slice(0, 90)}…` : clean,
              text: raw.text,
              pinned: false,
              createdAt: raw.ts ?? Date.now(),
              signature,
            });
            changed = true;
          }
        }
      } catch {
        // Ignore malformed line
      }
    }

    if (changed) {
      const pinned = clipboardHistory.filter((i) => i.pinned);
      const unpinned = clipboardHistory
        .filter((i) => !i.pinned)
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, MAX_CLIPBOARD_ITEMS);
      clipboardHistory = [...pinned, ...unpinned].sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.createdAt - a.createdAt;
      });
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('island:clipboard-updated', clipboardHistory);
      }
    }
  };

  proc.stdout.on('data', (chunk: Buffer) => {
    buf += chunk.toString('utf8');
    const lines = buf.split(/\r?\n/);
    buf = lines.pop() ?? '';
    processLines(lines);
  });

  proc.stdout.on('end', () => {
    if (buf.trim().length > 0) {
      processLines([buf]);
      buf = '';
    }
  });
}

function startClipboardWatcher(): void {
  loadClipboardHistory();
  importWindowsClipboardHistory();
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
        if (suppressNextCopiedToast) {
          suppressNextCopiedToast = false;
        } else {
          mainWindow.webContents.send('island:clipboard-copied', entry);
        }
        mainWindow.webContents.send('island:clipboard-updated', clipboardHistory);
      }
    } finally {
      polling = false;
    }
  }, 450);
}
let mainWindow: BrowserWindow | null = null;
let dimmerWindow: BrowserWindow | null = null;
let snipWindow: BrowserWindow | null = null;
let snipMode: 'screenshot' | 'qr' | 'ocr' | 'color' | 'record-region' = 'screenshot';
let editorWindow: BrowserWindow | null = null;
let settingsWindow: BrowserWindow | null = null;
let onboardingWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let pendingEditorImage: { filePath: string; dataUrl: string } | null = null;
let suppressNextCopiedToast = false;
let capturedScreenImage: Electron.NativeImage | null = null;
let capturedScreenScale = 1;
let softwareBrightnessPct = 100;
let bridgeProcess: ChildProcessWithoutNullStreams | null = null;
let bridgeReqSeq = 0;
const pendingIconRequests = new Map<string, (dataUrl: string | null) => void>();
const pendingAppsRequests = new Map<
  string,
  (res: { apps: { name: string; appId: string }[]; appPaths: { name: string; path: string }[] }) => void
>();

const requestBridgeIcon = (parsingName: string): Promise<string | null> => {
  if (!bridgeProcess?.stdin?.writable) return Promise.resolve(null);
  const reqId = `i${++bridgeReqSeq}`;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingIconRequests.delete(reqId);
      resolve(null);
    }, 2500);
    pendingIconRequests.set(reqId, (dataUrl) => {
      clearTimeout(timer);
      resolve(dataUrl);
    });
    try {
      bridgeProcess!.stdin!.write(`icon:${reqId}|${parsingName}\n`);
    } catch {
      clearTimeout(timer);
      pendingIconRequests.delete(reqId);
      resolve(null);
    }
  });
};

const requestBridgeApps = (): Promise<{
  apps: { name: string; appId: string }[];
  appPaths: { name: string; path: string }[];
}> => {
  if (!bridgeProcess?.stdin?.writable) return Promise.resolve({ apps: [], appPaths: [] });
  const reqId = `a${++bridgeReqSeq}`;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingAppsRequests.delete(reqId);
      resolve({ apps: [], appPaths: [] });
    }, 4500);
    pendingAppsRequests.set(reqId, (res) => {
      clearTimeout(timer);
      resolve(res);
    });
    try {
      bridgeProcess!.stdin!.write(`apps:${reqId}\n`);
    } catch {
      clearTimeout(timer);
      pendingAppsRequests.delete(reqId);
      resolve({ apps: [], appPaths: [] });
    }
  });
};

function createAppIcon(): Electron.NativeImage {
  const iconCandidates = [
    path.join(__dirname, '..', 'build', 'icon.png'),
    path.join(process.resourcesPath || '', 'icon.png'),
  ];
  for (const p of iconCandidates) {
    if (p && fs.existsSync(p)) {
      const loaded = nativeImage.createFromPath(p);
      if (!loaded.isEmpty()) return loaded;
    }
  }

  const size = 64;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const inCapsule = (x: number, y: number, cx: number, cy: number, halfW: number, halfH: number) => {
    const r = halfW;
    const dy = Math.max(0, Math.abs(y - cy) - (halfH - r));
    const dx = Math.abs(x - cx);
    return dx * dx + dy * dy <= r * r;
  };
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;
      const dx = Math.max(0, Math.abs(x - 31.5) - 21.5);
      const dy = Math.max(0, Math.abs(y - 31.5) - 21.5);
      const inIcon = dx * dx + dy * dy <= 100;
      if (!inIcon) {
        raw[idx] = 0;
        raw[idx + 1] = 0;
        raw[idx + 2] = 0;
        raw[idx + 3] = 0;
        continue;
      }
      const inLeftEye = inCapsule(x, y, 25.25, 31.5, 3.75, 6.75);
      const inRightEye = inCapsule(x, y, 37.75, 31.5, 3.75, 6.75);
      if (inLeftEye || inRightEye) {
        raw[idx] = 248;
        raw[idx + 1] = 248;
        raw[idx + 2] = 250;
        raw[idx + 3] = 255;
      } else {
        raw[idx] = 14;
        raw[idx + 1] = 14;
        raw[idx + 2] = 19;
        raw[idx + 3] = 255;
      }
    }
  }
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf: Buffer) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type, 'ascii');
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crcBuf]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  return nativeImage.createFromBuffer(png);
}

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
  const packagedBridge = path.join(process.resourcesPath, 'windows-bridge.ps1');
  const devBridge = path.resolve(__dirname, '..', 'electron', 'windows-bridge.ps1');
  const scriptPath = app.isPackaged && fs.existsSync(packagedBridge) ? packagedBridge : devBridge;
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
    activeProcess: string;
    isFullscreen: boolean;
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
    activeProcess: '',
    isFullscreen: false,
    battery: { hasBattery: false, pct: 100, charging: true },
    media: null,
  };

  let latestWeather: { tempC: number; code: number } | null = null;
  const refreshWeather = async () => {
    try {
      let lat: number | undefined;
      let lon: number | undefined;
      try {
        const geoRes = await fetch('https://ipapi.co/json/');
        if (geoRes.ok) {
          const geo = (await geoRes.json()) as { latitude?: number; longitude?: number };
          lat = geo.latitude;
          lon = geo.longitude;
        }
      } catch {
        // fallback below
      }
      if (typeof lat !== 'number' || typeof lon !== 'number') {
        const fallbackRes = await fetch('http://ip-api.com/json/?fields=lat,lon');
        if (fallbackRes.ok) {
          const fb = (await fallbackRes.json()) as { lat?: number; lon?: number };
          lat = fb.lat;
          lon = fb.lon;
        }
      }
      if (typeof lat !== 'number' || typeof lon !== 'number') return;
      const wRes = await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true`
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
  setTimeout(() => {
    if (!latestWeather) void refreshWeather();
  }, 15000);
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
          const parsed = JSON.parse(line);
          if (parsed && typeof parsed.iconReqId === 'string') {
            const cb = pendingIconRequests.get(parsed.iconReqId);
            if (cb) {
              pendingIconRequests.delete(parsed.iconReqId);
              cb(parsed.dataUrl ? String(parsed.dataUrl) : null);
            }
          } else if (parsed && typeof parsed.appsReqId === 'string') {
            const cb = pendingAppsRequests.get(parsed.appsReqId);
            if (cb) {
              pendingAppsRequests.delete(parsed.appsReqId);
              const rawList = Array.isArray(parsed.apps) ? parsed.apps : [];
              const rawPaths = Array.isArray(parsed.appPaths) ? parsed.appPaths : [];
              cb({
                apps: rawList
                  .filter((x: unknown) => x && typeof x === 'object' && 'name' in x && 'appId' in x)
                  .map((x: { name: unknown; appId: unknown }) => ({
                    name: String(x.name || '').trim(),
                    appId: String(x.appId || '').trim(),
                  }))
                  .filter((x: { name: string; appId: string }) => x.name && x.appId),
                appPaths: rawPaths
                  .filter((x: unknown) => x && typeof x === 'object' && 'name' in x && 'path' in x)
                  .map((x: { name: unknown; path: unknown }) => ({
                    name: String(x.name || '').trim(),
                    path: String(x.path || '').trim(),
                  }))
                  .filter((x: { name: string; path: string }) => x.name && x.path),
              });
            }
          } else if (parsed && parsed.hotkey === 'command') {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.setOpacity(1);
              mainWindow.setIgnoreMouseEvents(false);
              mainWindow.setFocusable(true);
              mainWindow.show();
              mainWindow.setAlwaysOnTop(true, 'screen-saver', 1);
              mainWindow.moveTop();
              app.focus({ steal: true });
              mainWindow.focus();
              mainWindow.webContents.focus();
              mainWindow.webContents.send('island:open-tab', 'command');
              setTimeout(() => {
                if (mainWindow && !mainWindow.isDestroyed()) {
                  if (!mainWindow.isFocused()) {
                    app.focus({ steal: true });
                    mainWindow.focus();
                  }
                  mainWindow.webContents.focus();
                }
              }, 60);
            }
          } else {
            latestBridgeData = parsed;
          }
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
      activeProcess: latestBridgeData.activeProcess ?? '',
      isFullscreen: Boolean(latestBridgeData.isFullscreen),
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
  const packagedThemes = path.join(process.resourcesPath, 'themes');
  if (app.isPackaged && fs.existsSync(packagedThemes)) {
    return packagedThemes;
  }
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
    character: 'eyes',
    characterSize: 'usual',
    eyesFollowCursor: true,
    musicBuddy: 'bars',
    language: 'en',
    startWithWindows: false,
    hideInFullscreen: true,
    showInCapture: false,
    autoHide: false,
    stayOnDesktop: true,
    chosenAppsMode: 'hide',
    chosenApps: '',
    islandShape: 'notch',
    themeMode: 'dark',
    islandColor: '',
    accentColor: '#ffffff',
    islandSize: 'default',
    openIslandSize: 'default',
    foldedTransparency: 0,
    openTransparency: 0,
    timeFormat: 'auto',
    openDelayMs: 150,
    closeDelayMs: 350,
    hotkeys: {
      toggleIsland: 'Alt+Space',
      openClipboard: 'CommandOrControl+Shift+V',
      screenshot: 'CommandOrControl+Shift+S',
      qrScan: 'CommandOrControl+Shift+Q',
      mediaToggle: 'Alt+P',
      screenRecord: 'CommandOrControl+Shift+R',
      openCommand: 'CommandOrControl+Shift+Space',
      quickNote: 'CommandOrControl+Shift+N',
      colorPicker: 'CommandOrControl+Shift+C',
      ocrSnip: 'CommandOrControl+Shift+T',
    },
    importWinClipboard: true,
    maxClipboardItems: 50,
    closedPillItems: [
      { id: 'avatar', enabled: true, slot: 'left' },
      { id: 'clock', enabled: true, slot: 'mid' },
      { id: 'music', enabled: true, slot: 'right' },
      { id: 'weather', enabled: false, slot: 'right' },
    ],
    extendedMenuOrder: ['home', 'clipboard', 'shelf', 'command', 'calendar', 'media', 'notepad', 'tools'],
    hiddenTabs: [],
    showClipboard: true,
    onboardingCompleted: false,
  };
  try {
    const raw = fs.readFileSync(getSettingsPath(), 'utf-8');
    const parsed = JSON.parse(raw) as Partial<IslandSettings>;
    return {
      ...defaults,
      ...parsed,
      hotkeys: { ...defaults.hotkeys, ...(parsed.hotkeys ?? {}) },
    };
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
    path.join(process.resourcesPath, 'themes'),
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
  const initSettings = readSettings();
  mainWindow.setContentProtection(!initSettings.showInCapture);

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
  let inPillHotzone = false;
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
    const lx = cursor.x - bounds.x;
    const ly = cursor.y - bounds.y;
    const overPill = shellRect.valid
      ? lx >= shellRect.left &&
        lx <= shellRect.right &&
        ly >= shellRect.top &&
        ly <= shellRect.bottom
      : isIslandOpen
        ? Math.abs(cursor.x - centerX) <= 320 &&
          cursor.y >= bounds.y &&
          cursor.y <= bounds.y + 360
        : Math.abs(cursor.x - centerX) <= 85 &&
          cursor.y >= bounds.y &&
          cursor.y <= bounds.y + 34;
    if (overPill && !inPillHotzone) {
      inPillHotzone = true;
      mainWindow.setIgnoreMouseEvents(false);
    } else if (!overPill && inPillHotzone) {
      inPillHotzone = false;
      mainWindow.setIgnoreMouseEvents(true, { forward: true });
    }
    mainWindow.webContents.send('island:cursor-move', {
      dx: cursor.x - centerX,
      dy: cursor.y - centerY,
    });
  }, 16);
}

let isIslandOpen = false;
let shellRect = { left: 0, top: 0, right: 0, bottom: 0, valid: false };

app.whenReady().then(() => {
  // Ensure userData themes directory exists for future 1-click theme installs
  getThemesDir();

  ipcMain.on('island:set-ignore-mouse', (_event, ignore: boolean) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.setIgnoreMouseEvents(ignore, { forward: true });
  });

  ipcMain.on('island:set-open-state', (_event, open: boolean) => {
    isIslandOpen = Boolean(open);
  });

  ipcMain.on(
    'island:set-shell-rect',
    (_event, rect: { left: number; top: number; right: number; bottom: number }) => {
      if (rect && typeof rect.left === 'number' && typeof rect.right === 'number') {
        shellRect = {
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom,
          valid: true,
        };
      }
    }
  );

  ipcMain.handle('island:get-themes', () => loadAllThemes());
  ipcMain.handle('island:get-settings', () => readSettings());

  const registerHotkeys = (s: IslandSettings) => {
    try {
      globalShortcut.unregisterAll();
      const tryReg = (accel: string, fn: () => void) => {
        if (!accel || !accel.trim()) return;
        try {
          globalShortcut.register(accel.trim(), fn);
        } catch {
          // Ignore invalid or conflicting accelerator
        }
      };
      tryReg(s.hotkeys.toggleIsland, () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.setOpacity(1);
          mainWindow.showInactive();
          mainWindow.webContents.send('island:open-tab', 'toggle');
        }
      });
      tryReg(s.hotkeys.openClipboard, () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.setOpacity(1);
          mainWindow.showInactive();
          mainWindow.setAlwaysOnTop(true, 'screen-saver', 1);
          mainWindow.moveTop();
          mainWindow.webContents.send('island:open-tab', 'clipboard');
        }
      });
      tryReg(s.hotkeys.screenshot, () => {
        void startScreenCaptureOverlay('screenshot');
      });
      tryReg(s.hotkeys.qrScan, () => {
        void startScreenCaptureOverlay('qr');
      });
      tryReg(s.hotkeys.mediaToggle, () => {
        if (bridgeProcess && !bridgeProcess.killed) {
          bridgeProcess.stdin.write('media:toggle\n');
        }
      });
      const focusIslandTab = (tab: string) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.setOpacity(1);
          mainWindow.setIgnoreMouseEvents(false);
          mainWindow.setFocusable(true);
          mainWindow.show();
          mainWindow.setAlwaysOnTop(true, 'screen-saver', 1);
          mainWindow.moveTop();
          app.focus({ steal: true });
          mainWindow.focus();
          mainWindow.webContents.focus();
          mainWindow.webContents.send('island:open-tab', tab);
        }
      };
      tryReg(s.hotkeys.screenRecord || '', () => {
        focusIslandTab('recorder');
      });
      tryReg(s.hotkeys.openCommand || '', () => {
        focusIslandTab('command');
      });
      tryReg(s.hotkeys.quickNote || '', () => {
        focusIslandTab('notepad');
      });
      tryReg(s.hotkeys.colorPicker || '', () => {
        void startScreenCaptureOverlay('color');
      });
      tryReg(s.hotkeys.ocrSnip || '', () => {
        void startScreenCaptureOverlay('ocr');
      });
    } catch {
      // Ignore shortcut errors
    }
  };

  const applyMainSettings = (s: IslandSettings) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setContentProtection(!s.showInCapture);
      mainWindow.webContents.send('island:settings-updated', s);
    }
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.webContents.send('island:settings-updated', s);
    }
    if (onboardingWindow && !onboardingWindow.isDestroyed()) {
      onboardingWindow.webContents.send('island:settings-updated', s);
    }
    try {
      app.setLoginItemSettings({ openAtLogin: Boolean(s.startWithWindows) });
    } catch {
      // Ignore login item errors in dev
    }
    registerHotkeys(s);
  };

  applyMainSettings(readSettings());

  ipcMain.handle('island:save-settings', (_event, partial: Partial<IslandSettings>) => {
    const cur = readSettings();
    const updated: IslandSettings = {
      ...cur,
      ...partial,
      hotkeys: partial.hotkeys ? { ...cur.hotkeys, ...partial.hotkeys } : cur.hotkeys,
    };
    const saved = writeSettings(updated);
    applyMainSettings(saved);
    return saved;
  });

  ipcMain.on('island:open-settings', () => {
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.focus();
      return;
    }
    settingsWindow = new BrowserWindow({
      width: 840,
      height: 620,
      minWidth: 700,
      minHeight: 500,
      title: 'Adyber Island — Settings',
      backgroundColor: '#0c0c10',
      icon: createAppIcon(),
      skipTaskbar: false,
      autoHideMenuBar: true,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    const devUrl =
      process.env.VITE_DEV_SERVER_URL ||
      (process.argv.includes('--dev') ? 'http://127.0.0.1:5173' : undefined);
    if (devUrl) {
      const sep = devUrl.includes('?') ? '&' : '?';
      void settingsWindow.loadURL(`${devUrl}${sep}mode=settings`);
    } else {
      void settingsWindow.loadFile(path.resolve(__dirname, '..', 'dist', 'index.html'), {
        query: { mode: 'settings' },
      });
    }
    settingsWindow.on('closed', () => {
      settingsWindow = null;
    });
  });

  const openOnboardingWindow = () => {
    if (onboardingWindow && !onboardingWindow.isDestroyed()) {
      onboardingWindow.focus();
      return;
    }
    onboardingWindow = new BrowserWindow({
      width: 820,
      height: 600,
      frame: false,
      resizable: false,
      center: true,
      title: 'Welcome to Adyber Island',
      backgroundColor: '#0c0d12',
      icon: createAppIcon(),
      skipTaskbar: false,
      autoHideMenuBar: true,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    const devUrl =
      process.env.VITE_DEV_SERVER_URL ||
      (process.argv.includes('--dev') ? 'http://127.0.0.1:5173' : undefined);
    if (devUrl) {
      const sep = devUrl.includes('?') ? '&' : '?';
      void onboardingWindow.loadURL(`${devUrl}${sep}mode=onboarding`);
    } else {
      void onboardingWindow.loadFile(path.resolve(__dirname, '..', 'dist', 'index.html'), {
        query: { mode: 'onboarding' },
      });
    }
    onboardingWindow.on('closed', () => {
      onboardingWindow = null;
    });
  };

  ipcMain.on('island:open-onboarding', () => {
    openOnboardingWindow();
  });

  ipcMain.on('island:close-onboarding', () => {
    if (onboardingWindow && !onboardingWindow.isDestroyed()) {
      onboardingWindow.close();
    }
  });

  if (!readSettings().onboardingCompleted) {
    openOnboardingWindow();
  }

  ipcMain.handle('island:get-running-apps', async () => {
    return new Promise<string[]>((resolve) => {
      const p = spawn('powershell.exe', [
        '-NoProfile',
        '-Command',
        'Get-Process | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -ExpandProperty ProcessName -Unique | Sort-Object',
      ]);
      let out = '';
      p.stdout.on('data', (d: Buffer) => {
        out += d.toString('utf8');
      });
      p.on('close', () => {
        const list = out
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean)
          .map((s) => `${s.toLowerCase()}.exe`);
        resolve(list);
      });
      p.on('error', () => resolve([]));
    });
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

  const closeSnipOverlay = (restoreMain = true) => {
    if (snipWindow && !snipWindow.isDestroyed()) {
      snipWindow.close();
    }
    snipWindow = null;
    if (restoreMain && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setOpacity(1);
      mainWindow.showInactive();
      mainWindow.setAlwaysOnTop(true, 'screen-saver', 1);
      mainWindow.moveTop();
    }
  };

  const startScreenCaptureOverlay = async (
    mode: 'screenshot' | 'qr' | 'ocr' | 'color' | 'record-region'
  ) => {
    if (snipWindow && !snipWindow.isDestroyed()) return;
    snipMode = mode;
    const primary = screen.getPrimaryDisplay();
    const { x, y, width, height } = primary.bounds;
    const scale = primary.scaleFactor || 1;
    capturedScreenScale = scale;

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setOpacity(0);
      mainWindow.hide();
    }
    await new Promise((resolve) => setTimeout(resolve, 220));

    try {
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: {
          width: Math.max(1, Math.round(width * scale)),
          height: Math.max(1, Math.round(height * scale)),
        },
      });
      const source = sources.find((s) => s.display_id === String(primary.id)) || sources[0];
      if (!source || source.thumbnail.isEmpty()) {
        closeSnipOverlay(true);
        return;
      }
      capturedScreenImage = source.thumbnail;
    } catch {
      closeSnipOverlay(true);
      return;
    }

    snipWindow = new BrowserWindow({
      x,
      y,
      width,
      height,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      skipTaskbar: true,
      resizable: false,
      movable: false,
      hasShadow: false,
      fullscreenable: false,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    snipWindow.setAlwaysOnTop(true, 'screen-saver', 2);
    snipWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

    if (mode === 'color') {
      const screenDataUrl = capturedScreenImage ? capturedScreenImage.toDataURL() : '';
      const colorHtml = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; user-select: none; }
  html, body {
    margin: 0; padding: 0; width: 100vw; height: 100vh; overflow: hidden;
    cursor: crosshair; font-family: "Segoe UI", system-ui, sans-serif;
  }
  #bg { position: fixed; inset: 0; width: 100vw; height: 100vh; display: block; }
  #hud {
    position: fixed; display: none; pointer-events: none;
    background: rgba(14, 14, 18, 0.92); border: 1px solid rgba(255, 255, 255, 0.22);
    border-radius: 9999px; padding: 5px 10px 5px 6px;
    color: #fff; font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums;
    align-items: center; gap: 7px; box-shadow: 0 8px 24px rgba(0,0,0,0.45);
  }
  #swatch { width: 14px; height: 14px; border-radius: 9999px; border: 1px solid rgba(255,255,255,0.4); }
</style>
</head>
<body>
  <canvas id="bg"></canvas>
  <div id="hud"><span id="swatch"></span><span id="hex">#000000</span></div>
  <script>
    const canvas = document.getElementById('bg');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const hud = document.getElementById('hud');
    const swatch = document.getElementById('swatch');
    const hexEl = document.getElementById('hex');
    let currentHex = '#000000';
    let ready = false;

    const img = new Image();
    img.onload = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      ready = true;
    };
    img.src = ${JSON.stringify(screenDataUrl)};

    function toHex(r, g, b) {
      return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
    }

    window.addEventListener('mousemove', (e) => {
      if (!ready) return;
      const x = Math.max(0, Math.min(canvas.width - 1, Math.floor(e.clientX)));
      const y = Math.max(0, Math.min(canvas.height - 1, Math.floor(e.clientY)));
      const d = ctx.getImageData(x, y, 1, 1).data;
      currentHex = toHex(d[0], d[1], d[2]);
      swatch.style.background = currentHex;
      hexEl.textContent = currentHex;
      hud.style.display = 'flex';
      hud.style.left = Math.min(window.innerWidth - 115, e.clientX + 16) + 'px';
      hud.style.top = Math.min(window.innerHeight - 40, e.clientY + 16) + 'px';
    });

    window.addEventListener('mousedown', (e) => {
      if (e.button === 0 && ready) {
        window.islandAPI?.sendColorPicked?.(currentHex);
      } else {
        window.islandAPI?.sendSnipCancel?.();
      }
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') window.islandAPI?.sendSnipCancel?.();
    });
    window.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      window.islandAPI?.sendSnipCancel?.();
    });
  </script>
</body>
</html>`;
      snipWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(colorHtml));
      snipWindow.on('closed', () => {
        snipWindow = null;
      });
      return;
    }

    const snipHtml = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; user-select: none; }
  html {
    margin: 0;
    padding: 0;
    width: 100vw;
    height: 100vh;
    overflow: hidden;
    background: transparent;
  }
  body {
    margin: 0;
    padding: 0;
    width: 100vw;
    height: 100vh;
    overflow: hidden;
    background: rgba(0, 0, 0, 0.56);
    cursor: crosshair;
    font-family: "Segoe UI", system-ui, sans-serif;
  }
  body.selecting {
    background: transparent;
  }
  #sel {
    position: fixed;
    display: none;
    background: rgba(255, 255, 255, 0.06);
    border: 1.5px solid #ffffff;
    box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.58);
    pointer-events: none;
  }
  #size-pill {
    position: fixed;
    display: none;
    padding: 3px 8px;
    border-radius: 9999px;
    background: rgba(14, 14, 18, 0.88);
    border: 1px solid rgba(255, 255, 255, 0.18);
    color: #ffffff;
    font-size: 11px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    pointer-events: none;
  }
</style>
</head>
<body>
  <div id="sel"></div>
  <div id="size-pill"></div>
  <script>
    const sel = document.getElementById('sel');
    const pill = document.getElementById('size-pill');
    let startX = 0, startY = 0, active = false;
    let rect = { x: 0, y: 0, width: 0, height: 0 };

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') window.islandAPI?.sendSnipCancel?.();
    });

    window.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      window.islandAPI?.sendSnipCancel?.();
    });

    window.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      active = true;
      startX = e.clientX;
      startY = e.clientY;
      rect = { x: startX, y: startY, width: 0, height: 0 };
      document.body.classList.add('selecting');
      sel.style.display = 'block';
      sel.style.left = startX + 'px';
      sel.style.top = startY + 'px';
      sel.style.width = '0px';
      sel.style.height = '0px';
    });

    window.addEventListener('mousemove', (e) => {
      if (!active) return;
      const x = Math.min(startX, e.clientX);
      const y = Math.min(startY, e.clientY);
      const w = Math.abs(e.clientX - startX);
      const h = Math.abs(e.clientY - startY);
      rect = { x, y, width: w, height: h };
      sel.style.left = x + 'px';
      sel.style.top = y + 'px';
      sel.style.width = w + 'px';
      sel.style.height = h + 'px';
      if (w > 12 && h > 12) {
        pill.style.display = 'block';
        pill.textContent = Math.round(w) + ' × ' + Math.round(h);
        pill.style.left = Math.min(window.innerWidth - 90, x) + 'px';
        pill.style.top = (y > 30 ? y - 28 : y + h + 8) + 'px';
      } else {
        pill.style.display = 'none';
      }
    });

    window.addEventListener('mouseup', () => {
      if (!active) return;
      active = false;
      if (rect.width >= 6 && rect.height >= 6) {
        window.islandAPI?.sendSnipComplete?.(rect);
      } else {
        window.islandAPI?.sendSnipCancel?.();
      }
    });
  </script>
</body>
</html>`;

    snipWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(snipHtml));
    snipWindow.on('closed', () => {
      snipWindow = null;
    });
  };

  const saveAndEmitScreenshot = async (targetImg: Electron.NativeImage) => {
    const pngBuf = targetImg.toPNG();
    if (pngBuf.length === 0) return;
    let savedPath = '';
    try {
      const capturesDir = path.join(app.getPath('pictures'), 'Captures');
      fs.mkdirSync(capturesDir, { recursive: true });
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
      savedPath = path.join(capturesDir, `Screenshot ${stamp}.png`);
      fs.writeFileSync(savedPath, pngBuf);
    } catch {
      // Ignore save error and still copy to clipboard
    }
    suppressNextCopiedToast = true;
    await clipboard.write([
      new ClipboardItem({ 'image/png': new Blob([new Uint8Array(pngBuf)], { type: 'image/png' }) }),
    ]);
    const dataUrl = `data:image/png;base64,${pngBuf.toString('base64')}`;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('island:screenshot-saved', {
        filePath: savedPath,
        dataUrl,
      });
    }
  };

  const runWindowsOcr = (pngBuf: Buffer): Promise<string> => {
    return new Promise((resolve) => {
      const tmpFile = path.join(os.tmpdir(), `adyber-ocr-${Date.now()}.png`);
      try {
        fs.writeFileSync(tmpFile, pngBuf);
      } catch {
        resolve('');
        return;
      }
      const psScript = `
        $ErrorActionPreference = 'Stop'
        Add-Type -AssemblyName System.Runtime.WindowsRuntime
        [Windows.Storage.StorageFile, Windows.Storage, ContentType=WindowsRuntime] | Out-Null
        [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType=WindowsRuntime] | Out-Null
        [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics.Imaging, ContentType=WindowsRuntime] | Out-Null
        [Windows.Media.Ocr.OcrEngine, Windows.Media.Ocr, ContentType=WindowsRuntime] | Out-Null
        [Windows.Media.Ocr.OcrResult, Windows.Media.Ocr, ContentType=WindowsRuntime] | Out-Null
        $asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
        function Await-Op($op, $type) {
          $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
          $t.Wait() | Out-Null
          return $t.Result
        }
        $file = Await-Op ([Windows.Storage.StorageFile]::GetFileFromPathAsync('${tmpFile.replace(/'/g, "''")}')) ([Windows.Storage.StorageFile])
        $stream = Await-Op ($file.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
        $dec = Await-Op ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
        $bmp = Await-Op ($dec.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
        $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
        if ($null -eq $engine) { return }
        $res = Await-Op ($engine.RecognizeAsync($bmp)) ([Windows.Media.Ocr.OcrResult])
        [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
        if ($null -ne $res -and $null -ne $res.Lines) {
          ($res.Lines | ForEach-Object { $_.Text }) -join [Environment]::NewLine
        }
      `;
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
        { windowsHide: true, timeout: 10000, maxBuffer: 1024 * 1024 },
        (_err, stdout) => {
          try { fs.unlinkSync(tmpFile); } catch { /* ignore */ }
          resolve((stdout || '').trim());
        }
      );
    });
  };

  ipcMain.on('island:start-screenshot', () => {
    void startScreenCaptureOverlay('screenshot');
  });

  ipcMain.on('island:start-qr-scan', () => {
    void startScreenCaptureOverlay('qr');
  });

  ipcMain.on('island:start-ocr-snip', () => {
    void startScreenCaptureOverlay('ocr');
  });

  ipcMain.on('island:start-color-picker', () => {
    void startScreenCaptureOverlay('color');
  });

  ipcMain.on('island:color-picked', (_event, hex: string) => {
    capturedScreenImage = null;
    closeSnipOverlay(true);
    if (hex) {
      suppressNextCopiedToast = true;
      clipboard.writeText(hex);
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('island:tool-toast', {
          title: 'Color Copied',
          subtitle: hex,
          swatch: hex,
        });
      }
    }
  });

  ipcMain.on('island:capture-fullscreen', async () => {
    const primary = screen.getPrimaryDisplay();
    const { width, height } = primary.bounds;
    const scale = primary.scaleFactor || 1;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setOpacity(0);
      mainWindow.hide();
    }
    await new Promise((resolve) => setTimeout(resolve, 220));
    try {
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: {
          width: Math.max(1, Math.round(width * scale)),
          height: Math.max(1, Math.round(height * scale)),
        },
      });
      const source = sources.find((s) => s.display_id === String(primary.id)) || sources[0];
      if (source && !source.thumbnail.isEmpty()) {
        await saveAndEmitScreenshot(source.thumbnail);
      }
    } finally {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setOpacity(1);
        mainWindow.showInactive();
        mainWindow.setAlwaysOnTop(true, 'screen-saver', 1);
        mainWindow.moveTop();
      }
    }
  });

  ipcMain.on(
    'island:snip-complete',
    async (_event, rect: { x: number; y: number; width: number; height: number }) => {
      const img = capturedScreenImage;
      const scale = capturedScreenScale || 1;
      capturedScreenImage = null;
      closeSnipOverlay(true);

      if (!img || img.isEmpty()) return;
      const size = img.getSize();
      const sx = Math.max(0, Math.min(size.width - 1, Math.round(rect.x * scale)));
      const sy = Math.max(0, Math.min(size.height - 1, Math.round(rect.y * scale)));
      const sw = Math.max(1, Math.min(size.width - sx, Math.round(rect.width * scale)));
      const sh = Math.max(1, Math.min(size.height - sy, Math.round(rect.height * scale)));
      const cropped = img.crop({ x: sx, y: sy, width: sw, height: sh });
      if (snipMode === 'qr') {
        try {
          const cropSize = cropped.getSize();
          const bgra = cropped.toBitmap();
          const rgba = new Uint8ClampedArray(bgra.length);
          for (let i = 0; i < bgra.length; i += 4) {
            rgba[i] = bgra[i + 2];
            rgba[i + 1] = bgra[i + 1];
            rgba[i + 2] = bgra[i];
            rgba[i + 3] = bgra[i + 3];
          }
          const decoded = jsQR(rgba, cropSize.width, cropSize.height);
          const raw = decoded?.data?.trim();
          if (raw) {
            const candidate = /^www\./i.test(raw) ? `https://${raw}` : raw;
            const parsed = new URL(candidate);
            if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
              void shell.openExternal(parsed.toString());
            }
          }
        } catch {
          // Ignore non-URL or undecodable QR payloads
        }
        return;
      }

      if (snipMode === 'ocr') {
        const pngBuf = cropped.toPNG();
        const text = pngBuf.length > 0 ? await runWindowsOcr(pngBuf) : '';
        if (text) {
          suppressNextCopiedToast = true;
          clipboard.writeText(text);
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('island:tool-toast', {
              title: 'Screen Text Copied',
              subtitle: text.replace(/\s+/g, ' ').slice(0, 64),
            });
          }
        } else if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('island:tool-toast', {
            title: 'No Text Found',
            subtitle: 'Try selecting a clearer region',
          });
        }
        return;
      }

      if (snipMode === 'record-region') {
        const primary = screen.getPrimaryDisplay();
        const sources = await desktopCapturer.getSources({
          types: ['screen'],
          thumbnailSize: { width: 1, height: 1 },
        });
        const screenSrc =
          sources.find((s) => s.display_id === String(primary.id)) ?? sources[0];
        if (mainWindow && !mainWindow.isDestroyed() && screenSrc) {
          mainWindow.webContents.send('island:record-region-selected', {
            sourceId: screenSrc.id,
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
            screenWidth: primary.bounds.width,
            screenHeight: primary.bounds.height,
            scale: primary.scaleFactor || 1,
          });
        }
        return;
      }

      await saveAndEmitScreenshot(cropped);
    }
  );

  ipcMain.on('island:snip-cancel', () => {
    const wasRecordRegion = snipMode === 'record-region';
    capturedScreenImage = null;
    closeSnipOverlay(true);
    if (wasRecordRegion && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('island:record-region-cancelled');
    }
  });

  ipcMain.on('island:start-record-region', () => {
    void startScreenCaptureOverlay('record-region');
  });

  ipcMain.handle('island:get-record-sources', async () => {
    try {
      const sources = await desktopCapturer.getSources({
        types: ['screen', 'window'],
        thumbnailSize: { width: 320, height: 180 },
      });
      return sources
        .filter((s) => {
          if (s.id.startsWith('screen:')) return true;
          const n = (s.name || '').trim();
          return n.length > 0 && n !== 'Adyber Island';
        })
        .map((s) => ({
          id: s.id,
          name: s.name || 'Display',
          kind: s.id.startsWith('screen:') ? ('screen' as const) : ('window' as const),
          thumbnailDataUrl: s.thumbnail.isEmpty() ? '' : s.thumbnail.toDataURL(),
        }));
    } catch {
      return [];
    }
  });

  ipcMain.handle('island:save-recording', async (_event, buf: ArrayBuffer) => {
    try {
      const videosDir = app.getPath('videos');
      const outDir = path.join(videosDir, 'Adyber Captures');
      if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
      const fileName = `Recording-${stamp}.webm`;
      const filePath = path.join(outDir, fileName);
      fs.writeFileSync(filePath, Buffer.from(buf));
      return { filePath, fileName };
    } catch {
      return null;
    }
  });

  ipcMain.handle('island:get-storage-stats', () => {
    try {
      const targetDrive = path.parse(app.getPath('home')).root || 'C:\\';
      const st = fs.statfsSync(targetDrive);
      const totalBytes = st.blocks * st.bsize;
      const freeBytes = st.bavail * st.bsize;
      const usedBytes = Math.max(0, totalBytes - freeBytes);
      const totalGb = Math.round(totalBytes / (1024 * 1024 * 1024));
      const usedGb = Math.round(usedBytes / (1024 * 1024 * 1024));
      const usedPct = totalBytes > 0 ? Math.round((usedBytes / totalBytes) * 100) : 0;
      return { drive: targetDrive.replace(/\\$/, ''), usedGb, totalGb, usedPct };
    } catch {
      return { drive: 'C:', usedGb: 0, totalGb: 0, usedPct: 0 };
    }
  });

  ipcMain.handle('island:boost-pc', async () => {
    const totalMem = os.totalmem();
    const ramBeforePct = totalMem > 0 ? Math.round(((totalMem - os.freemem()) / totalMem) * 100) : 0;
    let freedBytes = 0;
    let filesDeleted = 0;

    const cleanDirSafe = (dir: string, depth = 0) => {
      if (depth > 3) return;
      let entries: fs.Dirent[] = [];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        try {
          if (entry.isDirectory()) {
            cleanDirSafe(full, depth + 1);
            try {
              fs.rmdirSync(full);
            } catch {
              // skip non-empty or locked dirs
            }
          } else {
            const st = fs.statSync(full);
            fs.unlinkSync(full);
            freedBytes += st.size;
            filesDeleted += 1;
          }
        } catch {
          // skip locked files in use by running apps
        }
      }
    };

    const localAppData = process.env.LOCALAPPDATA || '';
    const tempDirs = Array.from(
      new Set(
        [
          app.getPath('temp'),
          os.tmpdir(),
          path.join(process.env.WINDIR || 'C:\\Windows', 'Temp'),
          localAppData ? path.join(localAppData, 'Temp') : '',
          localAppData ? path.join(localAppData, 'CrashDumps') : '',
          localAppData ? path.join(localAppData, 'Microsoft', 'Windows', 'WER') : '',
        ].filter(Boolean)
      )
    );
    for (const dir of tempDirs) {
      cleanDirSafe(dir);
    }

    // Empty Recycle Bin, flush DNS & trim idle process working sets without closing any apps
    let extraFreedBytes = 0;
    await new Promise<void>((resolve) => {
      const psScript = `
        $ErrorActionPreference = 'SilentlyContinue'
        $binBytes = 0
        try {
          $shell = New-Object -ComObject Shell.Application
          $bin = $shell.NameSpace(10)
          if ($null -ne $bin) {
            foreach ($item in $bin.Items()) {
              $binBytes += [long]$item.Size
            }
          }
          Clear-RecycleBin -Force -ErrorAction SilentlyContinue | Out-Null
        } catch {}
        Write-Output "BINBYTES:$binBytes"
        ipconfig /flushdns | Out-Null
        Add-Type -TypeDefinition @"
          using System;
          using System.Runtime.InteropServices;
          public static class MemTrim {
            [DllImport("psapi.dll")] public static extern bool EmptyWorkingSet(IntPtr hProcess);
          }
"@
        Get-Process | ForEach-Object {
          try {
            if ($_.MainWindowHandle -eq [IntPtr]::Zero -and $_.ProcessName -notmatch '^(System|Idle|Registry|smss|csrss|wininit|services|lsass|dwm|explorer|electron|adyber)$') {
              [MemTrim]::EmptyWorkingSet($_.Handle) | Out-Null
            }
          } catch {}
        }
      `;
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
        { windowsHide: true, timeout: 8000 },
        (_err, stdout) => {
          const m = (stdout || '').match(/BINBYTES:(\d+)/);
          if (m) extraFreedBytes = parseInt(m[1], 10) || 0;
          resolve();
        }
      );
    });

    const ramAfterPct = totalMem > 0 ? Math.round(((totalMem - os.freemem()) / totalMem) * 100) : 0;
    const freedMb = Math.round(((freedBytes + extraFreedBytes) / (1024 * 1024)) * 10) / 10;
    return { freedMb, filesDeleted, ramBeforePct, ramAfterPct };
  });

  ipcMain.on('island:open-capture-folder', (_event, filePath: string) => {
    if (filePath && fs.existsSync(filePath)) {
      shell.showItemInFolder(filePath);
    } else {
      const capturesDir = path.join(app.getPath('pictures'), 'Captures');
      fs.mkdirSync(capturesDir, { recursive: true });
      void shell.openPath(capturesDir);
    }
  });

  let cachedApps: { name: string; target: string }[] | null = null;
  const collectStartMenuApps = async (): Promise<{ name: string; target: string }[]> => {
    if (cachedApps) return cachedApps;
    const seen = new Map<string, { name: string; target: string }>();

    // 1. Start Apps from Windows shell:AppsFolder (UWP, Store, PWAs, Start Menu)
    const { apps: startApps, appPaths } = await requestBridgeApps();
    for (const sa of startApps) {
      if (/^(uninstall|help|readme|manual|license)/i.test(sa.name)) continue;
      const key = sa.name.toLowerCase();
      if (!seen.has(key)) {
        seen.set(key, { name: sa.name, target: `appsFolder:${sa.appId}` });
      }
    }

    // 1b. Windows Registry App Paths (e.g. Google Chrome if missing from Start Menu)
    for (const ap of appPaths) {
      const key = ap.name.toLowerCase();
      if (!seen.has(key)) {
        seen.set(key, { name: ap.name, target: ap.path });
      }
    }

    // 2. Fallback Start Menu .lnk/.url scan for anything not in Get-StartApps
    const roots = [
      path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
      path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    ];
    const walk = (dir: string, depth: number) => {
      if (depth > 4) return;
      let entries: fs.Dirent[] = [];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full, depth + 1);
        } else if (/\.(lnk|url)$/i.test(entry.name)) {
          const base = entry.name.replace(/\.(lnk|url)$/i, '').trim();
          if (!base || /^(uninstall|help|readme|manual|license)/i.test(base)) continue;
          const key = base.toLowerCase();
          if (!seen.has(key)) {
            seen.set(key, { name: base, target: full });
          }
        }
      }
    };
    for (const root of roots) walk(root, 0);

    // 3. Built-in Windows tools fallback if not already present
    const builtins: [string, string][] = [
      ['Calculator', 'calc.exe'],
      ['Notepad', 'notepad.exe'],
      ['Paint', 'mspaint.exe'],
      ['Task Manager', 'taskmgr.exe'],
      ['Command Prompt', 'cmd.exe'],
      ['PowerShell', 'powershell.exe'],
      ['File Explorer', 'explorer.exe'],
      ['Control Panel', 'control.exe'],
      ['Windows Settings', 'ms-settings:'],
      ['Snipping Tool', 'ms-screenclip:'],
    ];
    for (const [name, target] of builtins) {
      if (!seen.has(name.toLowerCase())) {
        seen.set(name.toLowerCase(), { name, target });
      }
    }

    const list = Array.from(seen.values()).sort((a, b) => a.name.localeCompare(b.name));
    if (startApps.length > 0) {
      cachedApps = list;
    }
    return list;
  };

  ipcMain.handle('island:get-installed-apps', () => collectStartMenuApps());

  const expandWinEnv = (p: string) =>
    p.replace(/%([^%]+)%/g, (_m, k) => process.env[k] || _m);

  const appIconCache = new Map<string, string | null>();
  ipcMain.handle('island:get-app-icon', async (_event, target: string) => {
    const raw = (target || '').trim();
    if (!raw) return null;
    if (appIconCache.has(raw)) return appIconCache.get(raw) ?? null;

    if (raw.startsWith('appsFolder:')) {
      const appId = raw.slice('appsFolder:'.length);
      const dataUrl = await requestBridgeIcon(`shell:AppsFolder\\${appId}`);
      if (dataUrl) {
        appIconCache.set(raw, dataUrl);
        return dataUrl;
      }
      appIconCache.set(raw, null);
      return null;
    }

    let resolved = expandWinEnv(raw);
    if (/^[a-z0-9_.-]+\.exe$/i.test(resolved) && !fs.existsSync(resolved)) {
      const winDir = process.env.WINDIR || 'C:\\Windows';
      const inWin = path.join(winDir, resolved);
      const inSys = path.join(winDir, 'System32', resolved);
      if (fs.existsSync(inWin)) resolved = inWin;
      else if (fs.existsSync(inSys)) resolved = inSys;
    }

    try {
      if (!/^(https?:|ms-settings:|ms-screenclip:)/i.test(resolved)) {
        const bridgeIcon = await requestBridgeIcon(resolved);
        if (bridgeIcon) {
          appIconCache.set(raw, bridgeIcon);
          return bridgeIcon;
        }
        if (/\.lnk$/i.test(resolved)) {
          try {
            const link = shell.readShortcutLink(resolved);
            const candidates = [link.target, link.icon]
              .filter((p): p is string => Boolean(p))
              .map((p) => expandWinEnv(p))
              .filter((p) => /\.(exe|ico)$/i.test(p) && fs.existsSync(p));
            for (const candidate of candidates) {
              const linkImg = await app.getFileIcon(candidate, { size: 'normal' });
              if (!linkImg.isEmpty()) {
                const dataUrl = linkImg.toDataURL();
                appIconCache.set(raw, dataUrl);
                return dataUrl;
              }
            }
          } catch {
            // fall through to direct getFileIcon
          }
        }
        const iconImg = await app.getFileIcon(resolved, { size: 'normal' });
        if (!iconImg.isEmpty()) {
          const dataUrl = iconImg.toDataURL();
          appIconCache.set(raw, dataUrl);
          return dataUrl;
        }
      }
    } catch {
      // ignore icon lookup failure
    }
    appIconCache.set(raw, null);
    return null;
  });

  ipcMain.handle('island:get-quick-folders', () => {
    const pictures = app.getPath('pictures');
    const downloads = app.getPath('downloads');
    const documents = app.getPath('documents');
    const desktop = app.getPath('desktop');
    const home = app.getPath('home');
    const baseFolders: { name: string; path: string }[] = [
      { name: 'Downloads', path: downloads },
      { name: 'Documents', path: documents },
      { name: 'Desktop', path: desktop },
      { name: 'Pictures', path: pictures },
      { name: 'Captures', path: path.join(pictures, 'Captures') },
      { name: 'Music', path: app.getPath('music') },
      { name: 'Videos', path: app.getPath('videos') },
      { name: 'Home', path: home },
      { name: 'AppData', path: app.getPath('appData') },
      { name: 'Temp', path: app.getPath('temp') },
    ];
    const seenPaths = new Set(baseFolders.map((f) => f.path.toLowerCase()));
    for (const parent of [desktop, downloads, documents, home]) {
      try {
        const entries = fs.readdirSync(parent, { withFileTypes: true });
        for (const entry of entries) {
          if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
          const full = path.join(parent, entry.name);
          const key = full.toLowerCase();
          if (seenPaths.has(key)) continue;
          seenPaths.add(key);
          baseFolders.push({ name: entry.name, path: full });
        }
      } catch {
        // ignore unreadable directories
      }
    }
    return baseFolders;
  });

  ipcMain.handle('island:get-recent-files', () => {
    const recentDir = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Recent');
    try {
      const files = fs
        .readdirSync(recentDir, { withFileTypes: true })
        .filter((d) => d.isFile() && /\.lnk$/i.test(d.name))
        .map((d) => {
          const full = path.join(recentDir, d.name);
          let mtime = 0;
          try {
            mtime = fs.statSync(full).mtimeMs;
          } catch {
            mtime = 0;
          }
          return { name: d.name.replace(/\.lnk$/i, ''), full, mtime };
        })
        .sort((a, b) => b.mtime - a.mtime)
        .slice(0, 20);

      const results: { name: string; path: string; lnkPath: string; isDir: boolean }[] = [];
      const seen = new Set<string>();
      for (const item of files) {
        try {
          const link = shell.readShortcutLink(item.full);
          const target = link.target;
          if (!target || !fs.existsSync(target)) continue;
          const key = target.toLowerCase();
          if (seen.has(key)) continue;
          seen.add(key);
          const isDir = fs.statSync(target).isDirectory();
          results.push({
            name: path.basename(target) || item.name,
            path: target,
            lnkPath: item.full,
            isDir,
          });
          if (results.length >= 6) break;
        } catch {
          // ignore broken shortcut
        }
      }
      return results;
    } catch {
      return [];
    }
  });

  ipcMain.handle('island:open-target', async (_event, target: string) => {
    const raw = (target || '').trim();
    if (!raw) return false;
    try {
      if (raw.startsWith('cmd:')) {
        const cmdText = raw.slice(4).trim();
        if (!cmdText) return false;
        spawn('cmd.exe', ['/c', 'start', 'cmd.exe', '/k', cmdText], {
          detached: true,
          stdio: 'ignore',
        }).unref();
        return true;
      }
      if (raw.startsWith('appsFolder:')) {
        const appId = raw.slice('appsFolder:'.length);
        spawn('explorer.exe', [`shell:AppsFolder\\${appId}`], {
          detached: true,
          stdio: 'ignore',
        }).unref();
        return true;
      }
      if (raw === 'system:recycle-bin') {
        spawn('explorer.exe', ['shell:RecycleBinFolder'], { detached: true, stdio: 'ignore' }).unref();
        return true;
      }
      if (raw === 'system:lock') {
        spawn('rundll32.exe', ['user32.dll,LockWorkStation'], { detached: true, stdio: 'ignore' }).unref();
        return true;
      }
      if (raw === 'system:sleep') {
        spawn('rundll32.exe', ['powrprof.dll,SetSuspendState', '0,1,0'], { detached: true, stdio: 'ignore' }).unref();
        return true;
      }
      if (raw === 'system:shutdown') {
        spawn('shutdown.exe', ['/s', '/t', '0'], { detached: true, stdio: 'ignore' }).unref();
        return true;
      }
      if (raw === 'system:restart') {
        spawn('shutdown.exe', ['/r', '/t', '0'], { detached: true, stdio: 'ignore' }).unref();
        return true;
      }
      if (raw === 'system:signout') {
        spawn('shutdown.exe', ['/l'], { detached: true, stdio: 'ignore' }).unref();
        return true;
      }
      if (raw === 'system:empty-recycle-bin' || raw === 'system:toggle-windows-theme') {
        if (bridgeProcess?.stdin?.writable) {
          bridgeProcess.stdin.write(`${raw}\n`);
          return true;
        }
        return false;
      }
      if (/^(https?:|ms-settings:|ms-screenclip:)/i.test(raw)) {
        await shell.openExternal(raw);
        return true;
      }
      if (/^[a-z0-9_.-]+\.exe$/i.test(raw) && !fs.existsSync(raw)) {
        spawn(raw, [], { detached: true, stdio: 'ignore' }).unref();
        return true;
      }
      const expanded = raw
        .replace(/^~(?=$|[\\/])/, app.getPath('home'))
        .replace(/%([^%]+)%/g, (_, k) => process.env[k] || `%${k}%`);
      const err = await shell.openPath(expanded);
      return err === '';
    } catch {
      return false;
    }
  });

  ipcMain.on('island:open-image-editor', (_event, payload: { filePath: string; dataUrl: string }) => {
    pendingEditorImage = payload;
    if (editorWindow && !editorWindow.isDestroyed()) {
      editorWindow.focus();
      editorWindow.webContents.send('island:editor-load', payload);
      return;
    }

    editorWindow = new BrowserWindow({
      width: 960,
      height: 680,
      minWidth: 720,
      minHeight: 520,
      title: 'Adyber Island — Image Editor',
      backgroundColor: '#0c0c10',
      icon: createAppIcon(),
      skipTaskbar: false,
      autoHideMenuBar: true,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    const devUrl =
      process.env.VITE_DEV_SERVER_URL ||
      (process.argv.includes('--dev') ? 'http://127.0.0.1:5173' : undefined);
    if (devUrl) {
      const sep = devUrl.includes('?') ? '&' : '?';
      void editorWindow.loadURL(`${devUrl}${sep}mode=editor`);
    } else {
      void editorWindow.loadFile(path.resolve(__dirname, '..', 'dist', 'index.html'), {
        query: { mode: 'editor' },
      });
    }

    editorWindow.webContents.on('did-finish-load', () => {
      if (pendingEditorImage && editorWindow && !editorWindow.isDestroyed()) {
        editorWindow.webContents.send('island:editor-load', pendingEditorImage);
      }
    });

    editorWindow.on('closed', () => {
      editorWindow = null;
    });
  });

  ipcMain.handle('island:get-editor-image', () => pendingEditorImage);

  ipcMain.handle('island:editor-copy-image', async (_event, dataUrl: string) => {
    try {
      const base64 = dataUrl.split(',')[1];
      if (!base64) return false;
      const buf = Buffer.from(base64, 'base64');
      await clipboard.write([
        new ClipboardItem({ 'image/png': new Blob([new Uint8Array(buf)], { type: 'image/png' }) }),
      ]);
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle('island:editor-save-image', async (_event, dataUrl: string, filePath: string) => {
    try {
      const base64 = dataUrl.split(',')[1];
      if (!base64) return false;
      const buf = Buffer.from(base64, 'base64');
      let targetPath = filePath;
      if (!targetPath) {
        const capturesDir = path.join(app.getPath('pictures'), 'Captures');
        fs.mkdirSync(capturesDir, { recursive: true });
        targetPath = path.join(capturesDir, `Screenshot-edited-${Date.now()}.png`);
      }
      fs.writeFileSync(targetPath, buf);
      return true;
    } catch {
      return false;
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

  ipcMain.on('island:drag-clipboard-item', (event, id: string) => {
    const item = clipboardHistory.find((entry) => entry.id === id);
    if (!item) return;
    try {
      if (item.kind === 'image' && item.imageDataUrl) {
        const base64 = item.imageDataUrl.split(',')[1];
        if (!base64) return;
        const buf = Buffer.from(base64, 'base64');
        const img = nativeImage.createFromBuffer(buf);
        const pngOut = img.isEmpty() ? buf : img.toPNG();
        const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '');
        const tempFile = path.join(os.tmpdir(), `adyber-clip-${safeId}.png`);
        fs.writeFileSync(tempFile, pngOut);
        let icon = img.isEmpty()
          ? createAppIcon().resize({ width: 32, height: 32 })
          : img.resize({ width: 64 });
        if (icon.isEmpty()) {
          icon = createAppIcon().resize({ width: 32, height: 32 });
        }
        event.sender.startDrag({ file: tempFile, icon });
      } else if (item.kind === 'files' && item.files && item.files.length > 0) {
        const icon = createAppIcon().resize({ width: 32, height: 32 });
        event.sender.startDrag({ file: item.files[0], icon });
      }
    } catch {
      // Ignore native drag errors
    }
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

  // File Shelf (persistent drag-and-drop tray)
  interface StoredShelfEntry {
    path: string;
    addedAt: number;
  }
  const shelfFilePath = () => path.join(app.getPath('userData'), 'file-shelf.json');
  const loadShelfEntries = (): StoredShelfEntry[] => {
    try {
      if (!fs.existsSync(shelfFilePath())) return [];
      const raw = JSON.parse(fs.readFileSync(shelfFilePath(), 'utf8')) as unknown;
      if (!Array.isArray(raw)) return [];
      return raw.filter(
        (x): x is StoredShelfEntry =>
          Boolean(x) && typeof x === 'object' && typeof (x as StoredShelfEntry).path === 'string'
      );
    } catch {
      return [];
    }
  };
  let shelfEntries: StoredShelfEntry[] = loadShelfEntries();
  const saveShelfEntries = () => {
    try {
      fs.writeFileSync(shelfFilePath(), JSON.stringify(shelfEntries, null, 2), 'utf8');
    } catch {
      // ignore disk write error
    }
  };
  const hydrateShelfItems = () => {
    const valid: StoredShelfEntry[] = [];
    const hydrated: {
      id: string;
      name: string;
      path: string;
      sizeBytes: number;
      isDir: boolean;
      addedAt: number;
      thumbDataUrl?: string;
    }[] = [];
    for (const entry of shelfEntries) {
      try {
        if (!fs.existsSync(entry.path)) continue;
        const st = fs.statSync(entry.path);
        const isDir = st.isDirectory();
        valid.push(entry);
        let thumbDataUrl: string | undefined;
        if (!isDir && /\.(png|jpe?g|webp|gif|bmp)$/i.test(entry.path) && st.size <= 12 * 1024 * 1024) {
          const img = nativeImage.createFromPath(entry.path);
          if (!img.isEmpty()) {
            thumbDataUrl = img.resize({ width: 96 }).toDataURL();
          }
        }
        hydrated.push({
          id: entry.path,
          name: path.basename(entry.path) || entry.path,
          path: entry.path,
          sizeBytes: isDir ? 0 : st.size,
          isDir,
          addedAt: entry.addedAt,
          thumbDataUrl,
        });
      } catch {
        // skip unreadable item
      }
    }
    if (valid.length !== shelfEntries.length) {
      shelfEntries = valid;
      saveShelfEntries();
    }
    return hydrated;
  };

  ipcMain.handle('island:get-shelf-files', () => hydrateShelfItems());

  ipcMain.handle('island:add-shelf-files', (_event, paths: string[]) => {
    const incoming = Array.isArray(paths) ? paths : [];
    const now = Date.now();
    for (const p of incoming) {
      const clean = (p || '').trim();
      if (!clean || !fs.existsSync(clean)) continue;
      if (shelfEntries.some((e) => e.path.toLowerCase() === clean.toLowerCase())) continue;
      shelfEntries.unshift({ path: clean, addedAt: now });
    }
    shelfEntries = shelfEntries.slice(0, 40);
    saveShelfEntries();
    return hydrateShelfItems();
  });

  ipcMain.handle(
    'island:save-dropped-browser-image',
    async (
      _event,
      payload: { url?: string; dataUrl?: string; name?: string }
    ) => {
      try {
        const cacheDir = path.join(app.getPath('userData'), 'shelf-cache');
        if (!fs.existsSync(cacheDir)) fs.mkdirSync(cacheDir, { recursive: true });

        let buf: Buffer | null = null;
        let ext = 'png';
        let baseName = (payload.name || '').replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.[^.]+$/, '');

        const dataUrl = payload.dataUrl || (payload.url?.startsWith('data:image/') ? payload.url : '');
        if (dataUrl) {
          const m = dataUrl.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/);
          if (m) {
            ext = m[1].toLowerCase().replace('jpeg', 'jpg').replace('svg+xml', 'svg');
            buf = Buffer.from(m[2], 'base64');
          }
        } else if (payload.url && /^https?:\/\//i.test(payload.url)) {
          const res = await fetch(payload.url);
          if (res.ok) {
            const ct = (res.headers.get('content-type') || '').toLowerCase();
            if (ct.includes('jpeg') || ct.includes('jpg')) ext = 'jpg';
            else if (ct.includes('webp')) ext = 'webp';
            else if (ct.includes('gif')) ext = 'gif';
            else if (ct.includes('svg')) ext = 'svg';
            else if (ct.includes('png')) ext = 'png';
            else {
              const urlExt = payload.url.split('?')[0].match(/\.(png|jpe?g|webp|gif|bmp|svg)$/i)?.[1];
              if (urlExt) ext = urlExt.toLowerCase().replace('jpeg', 'jpg');
            }
            if (!baseName) {
              const rawName = path.basename(payload.url.split('?')[0]).replace(/\.[^.]+$/, '');
              baseName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 40);
            }
            buf = Buffer.from(await res.arrayBuffer());
          }
        }

        if (!buf || buf.length === 0) return hydrateShelfItems();
        const fileName = `${baseName || 'image'}-${Date.now()}.${ext}`;
        const outPath = path.join(cacheDir, fileName);
        fs.writeFileSync(outPath, buf);
        shelfEntries.unshift({ path: outPath, addedAt: Date.now() });
        shelfEntries = shelfEntries.slice(0, 40);
        saveShelfEntries();
      } catch {
        // ignore failed browser image fetch
      }
      return hydrateShelfItems();
    }
  );

  ipcMain.handle('island:pick-shelf-files', async () => {
    if (!mainWindow || mainWindow.isDestroyed()) return hydrateShelfItems();
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Add files to File Shelf',
      properties: ['openFile', 'multiSelections'],
    });
    if (!res.canceled && res.filePaths.length > 0) {
      const now = Date.now();
      for (const p of res.filePaths) {
        if (!fs.existsSync(p)) continue;
        if (shelfEntries.some((e) => e.path.toLowerCase() === p.toLowerCase())) continue;
        shelfEntries.unshift({ path: p, addedAt: now });
      }
      shelfEntries = shelfEntries.slice(0, 40);
      saveShelfEntries();
    }
    return hydrateShelfItems();
  });

  ipcMain.handle('island:remove-shelf-file', (_event, filePath: string) => {
    shelfEntries = shelfEntries.filter((e) => e.path.toLowerCase() !== (filePath || '').toLowerCase());
    saveShelfEntries();
    return hydrateShelfItems();
  });

  ipcMain.handle('island:clear-shelf-files', () => {
    shelfEntries = [];
    saveShelfEntries();
    return [];
  });

  ipcMain.on('island:reveal-in-folder', (_event, filePath: string) => {
    if (filePath && fs.existsSync(filePath)) {
      shell.showItemInFolder(filePath);
    }
  });

  ipcMain.on('island:drag-shelf-files', async (event, paths: string[]) => {
    const existing = (Array.isArray(paths) ? paths : []).filter((p) => p && fs.existsSync(p));
    if (existing.length === 0) return;
    try {
      let icon = createAppIcon().resize({ width: 32, height: 32 });
      const first = existing[0];
      if (/\.(png|jpe?g|webp|gif|bmp)$/i.test(first)) {
        const preview = nativeImage.createFromPath(first);
        if (!preview.isEmpty()) icon = preview.resize({ width: 64 });
      } else {
        try {
          const fileIcon = await app.getFileIcon(first, { size: 'normal' });
          if (!fileIcon.isEmpty()) icon = fileIcon;
        } catch {
          // fallback to app icon
        }
      }
      event.sender.startDrag({
        file: existing[0],
        files: existing,
        icon,
      });
    } catch {
      // ignore drag errors
    }
  });

  createOverlayWindow();
  startWindowsBridge();
  startClipboardWatcher();

  tray = new Tray(createAppIcon().resize({ width: 16, height: 16 }));
  tray.setToolTip('Adyber Island');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: 'Show Adyber Island',
        click: () => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.setOpacity(1);
            mainWindow.showInactive();
            mainWindow.setAlwaysOnTop(true, 'screen-saver', 1);
            mainWindow.moveTop();
          }
        },
      },
      {
        label: 'Screenshot',
        click: () => {
          void startScreenCaptureOverlay('screenshot');
        },
      },
      {
        label: 'QR Scanner',
        click: () => {
          void startScreenCaptureOverlay('qr');
        },
      },
      { type: 'separator' },
      {
        label: 'Quit',
        click: () => {
          bridgeProcess?.kill();
          app.quit();
        },
      },
    ])
  );
  tray.on('click', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setOpacity(1);
      mainWindow.showInactive();
      mainWindow.setAlwaysOnTop(true, 'screen-saver', 1);
      mainWindow.moveTop();
    }
  });

  screen.on('display-metrics-changed', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const primary = screen.getPrimaryDisplay();
    const x = Math.round(primary.bounds.x + (primary.bounds.width - OVERLAY_WIDTH) / 2);
    mainWindow.setPosition(x, primary.bounds.y);
  });
});

app.on('before-quit', () => {
  globalShortcut.unregisterAll();
  bridgeProcess?.kill();
  if (tray && !tray.isDestroyed()) {
    tray.destroy();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
