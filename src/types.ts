export interface IslandThemeTokens {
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
}

export interface IslandTheme {
  id: string;
  name: string;
  author?: string;
  version?: string;
  description?: string;
  tokens: IslandThemeTokens;
}

export interface IslandSettings {
  activeThemeId: string;
  triggerMode: 'hover' | 'click';
}

export interface MediaSessionState {
  title: string;
  artist: string;
  sourceApp: string;
  isPlaying: boolean;
  positionSec: number;
  durationSec: number;
  thumbnail: string | null;
}

export interface SystemTelemetryState {
  cpuPct: number;
  ramPct: number;
  gpuPct: number;
  netDownBps: number;
  netUpBps: number;
  volumePct: number;
  brightnessPct: number;
  wifiSsid: string;
  wifiEnabled?: boolean;
  bluetoothCount: number;
  bluetoothEnabled?: boolean;
  airplaneMode?: boolean;
  hotspotEnabled?: boolean;
  battery: {
    hasBattery: boolean;
    pct: number;
    charging: boolean;
  };
  weather: {
    tempC: number;
    code: number;
  } | null;
  media: MediaSessionState | null;
}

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

declare global {
  interface Window {
    islandAPI?: {
      setIgnoreMouseEvents: (ignore: boolean) => void;
      getThemes: () => Promise<IslandTheme[]>;
      getSettings: () => Promise<IslandSettings>;
      saveSettings: (settings: Partial<IslandSettings>) => Promise<IslandSettings>;
      quit: () => void;
      sendMediaCommand?: (cmd: string) => void;
      startScreenshot?: () => void;
      startQrScan?: () => void;
      onScreenshotSaved?: (
        cb: (payload: { filePath: string; dataUrl: string }) => void
      ) => () => void;
      openCaptureFolder?: (filePath: string) => void;
      openImageEditor?: (payload: { filePath: string; dataUrl: string }) => void;
      getEditorImage?: () => Promise<{ filePath: string; dataUrl: string } | null>;
      onEditorLoad?: (
        cb: (payload: { filePath: string; dataUrl: string }) => void
      ) => () => void;
      editorCopyImage?: (dataUrl: string) => Promise<boolean>;
      editorSaveImage?: (dataUrl: string, filePath: string) => Promise<boolean>;
      setSoftwareBrightness?: (pct: number) => void;
      onCursorMove?: (cb: (pos: { dx: number; dy: number }) => void) => () => void;
      onSystemState?: (cb: (state: SystemTelemetryState) => void) => () => void;
      getClipboardHistory?: () => Promise<ClipboardEntry[]>;
      copyClipboardItem?: (id: string) => Promise<boolean>;
      togglePinClipboardItem?: (id: string) => Promise<ClipboardEntry[]>;
      deleteClipboardItem?: (id: string) => Promise<ClipboardEntry[]>;
      clearClipboardHistory?: () => Promise<ClipboardEntry[]>;
      onClipboardCopied?: (cb: (entry: ClipboardEntry) => void) => () => void;
      onClipboardUpdated?: (cb: (items: ClipboardEntry[]) => void) => () => void;
    };
  }
}
