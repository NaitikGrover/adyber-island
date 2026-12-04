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
  media: MediaSessionState | null;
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
      onCursorMove?: (cb: (pos: { dx: number; dy: number }) => void) => () => void;
      onSystemState?: (cb: (state: SystemTelemetryState) => void) => () => void;
    };
  }
}
