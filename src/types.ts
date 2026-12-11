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

export type CharacterId = 'eyes' | 'legs' | 'cat' | 'robot' | 'ghost' | 'spark' | 'none';
export type MusicBuddyStyle = 'bars' | 'bounce' | 'pulse';

export type ClosedPillSlot = 'left' | 'mid' | 'right';
export type ClosedPillItemId = 'avatar' | 'clock' | 'music' | 'weather';

export interface ClosedPillItemConfig {
  id: ClosedPillItemId;
  enabled: boolean;
  slot: ClosedPillSlot;
}

export type OpenNavTabId =
  | 'home'
  | 'clipboard'
  | 'shelf'
  | 'command'
  | 'calendar'
  | 'media'
  | 'notepad'
  | 'tools';

export interface AvatarPreset {
  id: string;
  name: string;
  desc: string;
  character: CharacterId;
  timeFormat?: 'auto' | '24h' | '12h';
  themeMode?: 'dark' | 'light' | 'system' | 'glass';
  islandColor?: string;
  accentColor?: string;
  islandShape?: 'notch' | 'pill';
  closedPillItems?: ClosedPillItemConfig[];
  extendedMenuOrder?: OpenNavTabId[];
  hiddenTabs?: OpenNavTabId[];
  showClipboard?: boolean;
  onboardingCompleted?: boolean;
}

export interface IslandHotkeys {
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
}

export interface IslandSettings {
  activeThemeId: string;
  triggerMode: 'hover' | 'click';
  character: CharacterId;
  characterSize: 'small' | 'usual' | 'large';
  eyesFollowCursor?: boolean;
  musicBuddy: MusicBuddyStyle;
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
  hotkeys: IslandHotkeys;
  importWinClipboard: boolean;
  maxClipboardItems: number;
  closedPillItems?: ClosedPillItemConfig[];
  extendedMenuOrder?: OpenNavTabId[];
  hiddenTabs?: OpenNavTabId[];
  showClipboard?: boolean;
  onboardingCompleted?: boolean;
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
  activeProcess?: string;
  isFullscreen?: boolean;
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

export interface RecordSource {
  id: string;
  name: string;
  kind: 'screen' | 'window';
  thumbnailDataUrl: string;
}

export interface RecordRegionPayload {
  sourceId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  screenWidth: number;
  screenHeight: number;
  scale: number;
}

export interface ShelfItem {
  id: string;
  name: string;
  path: string;
  sizeBytes: number;
  isDir: boolean;
  addedAt: number;
  thumbDataUrl?: string;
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
      setOpenState?: (open: boolean) => void;
      setShellRect?: (rect: { left: number; top: number; right: number; bottom: number }) => void;
      getThemes: () => Promise<IslandTheme[]>;
      getSettings: () => Promise<IslandSettings>;
      saveSettings: (settings: Partial<IslandSettings>) => Promise<IslandSettings>;
      openSettings?: () => void;
      openOnboarding?: () => void;
      closeOnboarding?: () => void;
      onSettingsUpdated?: (cb: (settings: IslandSettings) => void) => () => void;
      getRunningApps?: () => Promise<string[]>;
      onOpenTab?: (cb: (tab: string) => void) => () => void;
      quit: () => void;
      sendMediaCommand?: (cmd: string) => void;
      startScreenshot?: () => void;
      startQrScan?: () => void;
      startOcrSnip?: () => void;
      startColorPicker?: () => void;
      captureFullscreen?: () => void;
      startRecordRegion?: () => void;
      getRecordSources?: () => Promise<RecordSource[]>;
      saveRecording?: (buf: ArrayBuffer) => Promise<{ filePath: string; fileName: string } | null>;
      getStorageStats?: () => Promise<{
        drive: string;
        usedGb: number;
        totalGb: number;
        usedPct: number;
      }>;
      boostPc?: () => Promise<{
        freedMb: number;
        filesDeleted: number;
        ramBeforePct: number;
        ramAfterPct: number;
      }>;
      onRecordRegionSelected?: (cb: (payload: RecordRegionPayload) => void) => () => void;
      onRecordRegionCancelled?: (cb: () => void) => () => void;
      onToolToast?: (
        cb: (payload: { title: string; subtitle?: string; swatch?: string }) => void
      ) => () => void;
      getInstalledApps?: () => Promise<{ name: string; target: string }[]>;
      getAppIcon?: (target: string) => Promise<string | null>;
      getQuickFolders?: () => Promise<{ name: string; path: string }[]>;
      getRecentFiles?: () => Promise<{ name: string; path: string; lnkPath: string; isDir: boolean }[]>;
      openTarget?: (target: string) => Promise<boolean>;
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
      startDragClipboardItem?: (id: string) => void;
      togglePinClipboardItem?: (id: string) => Promise<ClipboardEntry[]>;
      deleteClipboardItem?: (id: string) => Promise<ClipboardEntry[]>;
      clearClipboardHistory?: () => Promise<ClipboardEntry[]>;
      onClipboardCopied?: (cb: (entry: ClipboardEntry) => void) => () => void;
      onClipboardUpdated?: (cb: (items: ClipboardEntry[]) => void) => () => void;
      getPathForDroppedFile?: (file: File) => string;
      getShelfFiles?: () => Promise<ShelfItem[]>;
      addShelfFiles?: (paths: string[]) => Promise<ShelfItem[]>;
      saveDroppedBrowserImage?: (payload: {
        url?: string;
        dataUrl?: string;
        name?: string;
      }) => Promise<ShelfItem[]>;
      pickShelfFiles?: () => Promise<ShelfItem[]>;
      removeShelfFile?: (filePath: string) => Promise<ShelfItem[]>;
      clearShelfFiles?: () => Promise<ShelfItem[]>;
      revealInFolder?: (filePath: string) => void;
      startDragShelfFiles?: (paths: string[]) => void;
    };
  }
}
