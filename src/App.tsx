import { useEffect, useMemo, useRef, useState } from 'react';
import obsidianBlackTheme from '../themes/obsidian-black.json';
import midnightGlassTheme from '../themes/midnight-glass.json';
import { AnimatedEyes, type EyeMood } from './components/AnimatedEyes';
import { SquigglyMediaBar } from './components/SquigglyMediaBar';
import { fetchLyrics, type LyricsResult } from './utils/lyrics';
import CalendarTimerPanel, { formatStopwatchClock, formatTimerClock } from './CalendarTimerPanel';
import NotepadPanel from './NotepadPanel';
import CommandPanel from './CommandPanel';
import FileShelfPanel, { processDroppedDataTransfer } from './FileShelfPanel';
import ScreenRecorderPanel from './ScreenRecorderPanel';
import type {
  ClipboardEntry,
  IslandSettings,
  IslandTheme,
  RecordRegionPayload,
  ShelfItem,
  SystemTelemetryState,
} from './types';

type OpenTab = 'home' | 'clipboard' | 'command' | 'calendar' | 'media' | 'notepad' | 'tools' | 'shelf' | 'settings';

const BUNDLED_THEMES: IslandTheme[] = [
  obsidianBlackTheme as IslandTheme,
  midnightGlassTheme as IslandTheme,
];

const FALLBACK_THEME: IslandTheme = BUNDLED_THEMES[0];

function applyThemeTokens(theme: IslandTheme) {
  const root = document.documentElement;
  const t = theme.tokens;
  root.style.setProperty('--island-bg', t.surfaceBg);
  root.style.setProperty('--island-border', t.surfaceBorder);
  root.style.setProperty('--island-shadow', t.surfaceShadow);
  root.style.setProperty('--island-glow', t.surfaceGlow);
  root.style.setProperty('--island-text-primary', t.textPrimary);
  root.style.setProperty('--island-text-secondary', t.textSecondary);
  root.style.setProperty('--island-accent', t.accent);
  root.style.setProperty('--island-pill-radius', t.pillRadius);
  root.style.setProperty('--island-open-radius', t.expandedRadius);
  root.style.setProperty('--island-closed-w', t.closedWidth);
  root.style.setProperty('--island-closed-h', t.closedHeight);
  root.style.setProperty('--island-open-w', t.expandedWidth);
  root.style.setProperty('--island-open-h', t.expandedHeight);
  root.style.setProperty('--island-blur', t.backdropBlur);
}

function HorizontalPillSlider({
  label,
  value,
  min = 0,
  icon,
  onChange,
  onCommit,
}: {
  label: string;
  value: number;
  min?: number;
  icon: React.ReactNode;
  onChange: (val: number) => void;
  onCommit?: (val: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);

  const calcPct = (clientX: number) => {
    const el = ref.current;
    if (!el) return value;
    const rect = el.getBoundingClientRect();
    const raw = (clientX - rect.left) / rect.width;
    const clamped = Math.max(0, Math.min(1, raw));
    return Math.round(min + clamped * (100 - min));
  };

  const fillPct = Math.max(0, Math.min(100, ((value - min) / (100 - min)) * 100));

  return (
    <div className="cc-hslider">
      <div className="cc-hslider-header">
        <span className="cc-hslider-left">
          {icon}
          <span>{label}</span>
        </span>
        <span className="cc-hslider-pct">{value}%</span>
      </div>
      <div
        ref={ref}
        className={`cc-hslider-track ${dragging ? 'dragging' : ''}`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          setDragging(true);
          onChange(calcPct(e.clientX));
        }}
        onPointerMove={(e) => {
          if (!dragging) return;
          onChange(calcPct(e.clientX));
        }}
        onPointerUp={(e) => {
          setDragging(false);
          onCommit?.(calcPct(e.clientX));
        }}
        onPointerCancel={() => setDragging(false)}
      >
        <div className="cc-hslider-fill" style={{ width: `${fillPct}%` }} />
        <div className="cc-hslider-thumb" style={{ left: `${fillPct}%` }} />
      </div>
    </div>
  );
}

function formatTime(date: Date, timeFormat: 'auto' | '24h' | '12h' = '12h'): string {
  if (timeFormat === '24h') {
    return date.toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }
  if (timeFormat === 'auto') {
    return date
      .toLocaleTimeString(undefined, {
        hour: 'numeric',
        minute: '2-digit',
      })
      .replace(/\s*(AM|PM)$/i, '');
  }
  return date
    .toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
    .replace(/\s*(AM|PM)$/i, '');
}

function isHexLight(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(11, 11, 14, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function CharacterAvatar({
  character,
  mood,
  trackCursor = true,
}: {
  character: IslandSettings['character'];
  mood: EyeMood;
  trackCursor?: boolean;
}) {
  if (character === 'none') return null;
  if (character === 'eyes') {
    return <AnimatedEyes mood={mood} size={10} trackCursor={trackCursor} />;
  }
  if (character === 'legs') {
    return (
      <svg width="24" height="12" viewBox="0 0 24 12" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round">
        <path d="M4 8.5c1.5-3 4.5-3 6 0" />
        <path d="M14 8.5c1.5-3 4.5-3 6 0" />
      </svg>
    );
  }
  const iconPx = 15;
  if (character === 'cat') {
    return (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 5c.67 0 1.35.09 2 .26 1.78-2 5.03-2.84 6.42-2.26 1.4.58-.42 7-.42 7 .57 1.07 1 2.24 1 3.44C21 17.9 16.97 21 12 21s-9-3.1-9-7.56c0-1.25.5-2.4 1-3.44 0 0-1.89-6.42-.5-7 1.39-.58 4.72.23 6.5 2.23A9.04 9.04 0 0 1 12 5Z" />
        <path d="M8 14v.5M16 14v.5" />
      </svg>
    );
  }
  if (character === 'robot') {
    return (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="4" y="8" width="16" height="12" rx="3" />
        <path d="M12 4v4M9 13h.01M15 13h.01M9 17h6" />
      </svg>
    );
  }
  if (character === 'ghost') {
    return (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 10h.01M15 10h.01M12 2a8 8 0 0 0-8 8v12l3-3 2.5 2.5L12 19l2.5 2.5L17 19l3 3V10a8 8 0 0 0-8-8Z" />
      </svg>
    );
  }
  return (
    <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m12 3 1.9 5.8H20l-4.9 3.6 1.9 5.8L12 14.6 7 18.2l1.9-5.8L4 8.8h6.1Z" />
    </svg>
  );
}

function formatCountdown(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function NavIcon({ id }: { id: OpenTab | 'pin' }) {
  const common = {
    width: 15,
    height: 15,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.9,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };

  switch (id) {
    case 'home':
      return (
        <svg {...common}>
          <path d="M3 10.5 12 3l9 7.5" />
          <path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" />
        </svg>
      );
    case 'clipboard':
      return (
        <svg {...common}>
          <rect x="8" y="2" width="8" height="4" rx="1" />
          <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
          <path d="M9 12h6M9 16h4" />
        </svg>
      );
    case 'shelf':
      return (
        <svg {...common}>
          <path d="M22 12h-6l-2 3h-4l-2-3H2" />
          <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
        </svg>
      );
    case 'command':
      return (
        <svg {...common}>
          <polyline points="4 17 10 11 4 5" />
          <line x1="12" y1="19" x2="20" y2="19" />
        </svg>
      );
    case 'calendar':
      return (
        <svg {...common}>
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <line x1="16" y1="2" x2="16" y2="6" />
          <line x1="8" y1="2" x2="8" y2="6" />
          <line x1="3" y1="10" x2="21" y2="10" />
        </svg>
      );
    case 'media':
      return (
        <svg {...common}>
          <path d="M12 3v18M8 7v10M4 10v4M16 7v10M20 10v4" />
        </svg>
      );
    case 'notepad':
      return (
        <svg {...common}>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <path d="M14 2v6h6" />
          <path d="M8 13h8M8 17h5" />
        </svg>
      );
    case 'tools':
      return (
        <svg {...common}>
          <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76Z" />
        </svg>
      );
    case 'pin':
      return (
        <svg {...common}>
          <path d="m12 17 0 5" />
          <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
        </svg>
      );
    case 'settings':
      return (
        <svg {...common}>
          <path d="M4 8h10M18 8h2M14 5v6M4 16h2M10 16h10M6 13v6" />
        </svg>
      );
  }
}

export default function App() {
  const [isOpen, setIsOpen] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const [activeTab, setActiveTab] = useState<OpenTab>('home');
  const [commandFocusNonce, setCommandFocusNonce] = useState(0);
  const [toolToast, setToolToast] = useState<{
    title: string;
    subtitle?: string;
    swatch?: string;
    filePath?: string;
  } | null>(null);
  const toolToastTimerRef = useRef<number | null>(null);
  const [eyeMood, setEyeMood] = useState<EyeMood>('normal');
  const [now, setNow] = useState(() => new Date());
  const [closedWidth, setClosedWidth] = useState<number>(150);
  const closedBarRef = useRef<HTMLDivElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);

  const [systemState, setSystemState] = useState<SystemTelemetryState>({
    cpuPct: 0,
    ramPct: 0,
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
    weather: null,
    media: null,
  });

  const [localVolume, setLocalVolume] = useState(50);
  const holdVolumeUntilRef = useRef(0);
  const lastVolSendRef = useRef(0);

  const [softwareBrightness, setSoftwareBrightness] = useState(100);
  const [localHwBrightness, setLocalHwBrightness] = useState<number | null>(null);
  const holdBrightUntilRef = useRef(0);
  const lastBrightSendRef = useRef(0);

  const [localWifiOn, setLocalWifiOn] = useState(false);
  const [localBtOn, setLocalBtOn] = useState(false);
  const [localAirplaneOn, setLocalAirplaneOn] = useState(false);
  const [localHotspotOn, setLocalHotspotOn] = useState(false);
  const holdRadiosUntilRef = useRef(0);

  const [confirmPowerAction, setConfirmPowerAction] = useState<'restart' | 'shutdown' | null>(null);
  const confirmPowerTimerRef = useRef<number | null>(null);

  const handlePowerClick = (action: 'lock' | 'sleep' | 'restart' | 'shutdown') => {
    if (action === 'lock' || action === 'sleep') {
      window.islandAPI?.sendMediaCommand?.(`system:${action}`);
      return;
    }
    if (confirmPowerAction === action) {
      setConfirmPowerAction(null);
      if (confirmPowerTimerRef.current) window.clearTimeout(confirmPowerTimerRef.current);
      window.islandAPI?.sendMediaCommand?.(`system:${action}`);
      return;
    }
    setConfirmPowerAction(action);
    if (confirmPowerTimerRef.current) window.clearTimeout(confirmPowerTimerRef.current);
    confirmPowerTimerRef.current = window.setTimeout(() => {
      setConfirmPowerAction(null);
    }, 3000);
  };

  const [clipboardItems, setClipboardItems] = useState<ClipboardEntry[]>([]);
  const [shelfItems, setShelfItems] = useState<ShelfItem[]>([]);
  const [isShellDragOver, setIsShellDragOver] = useState(false);
  const [showRecorderPicker, setShowRecorderPicker] = useState(false);
  const [boostingPc, setBoostingPc] = useState(false);
  const [boostStage, setBoostStage] = useState('');
  const [storageStats, setStorageStats] = useState<{
    drive: string;
    usedGb: number;
    totalGb: number;
    usedPct: number;
  }>({ drive: 'C:', usedGb: 0, totalGb: 0, usedPct: 0 });
  const [boostResult, setBoostResult] = useState<{
    freedMb: number;
    filesDeleted: number;
    ramBeforePct: number;
    ramAfterPct: number;
  } | null>(null);

  useEffect(() => {
    window.islandAPI?.getStorageStats?.().then((s) => {
      if (s) setStorageStats(s);
    });
  }, []);

  useEffect(() => {
    if (activeTab === 'tools') {
      window.islandAPI?.getStorageStats?.().then((s) => {
        if (s) setStorageStats(s);
      });
    }
  }, [activeTab]);
  const [recordIncludeMic, setRecordIncludeMic] = useState(false);
  const [recordingStatus, setRecordingStatus] = useState<'idle' | 'recording' | 'paused'>('idle');
  const [recordingSec, setRecordingSec] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordStreamsRef = useRef<MediaStream[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordCanvasCleanupRef = useRef<(() => void) | null>(null);
  const recordMicRef = useRef(false);
  recordMicRef.current = recordIncludeMic;
  const [clipboardQuery, setClipboardQuery] = useState('');
  const [selectedClipIdx, setSelectedClipIdx] = useState(0);
  const [savedClipId, setSavedClipId] = useState<string | null>(null);
  const [copiedClipId, setCopiedClipId] = useState<string | null>(null);
  const formatRelativeAgo = (ts: number) => {
    const mins = Math.max(0, Math.floor((Date.now() - ts) / 60000));
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins} min`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs} hr`;
    return formatTime(new Date(ts));
  };
  const draggingClipRef = useRef(false);
  const [copiedToast, setCopiedToast] = useState<ClipboardEntry | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [screenshotToast, setScreenshotToast] = useState<{
    filePath: string;
    dataUrl: string;
  } | null>(null);
  const shotToastTimerRef = useRef<number | null>(null);

  const [timerTotalSec, setTimerTotalSec] = useState(30 * 60);
  const [timerRemainingSec, setTimerRemainingSec] = useState(30 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerDone, setTimerDone] = useState(false);

  const [swElapsedMs, setSwElapsedMs] = useState(0);
  const [swRunning, setSwRunning] = useState(false);
  const swBaseRef = useRef(0);
  const swStartRef = useRef(0);

  const [showClockInTimer, setShowClockInTimer] = useState(false);

  const [lyrics, setLyrics] = useState<LyricsResult>({ synced: null, plain: null });
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const [liveLyricsPos, setLiveLyricsPos] = useState(0);
  const [lyricsTint, setLyricsTint] = useState<[number, number, number] | null>(null);
  const [lyricsExpanded, setLyricsExpanded] = useState(false);
  const [lyricsAutoFollow, setLyricsAutoFollow] = useState(true);
  const lyricsBasePosRef = useRef(0);
  const lyricsBaseWallRef = useRef(Date.now());
  const activeLyricRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!window.islandAPI?.onSystemState) return;
    return window.islandAPI.onSystemState((next) => {
      setSystemState(next);
      if (Date.now() >= holdVolumeUntilRef.current) {
        setLocalVolume(next.volumePct);
      }
      if (next.brightnessPct >= 0 && Date.now() >= holdBrightUntilRef.current) {
        setLocalHwBrightness(next.brightnessPct);
      }
      if (Date.now() >= holdRadiosUntilRef.current) {
        setLocalWifiOn(Boolean(next.wifiEnabled ?? next.wifiSsid));
        setLocalBtOn(Boolean(next.bluetoothEnabled ?? next.bluetoothCount > 0));
        setLocalAirplaneOn(Boolean(next.airplaneMode));
        setLocalHotspotOn(Boolean(next.hotspotEnabled));
      }
    });
  }, []);

  useEffect(() => {
    window.islandAPI?.getClipboardHistory?.().then((items) => {
      if (Array.isArray(items)) setClipboardItems(items);
    });
    window.islandAPI?.getShelfFiles?.().then((items) => {
      if (Array.isArray(items)) setShelfItems(items);
    });

    const unsubUpdate = window.islandAPI?.onClipboardUpdated?.((items) => {
      if (Array.isArray(items)) setClipboardItems(items);
    });

    const unsubCopied = window.islandAPI?.onClipboardCopied?.((entry) => {
      setCopiedToast(entry);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => {
        setCopiedToast(null);
      }, 2800);
    });

    const unsubShot = window.islandAPI?.onScreenshotSaved?.((payload) => {
      setCopiedToast(null);
      setIsOpen(false);
      setScreenshotToast(payload);
      if (shotToastTimerRef.current) window.clearTimeout(shotToastTimerRef.current);
      shotToastTimerRef.current = window.setTimeout(() => {
        setScreenshotToast(null);
      }, 6500);
    });

    return () => {
      unsubUpdate?.();
      unsubCopied?.();
      unsubShot?.();
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (shotToastTimerRef.current) window.clearTimeout(shotToastTimerRef.current);
    };
  }, []);

  const [themes, setThemes] = useState<IslandTheme[]>(BUNDLED_THEMES);
  const [settings, setSettings] = useState<IslandSettings>({
    activeThemeId: 'obsidian-black',
    triggerMode: 'hover',
    character: 'eyes',
    characterSize: 'usual',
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
    },
    importWinClipboard: true,
    maxClipboardItems: 50,
  });
  const [isHovered, setIsHovered] = useState(false);
  const openDelayTimerRef = useRef<number | null>(null);
  const closeDelayTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setTimerRemainingSec((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          setTimerDone(true);
          try {
            const ctx = new AudioContext();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.value = 880;
            gain.gain.setValueAtTime(0.08, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start();
            osc.stop(ctx.currentTime + 0.55);
          } catch {
            // Ignore audio context errors
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  useEffect(() => {
    if (!swRunning) return;
    const id = window.setInterval(() => {
      setSwElapsedMs(swBaseRef.current + (Date.now() - swStartRef.current));
    }, 100);
    return () => window.clearInterval(id);
  }, [swRunning]);

  useEffect(() => {
    if (!timerRunning || swRunning) {
      setShowClockInTimer(false);
      return;
    }
    let hideTimeout: number | null = null;
    const cycleId = window.setInterval(() => {
      setShowClockInTimer(true);
      hideTimeout = window.setTimeout(() => {
        setShowClockInTimer(false);
      }, 3000);
    }, 30000);
    return () => {
      window.clearInterval(cycleId);
      if (hideTimeout) window.clearTimeout(hideTimeout);
    };
  }, [timerRunning, swRunning]);

  useEffect(() => {
    if (isOpen) return;
    const el = closedBarRef.current;
    if (!el) return;

    const updateWidth = () => {
      setClosedWidth(Math.max(72, Math.ceil(el.offsetWidth)));
    };
    updateWidth();

    const observer = new ResizeObserver(() => {
      if (!timerRunning && !swRunning) updateWidth();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [
    isOpen,
    eyeMood,
    systemState.media?.isPlaying,
    copiedToast,
    screenshotToast,
    toolToast,
    recordingStatus,
    timerRunning,
    swRunning,
    showClockInTimer,
    settings.character,
    settings.characterSize,
    settings.closedPillItems,
    systemState.weather?.tempC,
    settings.timeFormat,
    settings.musicBuddy,
  ]);

  useEffect(() => {
    async function init() {
      if (!window.islandAPI) return;
      const [loadedThemes, loadedSettings] = await Promise.all([
        window.islandAPI.getThemes(),
        window.islandAPI.getSettings(),
      ]);
      if (loadedThemes.length > 0) {
        const bundledIds = new Set(BUNDLED_THEMES.map((t) => t.id));
        const customThemes = loadedThemes.filter((t) => !bundledIds.has(t.id));
        setThemes([...BUNDLED_THEMES, ...customThemes]);
      }
      setSettings(loadedSettings);
    }
    init();

    const unsubSettings = window.islandAPI?.onSettingsUpdated?.((next) => {
      setSettings(next);
    });
    const triggerToolToast = (payload: { title: string; subtitle?: string; swatch?: string }) => {
      setToolToast(payload);
      if (toolToastTimerRef.current) window.clearTimeout(toolToastTimerRef.current);
      toolToastTimerRef.current = window.setTimeout(() => {
        setToolToast(null);
      }, 2400);
    };

    const unsubToolToast = window.islandAPI?.onToolToast?.((payload) => {
      triggerToolToast(payload);
    });

    const unsubTab = window.islandAPI?.onOpenTab?.((tab) => {
      if (tab === 'toggle') {
        setIsOpen((prev) => !prev);
      } else if (tab === 'clipboard') {
        setIsOpen(true);
        setActiveTab('clipboard');
      } else if (tab === 'command') {
        setIsOpen(true);
        setActiveTab('command');
        setCommandFocusNonce((n) => n + 1);
      } else if (tab === 'notepad') {
        setIsOpen(true);
        setActiveTab('notepad');
      } else if (tab === 'recorder') {
        setIsOpen(true);
        setActiveTab('tools');
        setShowRecorderPicker(true);
      }
    });
    return () => {
      unsubSettings?.();
      unsubToolToast?.();
      unsubTab?.();
    };
  }, []);

  const activeTheme = useMemo(
    () => themes.find((t) => t.id === settings.activeThemeId) ?? themes[0] ?? FALLBACK_THEME,
    [themes, settings.activeThemeId]
  );

  useEffect(() => {
    applyThemeTokens(activeTheme);
  }, [activeTheme]);

  const updateSettings = async (patch: Partial<IslandSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    if (window.islandAPI) {
      await window.islandAPI.saveSettings(patch);
    }
  };

  const handleMouseEnter = () => {
    setIsHovered(true);
    window.islandAPI?.setIgnoreMouseEvents(false);
    if (closeDelayTimerRef.current) {
      window.clearTimeout(closeDelayTimerRef.current);
      closeDelayTimerRef.current = null;
    }
    if (
      settings.triggerMode === 'hover' &&
      !copiedToast &&
      !screenshotToast &&
      !toolToast &&
      recordingStatus === 'idle'
    ) {
      const delay = Math.max(0, settings.openDelayMs ?? 150);
      if (delay === 0) {
        setIsOpen(true);
      } else {
        openDelayTimerRef.current = window.setTimeout(() => {
          setIsOpen(true);
        }, delay);
      }
    }
  };

  const handleMouseLeave = () => {
    setIsHovered(false);
    if (draggingClipRef.current) return;
    window.islandAPI?.setIgnoreMouseEvents(true);
    if (openDelayTimerRef.current) {
      window.clearTimeout(openDelayTimerRef.current);
      openDelayTimerRef.current = null;
    }
    if (settings.triggerMode === 'hover' && !isPinned) {
      const delay = Math.max(0, settings.closeDelayMs ?? 350);
      if (delay === 0) {
        setIsOpen(false);
      } else {
        closeDelayTimerRef.current = window.setTimeout(() => {
          setIsOpen(false);
        }, delay);
      }
    }
  };

  const handleShellClick = () => {
    if (
      settings.triggerMode === 'click' &&
      !isOpen &&
      !copiedToast &&
      !screenshotToast &&
      !toolToast &&
      recordingStatus === 'idle'
    ) {
      setIsOpen(true);
    }
  };

  const TAB_LABELS: Record<Exclude<OpenTab, 'settings'>, string> = {
    home: 'Home',
    clipboard: 'Clipboard',
    shelf: 'File Shelf',
    command: 'Command',
    calendar: 'Calendar',
    media: 'Media',
    notepad: 'Notepad',
    tools: 'Tools',
  };
  const baseOrder = settings.extendedMenuOrder?.length
    ? settings.extendedMenuOrder
    : (['home', 'clipboard', 'shelf', 'command', 'calendar', 'media', 'notepad', 'tools'] as const);
  const hiddenSet = new Set(settings.hiddenTabs ?? []);
  if (settings.showClipboard === false) hiddenSet.add('clipboard');
  const navItems: { id: OpenTab; label: string }[] = baseOrder
    .filter((id) => !hiddenSet.has(id))
    .map((id) => ({ id, label: TAB_LABELS[id] || id }));

  useEffect(() => {
    if (activeTab !== 'settings' && hiddenSet.has(activeTab as Exclude<OpenTab, 'settings'>)) {
      const firstVisible = navItems[0]?.id ?? 'home';
      if (firstVisible !== activeTab) setActiveTab(firstVisible);
    }
  }, [settings.hiddenTabs, settings.showClipboard, activeTab]);

  const media = systemState.media;
  const mediaDuration = media?.durationSec ?? 0;
  const mediaPosition = Math.min(media?.positionSec ?? 0, mediaDuration || 0);

  // Sync live lyric timestamp monotonically while playing (avoid snapping back on polls)
  useEffect(() => {
    const nowMs = Date.now();
    const expected = media?.isPlaying
      ? lyricsBasePosRef.current + (nowMs - lyricsBaseWallRef.current) / 1000
      : lyricsBasePosRef.current;
    if (!media?.isPlaying || Math.abs(mediaPosition - expected) > 0.75) {
      lyricsBasePosRef.current = mediaPosition;
      lyricsBaseWallRef.current = nowMs;
      setLiveLyricsPos(mediaPosition);
    }
  }, [mediaPosition, media?.isPlaying]);

  useEffect(() => {
    const thumb = media?.thumbnail;
    if (!thumb) {
      setLyricsTint(null);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      try {
        const c = document.createElement('canvas');
        c.width = 16;
        c.height = 16;
        const ctx = c.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, 16, 16);
        const data = ctx.getImageData(0, 0, 16, 16).data;
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let weightSum = 0;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const sat = max === 0 ? 0 : (max - min) / max;
          const lum = (r + g + b) / 3;
          if (lum < 18 || lum > 242) continue;
          const w = 0.3 + sat * 1.4;
          rSum += r * w;
          gSum += g * w;
          bSum += b * w;
          weightSum += w;
        }
        if (weightSum > 0) {
          setLyricsTint([
            Math.round(rSum / weightSum),
            Math.round(gSum / weightSum),
            Math.round(bSum / weightSum),
          ]);
        } else {
          setLyricsTint(null);
        }
      } catch {
        setLyricsTint(null);
      }
    };
    img.src = thumb;
    return () => {
      cancelled = true;
    };
  }, [media?.thumbnail]);

  useEffect(() => {
    if (!media?.isPlaying) return;
    lyricsBaseWallRef.current = Date.now();
    const id = window.setInterval(() => {
      const elapsed = (Date.now() - lyricsBaseWallRef.current) / 1000;
      setLiveLyricsPos(lyricsBasePosRef.current + elapsed);
    }, 100);
    return () => {
      lyricsBasePosRef.current += (Date.now() - lyricsBaseWallRef.current) / 1000;
      window.clearInterval(id);
    };
  }, [media?.isPlaying]);

  // Fetch synced lyrics whenever track changes
  const trackKey = media ? `${media.title}|${media.artist}` : '';
  useEffect(() => {
    if (!media?.title) {
      setLyrics({ synced: null, plain: null });
      return;
    }
    let cancelled = false;
    setLyricsLoading(true);
    void fetchLyrics(media.title, media.artist || '', media.durationSec).then((res) => {
      if (!cancelled) {
        setLyrics(res);
        setLyricsLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [trackKey]);

  const activeLyricIndex = useMemo(() => {
    if (!lyrics.synced || lyrics.synced.length === 0) return -1;
    let idx = -1;
    for (let i = 0; i < lyrics.synced.length; i++) {
      if (lyrics.synced[i].timeSec <= liveLyricsPos + 0.08) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [lyrics.synced, liveLyricsPos]);

  useEffect(() => {
    if (activeTab === 'media' && lyricsAutoFollow && activeLyricRef.current) {
      activeLyricRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLyricIndex, activeTab, lyricsAutoFollow, lyricsExpanded]);

  const filteredClipboardItems = useMemo(() => {
    const q = clipboardQuery.trim().toLowerCase();
    if (!q) return clipboardItems;
    return clipboardItems.filter((item) => {
      if (item.preview.toLowerCase().includes(q)) return true;
      if (item.text && item.text.toLowerCase().includes(q)) return true;
      if (item.files && item.files.some((f) => f.toLowerCase().includes(q))) return true;
      return false;
    });
  }, [clipboardItems, clipboardQuery]);

  const chosenProcessList = useMemo(
    () =>
      (settings.chosenApps || '')
        .split(/\r?\n/)
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean),
    [settings.chosenApps]
  );

  const activeProc = (systemState.activeProcess || '').toLowerCase();
  const isChosenAppMatch =
    chosenProcessList.length > 0 &&
    chosenProcessList.some((p) => p === activeProc || activeProc.startsWith(p.replace(/\.exe$/, '')));

  const hiddenByChosenApps =
    chosenProcessList.length > 0 &&
    (settings.chosenAppsMode === 'hide' ? isChosenAppMatch : !isChosenAppMatch);

  const hiddenByFullscreen = settings.hideInFullscreen && Boolean(systemState.isFullscreen);
  const shouldTuck = hiddenByFullscreen || hiddenByChosenApps || settings.autoHide;
  const isTucked =
    shouldTuck && !isOpen && !isHovered && !copiedToast && !screenshotToast && !toolToast;

  const systemPrefersLight =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-color-scheme: light)').matches;
  const isGlassUi = settings.themeMode === 'glass';
  const effectiveLightMode =
    settings.islandColor
      ? isHexLight(settings.islandColor)
      : settings.themeMode === 'light' || (settings.themeMode === 'system' && systemPrefersLight);

  const surfaceOpacity = isOpen
    ? 1 - (settings.openTransparency ?? 0) / 100
    : 1 - (settings.foldedTransparency ?? 0) / 100;

  const baseSurfaceHex = settings.islandColor || (effectiveLightMode ? '#f2f3f7' : '#0b0b0e');
  const accentHex = settings.accentColor || '#ffffff';
  const accentIsLight = isHexLight(accentHex);
  const dynamicShellStyle: React.CSSProperties = {
    ...(isOpen ? {} : { width: `${closedWidth}px` }),
    ['--island-bg' as string]: isGlassUi
      ? hexToRgba(settings.islandColor || '#161a24', Math.max(0.22, 0.48 * surfaceOpacity))
      : hexToRgba(baseSurfaceHex, Math.max(0.18, surfaceOpacity)),
    ['--island-text-primary' as string]: effectiveLightMode ? '#0b0b0e' : '#f5f5f7',
    ['--island-text-secondary' as string]: effectiveLightMode
      ? 'rgba(11, 11, 14, 0.65)'
      : 'rgba(245, 245, 247, 0.62)',
    ['--island-accent' as string]: accentHex,
    ['--island-accent-fg' as string]: accentIsLight ? '#0b0b0e' : '#ffffff',
  };

  const cleanupRecordingResources = () => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    recordCanvasCleanupRef.current?.();
    recordCanvasCleanupRef.current = null;
    for (const s of recordStreamsRef.current) {
      s.getTracks().forEach((t) => t.stop());
    }
    recordStreamsRef.current = [];
    mediaRecorderRef.current = null;
    recordChunksRef.current = [];
  };

  const startRecording = async (sourceId: string, region?: RecordRegionPayload) => {
    if (mediaRecorderRef.current) return;
    try {
      const desktopStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          mandatory: {
            chromeMediaSource: 'desktop',
            chromeMediaSourceId: sourceId,
          },
        } as unknown as MediaTrackConstraints,
      });
      recordStreamsRef.current.push(desktopStream);

      let outputStream: MediaStream = desktopStream;
      if (region) {
        const video = document.createElement('video');
        video.srcObject = desktopStream;
        video.muted = true;
        await video.play();
        await new Promise<void>((resolve) => {
          if (video.videoWidth > 0) resolve();
          else video.onloadedmetadata = () => resolve();
        });

        const canvas = document.createElement('canvas');
        const outW = Math.max(2, Math.round(region.width * region.scale));
        const outH = Math.max(2, Math.round(region.height * region.scale));
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d');
        const sxRatio = video.videoWidth / Math.max(1, region.screenWidth);
        const syRatio = video.videoHeight / Math.max(1, region.screenHeight);
        const sx = Math.max(0, region.x * sxRatio);
        const sy = Math.max(0, region.y * syRatio);
        const sw = Math.max(2, region.width * sxRatio);
        const sh = Math.max(2, region.height * syRatio);

        const drawLoop = window.setInterval(() => {
          if (ctx && video.readyState >= 2) {
            ctx.drawImage(video, sx, sy, sw, sh, 0, 0, outW, outH);
          }
        }, 33);
        recordCanvasCleanupRef.current = () => {
          window.clearInterval(drawLoop);
          video.pause();
          video.srcObject = null;
        };
        outputStream = canvas.captureStream(30);
      }

      if (recordMicRef.current) {
        try {
          const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          recordStreamsRef.current.push(micStream);
          micStream.getAudioTracks().forEach((t) => outputStream.addTrack(t));
        } catch {
          // ignore mic permission/availability errors
        }
      }

      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      const recorder = new MediaRecorder(outputStream, { mimeType });
      recordChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) recordChunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        const blob = new Blob(recordChunksRef.current, { type: mimeType });
        cleanupRecordingResources();
        setRecordingStatus('idle');
        setRecordingSec(0);
        if (blob.size > 0) {
          const buf = await blob.arrayBuffer();
          const saved = await window.islandAPI?.saveRecording?.(buf);
          if (saved?.filePath) {
            const nextShelf = await window.islandAPI?.addShelfFiles?.([saved.filePath]);
            if (nextShelf) setShelfItems(nextShelf);
            setToolToast({
              title: 'Recording Saved',
              subtitle: `${saved.fileName} · Added to File Shelf`,
              filePath: saved.filePath,
            });
            if (toolToastTimerRef.current) window.clearTimeout(toolToastTimerRef.current);
            toolToastTimerRef.current = window.setTimeout(() => setToolToast(null), 2800);
          }
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(500);
      setRecordingSec(0);
      setRecordingStatus('recording');
      setShowRecorderPicker(false);
      setIsOpen(false);

      recordTimerRef.current = window.setInterval(() => {
        setRecordingSec((s) => s + 1);
      }, 1000);
    } catch {
      cleanupRecordingResources();
      setRecordingStatus('idle');
    }
  };

  const togglePauseRecording = () => {
    const rec = mediaRecorderRef.current;
    if (!rec) return;
    if (rec.state === 'recording') {
      rec.pause();
      if (recordTimerRef.current) {
        window.clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      setRecordingStatus('paused');
    } else if (rec.state === 'paused') {
      rec.resume();
      recordTimerRef.current = window.setInterval(() => {
        setRecordingSec((s) => s + 1);
      }, 1000);
      setRecordingStatus('recording');
    }
  };

  const stopRecording = () => {
    const rec = mediaRecorderRef.current;
    if (!rec) return;
    if (rec.state !== 'inactive') {
      rec.stop();
    } else {
      cleanupRecordingResources();
      setRecordingStatus('idle');
    }
  };

  useEffect(() => {
    const unsubSel = window.islandAPI?.onRecordRegionSelected?.((region) => {
      void startRecording(region.sourceId, region);
    });
    const unsubCancel = window.islandAPI?.onRecordRegionCancelled?.(() => {
      setIsOpen(true);
      setActiveTab('tools');
      setShowRecorderPicker(true);
    });
    return () => {
      unsubSel?.();
      unsubCancel?.();
    };
  }, []);

  const handleShellDropTransfer = async (dt: DataTransfer | null) => {
    const res = await processDroppedDataTransfer(dt);
    if (res) {
      setShelfItems(res.items);
      setIsOpen(true);
      setActiveTab('shelf');
      setToolToast({
        title: 'Added to File Shelf',
        subtitle: `${res.addedCount} item${res.addedCount > 1 ? 's' : ''}`,
      });
      if (toolToastTimerRef.current) window.clearTimeout(toolToastTimerRef.current);
      toolToastTimerRef.current = window.setTimeout(() => setToolToast(null), 2000);
    }
  };

  useEffect(() => {
    window.islandAPI?.setOpenState?.(isOpen);
    const reportRect = () => {
      const el = shellRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      window.islandAPI?.setShellRect?.({
        left: Math.floor(r.left),
        top: Math.max(0, Math.floor(r.top)),
        right: Math.ceil(r.right),
        bottom: Math.max(8, Math.ceil(r.bottom)),
      });
    };
    reportRect();
    const t = window.setTimeout(reportRect, 260);
    const el = shellRef.current;
    const obs = el ? new ResizeObserver(reportRect) : null;
    if (el && obs) obs.observe(el);
    return () => {
      window.clearTimeout(t);
      obs?.disconnect();
    };
  }, [isOpen, closedWidth, isTucked, settings.islandShape, settings.islandSize, settings.openIslandSize, settings.characterSize]);

  useEffect(() => {
    const hasDroppable = (e: DragEvent) =>
      Boolean(
        e.dataTransfer?.types &&
          Array.from(e.dataTransfer.types).some(
            (t) => t === 'Files' || t === 'text/uri-list' || t === 'text/html'
          )
      );

    const onDragEnter = (e: DragEvent) => {
      if (!hasDroppable(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      window.islandAPI?.setIgnoreMouseEvents(false);
      setIsShellDragOver(true);
      setIsOpen(true);
      setActiveTab('shelf');
    };

    const onDragOver = (e: DragEvent) => {
      if (!hasDroppable(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      setIsShellDragOver(true);
    };

    const onDragLeave = (e: DragEvent) => {
      if (e.clientX <= 0 || e.clientY <= 0) {
        setIsShellDragOver(false);
      }
    };

    const onDrop = (e: DragEvent) => {
      if (!hasDroppable(e)) return;
      e.preventDefault();
      setIsShellDragOver(false);
      void handleShellDropTransfer(e.dataTransfer ?? null);
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  return (
    <div className="overlay-stage">
      <div
        ref={shellRef}
        className={`island-shell ${isOpen ? `is-open open-size-${settings.openIslandSize || 'default'}` : copiedToast || screenshotToast || toolToast ? 'is-toast' : ''} shape-${settings.islandShape} ${!isOpen ? `size-${settings.islandSize}` : ''} ${settings.characterSize === 'large' && !isOpen ? 'pill-large' : settings.characterSize === 'small' && !isOpen ? 'pill-small' : ''} ${media?.isPlaying && !isOpen ? `music-${settings.musicBuddy}` : ''} ${isTucked ? 'is-tucked' : ''} ${effectiveLightMode ? 'is-light-surface' : ''} ${isGlassUi ? 'is-glass-ui' : ''} ${isShellDragOver ? 'is-drag-over' : ''}`}
        style={dynamicShellStyle}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onClick={handleShellClick}
      >
        <svg className="notch-ear notch-ear-left" viewBox="0 0 10 9" shapeRendering="geometricPrecision" aria-hidden="true">
          <path d="M 10 0 L 0 0 A 9 9 0 0 1 9 9 L 10 9 Z" />
        </svg>
        <svg className="notch-ear notch-ear-right" viewBox="0 0 10 9" shapeRendering="geometricPrecision" aria-hidden="true">
          <path d="M 0 0 L 10 0 A 9 9 0 0 0 1 9 L 0 9 Z" />
        </svg>

        {!isOpen ? (
          <div ref={closedBarRef} className="island-closed-bar">
            {screenshotToast ? (
              <div className="closed-copied-toast" role="status">
                <span className="closed-copied-media" aria-hidden="true">
                  <img src={screenshotToast.dataUrl} alt="" />
                </span>
                <div className="closed-copied-text">
                  <div className="closed-copied-title-row">
                    <span className="closed-copied-title">Image Saved</span>
                    <span className="closed-copied-tick" aria-hidden="true">
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M20 6 9 17l-5-5" />
                      </svg>
                    </span>
                  </div>
                  <span className="closed-copied-sub">Saved to Captures &amp; clipboard</span>
                </div>
                <div className="closed-shot-actions">
                  <button
                    type="button"
                    className="closed-shot-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      window.islandAPI?.openCaptureFolder?.(screenshotToast.filePath);
                      setScreenshotToast(null);
                    }}
                    title="Open Captures folder"
                    aria-label="Open Captures folder"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="closed-shot-btn primary"
                    onClick={(e) => {
                      e.stopPropagation();
                      window.islandAPI?.openImageEditor?.(screenshotToast);
                      setScreenshotToast(null);
                    }}
                    title="Edit screenshot"
                    aria-label="Edit screenshot"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
                    </svg>
                  </button>
                </div>
              </div>
            ) : toolToast ? (
              <div className="closed-copied-toast" role="status">
                <span
                  className="closed-copied-media"
                  aria-hidden="true"
                  style={toolToast.swatch ? { background: toolToast.swatch, border: '1px solid rgba(255,255,255,0.35)' } : undefined}
                >
                  {!toolToast.swatch && (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M20 6 9 17l-5-5" />
                    </svg>
                  )}
                </span>
                <div className="closed-copied-text">
                  <div className="closed-copied-title-row">
                    <span className="closed-copied-title">{toolToast.title}</span>
                  </div>
                  {toolToast.subtitle && (
                    <span className="closed-copied-sub">{toolToast.subtitle}</span>
                  )}
                </div>
                {toolToast.filePath && (
                  <div className="closed-shot-actions">
                    <button
                      type="button"
                      className="closed-shot-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        window.islandAPI?.openCaptureFolder?.(toolToast.filePath!);
                        setToolToast(null);
                      }}
                      title="Open recording in folder"
                      aria-label="Open recording in folder"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                      </svg>
                    </button>
                  </div>
                )}
              </div>
            ) : copiedToast ? (
              <div className="closed-copied-toast" role="status">
                <span className="closed-copied-media" aria-hidden="true">
                  {copiedToast.kind === 'image' && copiedToast.imageDataUrl ? (
                    <img src={copiedToast.imageDataUrl} alt="" />
                  ) : copiedToast.kind === 'files' ? (
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                      <polyline points="14 2 14 8 20 8" />
                    </svg>
                  ) : (
                    'T'
                  )}
                </span>
                <div className="closed-copied-text">
                  <div className="closed-copied-title-row">
                    <span className="closed-copied-title">
                      Copied {copiedToast.kind === 'image' ? 'Image' : copiedToast.kind === 'files' ? 'File' : ''}
                    </span>
                    <span className="closed-copied-tick" aria-hidden="true">
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M20 6 9 17l-5-5" />
                      </svg>
                    </span>
                  </div>
                  <span className="closed-copied-sub">Saved to your clipboard history</span>
                </div>
              </div>
            ) : recordingStatus !== 'idle' ? (
              <div className="rec-pill-bar" role="status">
                <span className={`rec-pill-dot ${recordingStatus === 'paused' ? 'paused' : ''}`} />
                <span className="rec-pill-time">{formatCountdown(recordingSec)}</span>
                <button
                  type="button"
                  className="rec-pill-btn"
                  title={recordingStatus === 'paused' ? 'Resume recording' : 'Pause recording'}
                  onClick={(e) => {
                    e.stopPropagation();
                    togglePauseRecording();
                  }}
                >
                  {recordingStatus === 'paused' ? (
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
                      <polygon points="6,4 20,12 6,20" />
                    </svg>
                  ) : (
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
                      <rect x="6" y="4" width="4" height="16" rx="1" />
                      <rect x="14" y="4" width="4" height="16" rx="1" />
                    </svg>
                  )}
                </button>
                <button
                  type="button"
                  className="rec-pill-btn stop"
                  title="Stop & save recording"
                  onClick={(e) => {
                    e.stopPropagation();
                    stopRecording();
                  }}
                >
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor">
                    <rect x="5" y="5" width="14" height="14" rx="2" />
                  </svg>
                </button>
              </div>
            ) : (
              <>
                {(() => {
                  const defaultClosed = [
                    { id: 'avatar' as const, enabled: true, slot: 'left' as const },
                    { id: 'clock' as const, enabled: true, slot: 'mid' as const },
                    { id: 'music' as const, enabled: true, slot: 'right' as const },
                    { id: 'weather' as const, enabled: false, slot: 'right' as const },
                  ];
                  const pillItems = settings.closedPillItems?.length
                    ? settings.closedPillItems
                    : defaultClosed;
                  const ordered = pillItems.filter((item) => item.enabled);

                  return ordered.map((item) => {
                    if (item.id === 'avatar') {
                      return (
                        <CharacterAvatar
                          key="avatar"
                          character={settings.character}
                          mood={eyeMood}
                          trackCursor={settings.eyesFollowCursor !== false}
                        />
                      );
                    }
                    if (item.id === 'clock') {
                      const closedMode = swRunning
                        ? 'stopwatch'
                        : timerRunning
                          ? showClockInTimer
                            ? 'clock'
                            : 'timer'
                          : 'clock';
                      return (
                        <span key="clock" className="island-clock-slot">
                          <span key={closedMode} className="island-clock island-clock-slide">
                            {closedMode === 'stopwatch'
                              ? formatStopwatchClock(swElapsedMs, false)
                              : closedMode === 'timer'
                                ? formatTimerClock(timerRemainingSec)
                                : formatTime(now, settings.timeFormat)}
                          </span>
                        </span>
                      );
                    }
                    if (item.id === 'weather') {
                      return (
                        <span key="weather" className="closed-weather-chip">
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />
                          </svg>
                          <span>{systemState.weather ? `${systemState.weather.tempC}°` : '--°'}</span>
                        </span>
                      );
                    }
                    if (item.id === 'music' && media?.isPlaying) {
                      return (
                        <span
                          key="music"
                          className={`closed-music-badge buddy-${settings.musicBuddy}`}
                          aria-label="Playing music"
                        >
                          {media.thumbnail && (
                            <img className="closed-music-thumb" src={media.thumbnail} alt="" />
                          )}
                          <span className="closed-music-bars">
                            <span />
                            <span />
                            <span />
                          </span>
                        </span>
                      );
                    }
                    return null;
                  });
                })()}
              </>
            )}
            {!copiedToast && !screenshotToast && settings.character === 'legs' && (
              <svg className="island-legs-dangler" width="38" height="18" viewBox="0 0 38 18" fill="none" aria-hidden="true">
                <path className="leg-left" d="M11 0 L9 9 L12 14" stroke="#0b0b0e" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                <rect className="shoe-left" x="9" y="12.5" width="7" height="4.2" rx="2.1" fill="#84cc16" transform="rotate(-12 12 14)" />
                <path className="leg-right" d="M27 0 L29 9 L26 14" stroke="#0b0b0e" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                <rect className="shoe-right" x="22" y="12.5" width="7" height="4.2" rx="2.1" fill="#84cc16" transform="rotate(12 25 14)" />
              </svg>
            )}
          </div>
        ) : (
          <div className="island-open-content">
            <div className="island-bottom-bar">
              <div className="bottom-nav-group">
                {navItems.map((item) => {
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`nav-icon-btn ${isActive ? 'active' : ''}`}
                      onClick={() => setActiveTab(item.id)}
                      title={item.label}
                    >
                      <NavIcon id={item.id} />
                      {isActive && <span>{item.label}</span>}
                    </button>
                  );
                })}
              </div>

              <div className="bottom-util-group">
                <button
                  type="button"
                  className={`util-icon-btn ${isPinned ? 'active' : ''}`}
                  onClick={() => setIsPinned((p) => !p)}
                  title={isPinned ? 'Unpin island' : 'Pin open'}
                >
                  <NavIcon id="pin" />
                </button>
                <button
                  type="button"
                  className="nav-icon-btn"
                  onClick={() => window.islandAPI?.openSettings?.()}
                  title="Settings"
                >
                  <NavIcon id="settings" />
                </button>
              </div>
            </div>

            <div className="island-tab-panel">
              {activeTab === 'home' && (
                <div className="home-control-center">
                  <div className="home-left-col">
                    <div className="home-conn-grid">
                      <button
                        type="button"
                        className={`home-conn-tile ${localWifiOn ? 'active' : ''}`}
                        onClick={() => {
                          const next = !localWifiOn;
                          setLocalWifiOn(next);
                          if (next) setLocalAirplaneOn(false);
                          holdRadiosUntilRef.current = Date.now() + 2500;
                          window.islandAPI?.sendMediaCommand?.('toggle:wifi');
                        }}
                        title={systemState.wifiSsid ? `Wi-Fi: ${systemState.wifiSsid}` : 'Toggle Wi-Fi'}
                      >
                        <span className={`home-conn-badge ${localWifiOn ? 'active' : ''}`}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M5 12.55a11 11 0 0 1 14.08 0" />
                            <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
                            <circle cx="12" cy="19.5" r="1" fill="currentColor" />
                          </svg>
                        </span>
                        <div className="home-conn-text">
                          <span className="home-conn-title">Wi-Fi</span>
                          <span className="home-conn-sub">
                            {localWifiOn ? (systemState.wifiSsid || 'On') : 'Off'}
                          </span>
                        </div>
                      </button>

                      <button
                        type="button"
                        className={`home-conn-tile ${localBtOn ? 'active' : ''}`}
                        onClick={() => {
                          const next = !localBtOn;
                          setLocalBtOn(next);
                          if (next) setLocalAirplaneOn(false);
                          holdRadiosUntilRef.current = Date.now() + 2500;
                          window.islandAPI?.sendMediaCommand?.('toggle:bluetooth');
                        }}
                        title="Toggle Bluetooth"
                      >
                        <span className={`home-conn-badge ${localBtOn ? 'active' : ''}`}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                            <path d="m7 7 10 10-5 5V2l5 5L7 17" />
                          </svg>
                        </span>
                        <div className="home-conn-text">
                          <span className="home-conn-title">Bluetooth</span>
                          <span className="home-conn-sub">
                            {localBtOn
                              ? (systemState.bluetoothCount > 0 ? `${systemState.bluetoothCount} active` : 'On')
                              : 'Off'}
                          </span>
                        </div>
                      </button>

                      <button
                        type="button"
                        className={`home-conn-tile ${localAirplaneOn ? 'active-amber' : ''}`}
                        onClick={() => {
                          const next = !localAirplaneOn;
                          setLocalAirplaneOn(next);
                          setLocalWifiOn(!next);
                          setLocalBtOn(!next);
                          holdRadiosUntilRef.current = Date.now() + 2500;
                          window.islandAPI?.sendMediaCommand?.('toggle:airplane');
                        }}
                        title="Toggle Airplane Mode"
                      >
                        <span className={`home-conn-badge ${localAirplaneOn ? 'active-amber' : ''}`}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z" />
                          </svg>
                        </span>
                        <div className="home-conn-text">
                          <span className="home-conn-title">Airplane</span>
                          <span className="home-conn-sub">{localAirplaneOn ? 'On' : 'Off'}</span>
                        </div>
                      </button>
                    </div>

                    <div className="home-circle-row">
                      <button
                        type="button"
                        className={`home-circle-btn ${localHotspotOn ? 'active' : ''}`}
                        onClick={() => {
                          setLocalHotspotOn((prev) => !prev);
                          holdRadiosUntilRef.current = Date.now() + 2500;
                          window.islandAPI?.sendMediaCommand?.('toggle:hotspot');
                        }}
                        title={localHotspotOn ? 'Mobile Hotspot: On' : 'Mobile Hotspot: Off'}
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9" />
                          <path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5" />
                          <circle cx="12" cy="12" r="2" fill="currentColor" />
                          <path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5" />
                          <path d="M19.1 4.9C23 8.8 23 15.1 19.1 19" />
                        </svg>
                      </button>

                      <button
                        type="button"
                        className="home-circle-btn"
                        onClick={() => window.islandAPI?.startQrScan?.()}
                        title="QR Scanner"
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <rect x="3" y="3" width="7" height="7" rx="1" />
                          <rect x="14" y="3" width="7" height="7" rx="1" />
                          <rect x="3" y="14" width="7" height="7" rx="1" />
                          <path d="M14 14h3v3h-3z" />
                          <path d="M17 17h4v4h-4z" />
                          <path d="M14 20h1" />
                          <path d="M20 14h1" />
                        </svg>
                      </button>

                      <button
                        type="button"
                        className="home-circle-btn"
                        onClick={() => window.islandAPI?.startScreenshot?.()}
                        title="Screenshot"
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M6 2v4a2 2 0 0 1-2 2H2" />
                          <path d="M18 2v4a2 2 0 0 0 2 2h2" />
                          <path d="M6 22v-4a2 2 0 0 0-2-2H2" />
                          <path d="M18 22v-4a2 2 0 0 1 2-2h2" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                      </button>

                      <button
                        type="button"
                        className={`home-circle-btn ${confirmPowerAction === 'shutdown' ? 'confirming' : ''}`}
                        onClick={() => handlePowerClick('shutdown')}
                        title={confirmPowerAction === 'shutdown' ? 'Click again to Shut Down' : 'Shut Down'}
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M18.36 6.64a9 9 0 1 1-12.73 0" />
                          <line x1="12" y1="2" x2="12" y2="12" />
                        </svg>
                      </button>

                      <button
                        type="button"
                        className="home-circle-btn"
                        onClick={() => handlePowerClick('sleep')}
                        title="Sleep"
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                        </svg>
                      </button>

                      <button
                        type="button"
                        className={`home-circle-btn ${confirmPowerAction === 'restart' ? 'confirming' : ''}`}
                        onClick={() => handlePowerClick('restart')}
                        title={confirmPowerAction === 'restart' ? 'Click again to Restart' : 'Restart'}
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M23 4v6h-6" />
                          <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
                        </svg>
                      </button>
                    </div>

                    <div className="home-sliders-col">
                      <HorizontalPillSlider
                        label="Volume"
                        value={localVolume}
                        icon={
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                            <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                          </svg>
                        }
                        onChange={(v) => {
                          setLocalVolume(v);
                          holdVolumeUntilRef.current = Date.now() + 1500;
                          const nowMs = Date.now();
                          if (nowMs - lastVolSendRef.current >= 45 || v === 0 || v === 100) {
                            lastVolSendRef.current = nowMs;
                            window.islandAPI?.sendMediaCommand?.(`volume:set:${v}`);
                          }
                        }}
                      />

                      <HorizontalPillSlider
                        label="Brightness"
                        min={systemState.brightnessPct < 0 ? 15 : 0}
                        value={
                          systemState.brightnessPct >= 0
                            ? (localHwBrightness ?? systemState.brightnessPct)
                            : softwareBrightness
                        }
                        icon={
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="12" r="4" />
                            <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                          </svg>
                        }
                        onChange={(v) => {
                          if (systemState.brightnessPct >= 0) {
                            setLocalHwBrightness(v);
                            holdBrightUntilRef.current = Date.now() + 3000;
                            const nowMs = Date.now();
                            if (nowMs - lastBrightSendRef.current >= 120) {
                              lastBrightSendRef.current = nowMs;
                              window.islandAPI?.sendMediaCommand?.(`brightness:set:${v}`);
                            }
                          } else {
                            setSoftwareBrightness(v);
                            window.islandAPI?.setSoftwareBrightness?.(v);
                          }
                        }}
                        onCommit={(v) => {
                          if (systemState.brightnessPct >= 0) {
                            setLocalHwBrightness(v);
                            holdBrightUntilRef.current = Date.now() + 3000;
                            lastBrightSendRef.current = Date.now();
                            window.islandAPI?.sendMediaCommand?.(`brightness:set:${v}`);
                          }
                        }}
                      />
                    </div>
                  </div>

                  <div className="home-right-player">
                    {media ? (
                      <>
                        {media.thumbnail && (
                          <img className="home-right-bg-img" src={media.thumbnail} alt="" />
                        )}
                        <div className="home-right-scrim" />

                        <div className="home-right-meta">
                          <span className="home-right-title">{media.title}</span>
                          <span className="home-right-sub">{media.artist || media.sourceApp}</span>
                        </div>

                        <div className="home-right-controls">
                          <button
                            type="button"
                            className="ghost-icon-btn home-ctrl-skip"
                            aria-label="Previous"
                            onClick={() => window.islandAPI?.sendMediaCommand?.('media:prev')}
                          >
                            <svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor">
                              <path d="M6 6h2v12H6zm3.5 6 8.5 6V6z" />
                            </svg>
                          </button>
                          <button
                            type="button"
                            className="player-play-btn home-ctrl-play"
                            aria-label="Play or Pause"
                            onClick={() => window.islandAPI?.sendMediaCommand?.('media:toggle')}
                          >
                            {media.isPlaying ? (
                              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                                <path d="M6 5h4v14H6zm8 0h4v14h-4z" />
                              </svg>
                            ) : (
                              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                                <path d="M8 5v14l11-7z" />
                              </svg>
                            )}
                          </button>
                          <button
                            type="button"
                            className="ghost-icon-btn home-ctrl-skip"
                            aria-label="Next"
                            onClick={() => window.islandAPI?.sendMediaCommand?.('media:next')}
                          >
                            <svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor">
                              <path d="M16 6h2v12h-2zm-10 12 8.5-6L6 6z" />
                            </svg>
                          </button>
                        </div>

                        <div className="home-right-timeline">
                          <SquigglyMediaBar
                            positionSec={mediaPosition}
                            durationSec={mediaDuration}
                            isPlaying={Boolean(media.isPlaying)}
                            disabled={mediaDuration <= 0}
                            onSeek={(sec) => {
                              window.islandAPI?.sendMediaCommand?.(`media:seek:${sec}`);
                            }}
                          />
                          <div className="home-right-times">
                            <span className="media-time-label">{formatCountdown(mediaPosition)}</span>
                            <span className="media-time-label end">
                              {formatCountdown(mediaDuration)}
                            </span>
                          </div>
                        </div>
                      </>
                    ) : (
                      <div className="home-right-empty">
                        <div className="home-empty-logos" aria-hidden="true">
                          <span className="home-empty-logo logo-ytm">
                            <svg width="32" height="32" viewBox="0 0 24 24" fill="none">
                              <circle cx="12" cy="12" r="12" fill="#FF0000" />
                              <circle cx="12" cy="12" r="7.2" stroke="#FFFFFF" strokeWidth="1.35" />
                              <polygon points="10.2,8.6 16,12 10.2,15.4" fill="#FFFFFF" />
                            </svg>
                          </span>
                          <span className="home-empty-logo logo-spotify">
                            <img
                              src="https://storage.googleapis.com/pr-newsroom-wp/1/2023/05/Spotify_Primary_Logo_RGB_Green.png"
                              alt=""
                            />
                          </span>
                          <span className="home-empty-logo logo-apple">
                            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M9 18V6l10-2v12" />
                              <circle cx="6.5" cy="18" r="2.5" />
                              <circle cx="16.5" cy="16" r="2.5" />
                            </svg>
                          </span>
                        </div>
                        <span className="home-right-empty-title">No Media Playing</span>
                        <span className="home-right-empty-sub">
                          Open Spotify or your music app to play any song
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'clipboard' && (
                <div className="clipboard-panel">
                  <div className="clipboard-header">
                    <div className="clipboard-search-wrap">
                      <span className="clipboard-search-icon" aria-hidden="true">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <circle cx="11" cy="11" r="8" />
                          <path d="m21 21-4.3-4.3" />
                        </svg>
                      </span>
                      <input
                        type="text"
                        className="clipboard-search-input"
                        placeholder="Search history"
                        value={clipboardQuery}
                        onChange={(e) => {
                          setClipboardQuery(e.target.value);
                          setSelectedClipIdx(0);
                        }}
                        onKeyDown={async (e) => {
                          if (!filteredClipboardItems.length) return;
                          if (e.key === 'ArrowDown') {
                            e.preventDefault();
                            setSelectedClipIdx((i) => (i + 1) % filteredClipboardItems.length);
                          } else if (e.key === 'ArrowUp') {
                            e.preventDefault();
                            setSelectedClipIdx((i) => (i - 1 + filteredClipboardItems.length) % filteredClipboardItems.length);
                          } else if (e.key === 'Enter') {
                            e.preventDefault();
                            const chosen = filteredClipboardItems[selectedClipIdx] ?? filteredClipboardItems[0];
                            if (chosen) {
                              const ok = await window.islandAPI?.copyClipboardItem?.(chosen.id);
                              if (ok) {
                                setCopiedClipId(chosen.id);
                                window.setTimeout(() => setCopiedClipId(null), 1200);
                              }
                            }
                          }
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      className="clipboard-clear-btn"
                      disabled={!clipboardItems.some((item) => !item.pinned)}
                      title="Delete all unpinned items (keeps pinned items)"
                      aria-label="Clear clipboard history"
                      onClick={async () => {
                        const next = await window.islandAPI?.clearClipboardHistory?.();
                        if (next) setClipboardItems(next);
                      }}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M3 6h18" />
                        <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
                      </svg>
                    </button>
                  </div>

                  {filteredClipboardItems.length === 0 ? (
                    <div className="clean-empty-state">
                      <span className="mini-card-value">
                        {clipboardItems.length === 0
                          ? 'Copy text, images, or files'
                          : 'No matching clipboard items'}
                      </span>
                      <span className="mini-card-sub">
                        {clipboardItems.length === 0
                          ? 'Everything you copy appears here with its timestamp. Pin items to keep them across restarts.'
                          : 'Try a different search term.'}
                      </span>
                    </div>
                  ) : (
                    <div className="clipboard-list">
                      {filteredClipboardItems.map((item, idx) => (
                        <div
                          key={item.id}
                          draggable
                          className={`clipboard-item ${idx === selectedClipIdx ? 'is-selected' : ''} ${item.pinned ? 'is-pinned' : ''} ${copiedClipId === item.id ? 'is-copied' : ''}`}
                          onMouseEnter={() => setSelectedClipIdx(idx)}
                          onDragStart={(e) => {
                            draggingClipRef.current = true;
                            if (item.kind === 'text') {
                              e.dataTransfer.setData('text/plain', item.text ?? item.preview);
                              e.dataTransfer.effectAllowed = 'copy';
                            } else {
                              e.preventDefault();
                              window.islandAPI?.startDragClipboardItem?.(item.id);
                              window.setTimeout(() => {
                                draggingClipRef.current = false;
                              }, 800);
                            }
                          }}
                          onDragEnd={() => {
                            draggingClipRef.current = false;
                          }}
                          onClick={async () => {
                            const ok = await window.islandAPI?.copyClipboardItem?.(item.id);
                            if (ok) {
                              setCopiedClipId(item.id);
                              window.setTimeout(() => setCopiedClipId(null), 1200);
                            }
                          }}
                          title="Click to copy · Drag to drop into any app"
                        >
                          <div className="clipboard-item-main">
                            {item.kind === 'image' && item.imageDataUrl ? (
                              <img
                                className="clipboard-thumb"
                                src={item.imageDataUrl}
                                alt=""
                                draggable={false}
                              />
                            ) : (
                              <span className="clipboard-kind-badge">
                                {item.kind === 'files' ? '📁' : 'T'}
                              </span>
                            )}
                            <div className="clipboard-meta">
                              <span className="clipboard-preview">{item.preview}</span>
                              <span className="clipboard-time">
                                {copiedClipId === item.id ? (
                                  <span style={{ color: '#86efac', fontWeight: 600 }}>Copied!</span>
                                ) : (
                                  <>
                                    {item.kind === 'files'
                                      ? `${item.files?.length ?? 1} file${(item.files?.length ?? 1) > 1 ? 's' : ''}`
                                      : item.kind === 'image'
                                      ? 'Image'
                                      : 'Text'}{' '}
                                    · {formatRelativeAgo(item.createdAt)}
                                  </>
                                )}
                              </span>
                            </div>
                          </div>

                          <div className="clipboard-actions">
                            {item.kind === 'image' && item.imageDataUrl && (
                              <button
                                type="button"
                                className="clip-action-btn"
                                title="Save to Captures"
                                onClick={async (e) => {
                                  e.stopPropagation();
                                  const ok = await window.islandAPI?.editorSaveImage?.(
                                    item.imageDataUrl!,
                                    ''
                                  );
                                  if (ok) {
                                    setSavedClipId(item.id);
                                    window.setTimeout(() => setSavedClipId(null), 1600);
                                  }
                                }}
                              >
                                {savedClipId === item.id ? (
                                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#86efac" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M20 6 9 17l-5-5" />
                                  </svg>
                                ) : (
                                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                                    <polyline points="7 10 12 15 17 10" />
                                    <line x1="12" y1="15" x2="12" y2="3" />
                                  </svg>
                                )}
                              </button>
                            )}
                            <button
                              type="button"
                              className={`clip-action-btn ${item.pinned ? 'pinned' : ''}`}
                              title={item.pinned ? 'Unpin' : 'Pin forever'}
                              onClick={async (e) => {
                                e.stopPropagation();
                                const next = await window.islandAPI?.togglePinClipboardItem?.(item.id);
                                if (next) setClipboardItems(next);
                              }}
                            >
                              <NavIcon id="pin" />
                            </button>
                            <button
                              type="button"
                              className="clip-action-btn delete"
                              title="Delete item"
                              onClick={async (e) => {
                                e.stopPropagation();
                                const next = await window.islandAPI?.deleteClipboardItem?.(item.id);
                                if (next) setClipboardItems(next);
                              }}
                            >
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M3 6h18" />
                                <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
                                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
                              </svg>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="clipboard-footer">
                    <span>Click to copy · Drag to drop</span>
                    <span>↑↓ Enter</span>
                  </div>
                </div>
              )}

              {activeTab === 'calendar' && (
                <CalendarTimerPanel
                  timerTotalSec={timerTotalSec}
                  timerRemainingSec={timerRemainingSec}
                  timerRunning={timerRunning}
                  timerDone={timerDone}
                  onStartTimerWithSec={(sec) => {
                    setTimerDone(false);
                    setTimerTotalSec(sec);
                    setTimerRemainingSec(sec);
                    setTimerRunning(true);
                  }}
                  onToggleTimer={() => {
                    if (timerDone || timerRemainingSec <= 0) {
                      setTimerDone(false);
                      setTimerRemainingSec(timerTotalSec);
                      setTimerRunning(true);
                    } else {
                      setTimerRunning((prev) => !prev);
                    }
                  }}
                  onResetTimer={() => {
                    setTimerRunning(false);
                    setTimerDone(false);
                    setTimerRemainingSec(timerTotalSec);
                  }}
                  swElapsedMs={swElapsedMs}
                  swRunning={swRunning}
                  onToggleStopwatch={() => {
                    if (swRunning) {
                      swBaseRef.current += Date.now() - swStartRef.current;
                      setSwElapsedMs(swBaseRef.current);
                      setSwRunning(false);
                    } else {
                      swStartRef.current = Date.now();
                      setSwRunning(true);
                    }
                  }}
                  onResetStopwatch={() => {
                    setSwRunning(false);
                    swBaseRef.current = 0;
                    setSwElapsedMs(0);
                  }}
                />
              )}

              {activeTab === 'media' && (
                <div className={`media-split ${lyricsExpanded ? 'is-lyrics-expanded' : ''}`}>
                  {!lyricsExpanded && (
                    <div className="media-left-col">
                      <div className="media-cover-clean">
                        {media?.thumbnail ? (
                          <img src={media.thumbnail} alt="" />
                        ) : (
                          '♪'
                        )}
                        <div className="media-cover-scrim" />
                        <div className="media-meta-stack overlay">
                          <span className="media-track-title">
                            {media?.title || 'No Media Playing'}
                          </span>
                          <span className="media-track-artist">
                            {media
                              ? [media.artist, media.sourceApp].filter(Boolean).join(' · ')
                              : 'Play a song to view lyrics'}
                          </span>
                        </div>

                    <div className="media-player-bottom overlay">
                      <div className="media-timeline-wrap">
                        <span className="media-time-label">
                          {formatCountdown(mediaPosition)}
                        </span>
                        <SquigglyMediaBar
                          positionSec={mediaPosition}
                          durationSec={mediaDuration}
                          isPlaying={Boolean(media?.isPlaying)}
                          disabled={!media || mediaDuration <= 0}
                          onSeek={(sec) => {
                            window.islandAPI?.sendMediaCommand?.(`media:seek:${sec}`);
                          }}
                        />
                        <span className="media-time-label end">
                          {formatCountdown(mediaDuration)}
                        </span>
                      </div>

                      <div className="media-controls-row">
                        <button
                          type="button"
                          className="ghost-icon-btn"
                          aria-label="Previous"
                          onClick={() => window.islandAPI?.sendMediaCommand?.('media:prev')}
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M6 6h2v12H6zm3.5 6 8.5 6V6z" />
                          </svg>
                        </button>
                        <button
                          type="button"
                          className="player-play-btn"
                          aria-label="Play or Pause"
                          onClick={() => window.islandAPI?.sendMediaCommand?.('media:toggle')}
                        >
                          {media?.isPlaying ? (
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                              <path d="M6 5h4v14H6zm8 0h4v14h-4z" />
                            </svg>
                          ) : (
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                              <path d="M8 5v14l11-7z" />
                            </svg>
                          )}
                        </button>
                        <button
                          type="button"
                          className="ghost-icon-btn"
                          aria-label="Next"
                          onClick={() => window.islandAPI?.sendMediaCommand?.('media:next')}
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M16 6h2v12h-2zm-10 12 8.5-6L6 6z" />
                          </svg>
                        </button>
                      </div>
                    </div>
                      </div>
                    </div>
                  )}

                  <div
                    className="media-lyrics-shell"
                    style={
                      lyricsTint
                        ? {
                            background: `linear-gradient(155deg, rgba(${lyricsTint[0]}, ${lyricsTint[1]}, ${lyricsTint[2]}, 0.32) 0%, rgba(${lyricsTint[0]}, ${lyricsTint[1]}, ${lyricsTint[2]}, 0.14) 60%, rgba(12, 12, 16, 0.26) 100%)`,
                          }
                        : undefined
                    }
                  >
                    <div
                      className="media-lyrics-panel"
                      onWheel={() => {
                        if (lyrics.synced && lyrics.synced.length > 0) {
                          setLyricsAutoFollow(false);
                        }
                      }}
                    >
                      {!media?.title ? (
                        <span className="lyric-empty">Play any song to load synced lyrics.</span>
                      ) : lyricsLoading ? (
                        <span className="lyric-empty">Loading lyrics...</span>
                      ) : lyrics.synced && lyrics.synced.length > 0 ? (
                        lyrics.synced.map((line, i) => {
                          const isActive = i === activeLyricIndex;
                          const isPast = i < activeLyricIndex;
                          return (
                            <div
                              key={`${line.timeSec}-${i}`}
                              ref={isActive ? activeLyricRef : null}
                              className={`lyric-line ${isActive ? 'active' : isPast ? 'past' : ''}`}
                              onClick={() => {
                                setLyricsAutoFollow(true);
                                window.islandAPI?.sendMediaCommand?.(
                                  `media:seek:${Math.floor(line.timeSec)}`
                                );
                              }}
                            >
                              {line.text}
                            </div>
                          );
                        })
                      ) : lyrics.plain && lyrics.plain.length > 0 ? (
                        lyrics.plain.map((line, i) => (
                          <div key={i} className="lyric-line plain-line">
                            {line}
                          </div>
                        ))
                      ) : (
                        <span className="lyric-empty">No lyrics found for this track.</span>
                      )}
                    </div>

                    {!lyricsAutoFollow && lyrics.synced && lyrics.synced.length > 0 && (
                      <button
                        type="button"
                        className="media-sync-pill"
                        onClick={() => {
                          setLyricsAutoFollow(true);
                          if (activeLyricRef.current) {
                            activeLyricRef.current.scrollIntoView({
                              behavior: 'smooth',
                              block: 'center',
                            });
                          }
                        }}
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                          <path d="M4 10v4M9 6v12M14 8v8M19 10v4" />
                        </svg>
                        <span>Sync</span>
                      </button>
                    )}

                    <button
                      type="button"
                      className="media-lyrics-expand-btn"
                      onClick={() => setLyricsExpanded((prev) => !prev)}
                      title={lyricsExpanded ? 'Exit full lyrics' : 'Expand lyrics'}
                      aria-label={lyricsExpanded ? 'Exit full lyrics' : 'Expand lyrics'}
                    >
                      {lyricsExpanded ? (
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="4 14 10 14 10 20" />
                          <polyline points="20 10 14 10 14 4" />
                          <line x1="14" y1="10" x2="21" y2="3" />
                          <line x1="3" y1="21" x2="10" y2="14" />
                        </svg>
                      ) : (
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="15 3 21 3 21 9" />
                          <polyline points="9 21 3 21 3 15" />
                          <line x1="21" y1="3" x2="14" y2="10" />
                          <line x1="3" y1="21" x2="10" y2="14" />
                        </svg>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {activeTab === 'command' && (
                <CommandPanel
                  focusNonce={commandFocusNonce}
                  onNavigateTab={(tab) => setActiveTab(tab)}
                  onOpenRecorder={() => {
                    setActiveTab('tools');
                    setShowRecorderPicker(true);
                  }}
                  onShowToast={(title, subtitle) => {
                    setToolToast({ title, subtitle });
                    if (toolToastTimerRef.current) window.clearTimeout(toolToastTimerRef.current);
                    toolToastTimerRef.current = window.setTimeout(() => setToolToast(null), 2200);
                  }}
                  onStartTimer={(seconds) => {
                    setTimerDone(false);
                    setTimerTotalSec(seconds);
                    setTimerRemainingSec(seconds);
                    setTimerRunning(true);
                    setToolToast({ title: 'Timer Started', subtitle: formatTimerClock(seconds) });
                    if (toolToastTimerRef.current) window.clearTimeout(toolToastTimerRef.current);
                    toolToastTimerRef.current = window.setTimeout(() => setToolToast(null), 2200);
                  }}
                  onToggleStopwatch={() => {
                    setSwRunning((prev) => {
                      const next = !prev;
                      setToolToast({ title: next ? 'Stopwatch Started' : 'Stopwatch Paused' });
                      if (toolToastTimerRef.current) window.clearTimeout(toolToastTimerRef.current);
                      toolToastTimerRef.current = window.setTimeout(() => setToolToast(null), 2000);
                      return next;
                    });
                    setActiveTab('calendar');
                  }}
                  onToggleIslandTheme={() => {
                    const nextMode = effectiveLightMode ? 'dark' : 'light';
                    void updateSettings({ themeMode: nextMode, islandColor: '' });
                    setToolToast({ title: `Island: ${nextMode === 'light' ? 'Light' : 'Dark'} Mode` });
                    if (toolToastTimerRef.current) window.clearTimeout(toolToastTimerRef.current);
                    toolToastTimerRef.current = window.setTimeout(() => setToolToast(null), 2000);
                  }}
                  onSetBrightness={(pct) => {
                    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
                    if (systemState.brightnessPct >= 0) {
                      setLocalHwBrightness(clamped);
                      holdBrightUntilRef.current = Date.now() + 1800;
                      window.islandAPI?.sendMediaCommand?.(`brightness:set:${clamped}`);
                    } else {
                      const sw = Math.max(15, clamped);
                      setSoftwareBrightness(sw);
                      window.islandAPI?.setSoftwareBrightness?.(sw);
                    }
                    setToolToast({ title: 'Brightness', subtitle: `${clamped}%` });
                    if (toolToastTimerRef.current) window.clearTimeout(toolToastTimerRef.current);
                    toolToastTimerRef.current = window.setTimeout(() => setToolToast(null), 1800);
                  }}
                  onAdjustBrightness={(delta) => {
                    const current =
                      systemState.brightnessPct >= 0
                        ? (localHwBrightness ?? systemState.brightnessPct)
                        : softwareBrightness;
                    const clamped = Math.max(systemState.brightnessPct >= 0 ? 0 : 15, Math.min(100, current + delta));
                    if (systemState.brightnessPct >= 0) {
                      setLocalHwBrightness(clamped);
                      holdBrightUntilRef.current = Date.now() + 1800;
                      window.islandAPI?.sendMediaCommand?.(`brightness:set:${clamped}`);
                    } else {
                      setSoftwareBrightness(clamped);
                      window.islandAPI?.setSoftwareBrightness?.(clamped);
                    }
                    setToolToast({ title: 'Brightness', subtitle: `${clamped}%` });
                    if (toolToastTimerRef.current) window.clearTimeout(toolToastTimerRef.current);
                    toolToastTimerRef.current = window.setTimeout(() => setToolToast(null), 1800);
                  }}
                  onQuickNote={(text) => {
                    try {
                      const raw = localStorage.getItem('adyber-notepad-notes-v2');
                      const list = raw ? (JSON.parse(raw) as unknown[]) : [];
                      const notes = Array.isArray(list) ? list : [];
                      const escaped = text
                        .replace(/&/g, '&amp;')
                        .replace(/</g, '&lt;')
                        .replace(/>/g, '&gt;');
                      const title = text.split(/\s+/).slice(0, 4).join(' ');
                      const newNote = {
                        id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                        title,
                        html: `<p>${escaped}</p>`,
                        updatedAt: Date.now(),
                      };
                      localStorage.setItem('adyber-notepad-notes-v2', JSON.stringify([newNote, ...notes]));
                      setToolToast({ title: 'Quick Note Saved', subtitle: title });
                      if (toolToastTimerRef.current) window.clearTimeout(toolToastTimerRef.current);
                      toolToastTimerRef.current = window.setTimeout(() => setToolToast(null), 2200);
                    } catch {
                      // ignore storage error
                    }
                  }}
                />
              )}

              {activeTab === 'notepad' && <NotepadPanel />}

              {activeTab === 'shelf' && (
                <FileShelfPanel
                  items={shelfItems}
                  onItemsChange={setShelfItems}
                  onShowToast={(title, subtitle) => {
                    setToolToast({ title, subtitle });
                    if (toolToastTimerRef.current) window.clearTimeout(toolToastTimerRef.current);
                    toolToastTimerRef.current = window.setTimeout(() => setToolToast(null), 2000);
                  }}
                />
              )}

              {activeTab === 'tools' && (
                showRecorderPicker ? (
                  <ScreenRecorderPanel
                    includeMic={recordIncludeMic}
                    onToggleMic={() => setRecordIncludeMic((v) => !v)}
                    onBack={() => setShowRecorderPicker(false)}
                    onStartSource={(sourceId) => void startRecording(sourceId)}
                    onSelectArea={() => {
                      setShowRecorderPicker(false);
                      window.islandAPI?.startRecordRegion?.();
                    }}
                  />
                ) : (
                <div className="tools-split">
                  <div className="booster-card">
                    <div className="booster-top">
                      <div className="booster-head">
                        <span className="booster-icon" aria-hidden="true">
                          <svg width="16" height="16" viewBox="0 0 40 40" fill="#60a5fa">
                            <path d="M17.78,18.33h4.44V6.67q0-0.93-0.65-1.58T20,4.44T18.42,5.08T17.78,6.67V18.33Zm-10,7.22H32.22V21.11H7.78v4.44Zm-2.58,10h5.08V31.94q0-0.59 0.4-0.99t0.99-0.4t0.99,0.4t0.4,0.99v3.61h5.56V31.94q0-0.59 0.4-0.99T20,30.56t0.99,0.4t0.4,0.99v3.61h5.56V31.94q0-0.59 0.4-0.99t0.99-0.4t0.99,0.4t0.4,0.99v3.61h5.08l-1.94-7.78H7.14L5.19,35.56Zm28.89,2.78H5.92q-1.63,0-2.62-1.29T2.71,34.17L5,25V21.67q0-1.38 0.98-2.35t2.35-0.98H15V6.67q0-2.08 1.46-3.54T20,1.67t3.54,1.46T25,6.67V18.33h6.67q1.38,0 2.35,0.98T35,21.67V25l2.29,9.17q0.46,1.58-0.55,2.88t-2.66,1.29ZM32.22,21.11H7.78H32.22Zm-10-2.78H17.78q0,0 0.64,0t1.58,0t1.58,0t0.64,0Z" />
                          </svg>
                        </span>
                        <span className="booster-title">PC Booster</span>
                      </div>

                      <div className="booster-bars-list">
                        <div className="booster-bar-pill" title={`Storage (${storageStats.drive})`}>
                          <div
                            className="booster-bar-fill is-storage"
                            style={{ width: `${Math.min(100, Math.max(0, storageStats.usedPct))}%` }}
                          />
                          <div className="booster-bar-content">
                            <span className="booster-metric-icon" aria-hidden="true">
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                                <rect x="2" y="13" width="20" height="7" rx="2" />
                                <path d="M4 13l2-7a2 2 0 0 1 2-1h8a2 2 0 0 1 2 1l2 7" />
                                <circle cx="17" cy="16.5" r="0.8" fill="currentColor" />
                              </svg>
                            </span>
                            <span className="booster-metric-pct">{storageStats.usedPct}%</span>
                          </div>
                        </div>

                        <div className="booster-bar-pill" title="Memory (RAM)">
                          <div
                            className="booster-bar-fill is-memory"
                            style={{ width: `${Math.min(100, Math.max(0, systemState.ramPct))}%` }}
                          />
                          <div className="booster-bar-content">
                            <span className="booster-metric-icon" aria-hidden="true">
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                                <rect x="4" y="6" width="16" height="12" rx="2" />
                                <path d="M8 6V3M12 6V3M16 6V3M8 21v-3M12 21v-3M16 21v-3" />
                                <rect x="9" y="10" width="6" height="4" rx="0.5" />
                              </svg>
                            </span>
                            <span className="booster-metric-pct">{systemState.ramPct}%</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="booster-bottom">
                      {boostingPc && boostStage ? (
                        <span className="booster-result">{boostStage}</span>
                      ) : boostResult ? (
                        <span className="booster-result">
                          Freed {boostResult.freedMb} MB · RAM {boostResult.ramBeforePct}% → {boostResult.ramAfterPct}%
                        </span>
                      ) : null}
                      <button
                        type="button"
                        className={`booster-btn ${boostingPc ? 'is-running' : ''}`}
                        disabled={boostingPc}
                        onClick={async () => {
                          setBoostingPc(true);
                          setBoostStage('Cleaning temp caches...');
                          const stageTimer = window.setTimeout(() => {
                            setBoostStage('Trimming idle memory...');
                          }, 550);
                          try {
                            const res = await window.islandAPI?.boostPc?.();
                            if (res) setBoostResult(res);
                            const nextStorage = await window.islandAPI?.getStorageStats?.();
                            if (nextStorage) setStorageStats(nextStorage);
                          } finally {
                            window.clearTimeout(stageTimer);
                            setBoostStage('');
                            setBoostingPc(false);
                          }
                        }}
                      >
                        <svg width="15" height="15" viewBox="0 0 40 40" fill="currentColor">
                          <path d="M17.78,18.33h4.44V6.67q0-0.93-0.65-1.58T20,4.44T18.42,5.08T17.78,6.67V18.33Zm-10,7.22H32.22V21.11H7.78v4.44Zm-2.58,10h5.08V31.94q0-0.59 0.4-0.99t0.99-0.4t0.99,0.4t0.4,0.99v3.61h5.56V31.94q0-0.59 0.4-0.99T20,30.56t0.99,0.4t0.4,0.99v3.61h5.56V31.94q0-0.59 0.4-0.99t0.99-0.4t0.99,0.4t0.4,0.99v3.61h5.08l-1.94-7.78H7.14L5.19,35.56Zm28.89,2.78H5.92q-1.63,0-2.62-1.29T2.71,34.17L5,25V21.67q0-1.38 0.98-2.35t2.35-0.98H15V6.67q0-2.08 1.46-3.54T20,1.67t3.54,1.46T25,6.67V18.33h6.67q1.38,0 2.35,0.98T35,21.67V25l2.29,9.17q0.46,1.58-0.55,2.88t-2.66,1.29ZM32.22,21.11H7.78H32.22Zm-10-2.78H17.78q0,0 0.64,0t1.58,0t1.58,0t0.64,0Z" />
                        </svg>
                        <span>{boostingPc ? 'Boosting...' : 'Boost PC'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="tools-grid">
                  <button
                    type="button"
                    className="tool-tile"
                    onClick={() => setShowRecorderPicker(true)}
                  >
                    <span className="tool-tile-icon">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="2" y="6" width="14" height="12" rx="2" />
                        <path d="m16 10 6-3v10l-6-3Z" />
                        <circle cx="6.5" cy="9.5" r="1.5" fill="#ef4444" stroke="none" />
                      </svg>
                    </span>
                    <span className="tool-tile-title">Screen Recorder</span>
                  </button>

                  <button
                    type="button"
                    className="tool-tile"
                    onClick={() => window.islandAPI?.startScreenshot?.()}
                  >
                    <span className="tool-tile-icon">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M6 2v4M6 18v4M2 6h4M18 6h4" />
                        <rect x="6" y="6" width="12" height="12" rx="1.5" />
                      </svg>
                    </span>
                    <span className="tool-tile-title">Snipping Tool</span>
                  </button>

                  <button
                    type="button"
                    className="tool-tile"
                    onClick={() => window.islandAPI?.captureFullscreen?.()}
                  >
                    <span className="tool-tile-icon">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="2" y="4" width="20" height="14" rx="2" />
                        <path d="M8 21h8M12 18v3" />
                      </svg>
                    </span>
                    <span className="tool-tile-title">Full Screen</span>
                  </button>

                  <button
                    type="button"
                    className="tool-tile"
                    onClick={() => window.islandAPI?.startOcrSnip?.()}
                  >
                    <span className="tool-tile-icon">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M4 7V4h3M20 7V4h-3M4 17v3h3M20 17v3h-3" />
                        <path d="M8 9h8M12 9v7" />
                      </svg>
                    </span>
                    <span className="tool-tile-title">Screen Text</span>
                  </button>

                  <button
                    type="button"
                    className="tool-tile"
                    onClick={() => window.islandAPI?.startColorPicker?.()}
                  >
                    <span className="tool-tile-icon">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <path d="m2 22 1-1h3l9-9" />
                        <path d="M3 21v-3l9-9" />
                        <path d="m15 6 3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4Z" />
                      </svg>
                    </span>
                    <span className="tool-tile-title">Color Picker</span>
                  </button>

                  <button
                    type="button"
                    className="tool-tile"
                    onClick={() => window.islandAPI?.startQrScan?.()}
                  >
                    <span className="tool-tile-icon">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="3" y="3" width="7" height="7" rx="1" />
                        <rect x="14" y="3" width="7" height="7" rx="1" />
                        <rect x="3" y="14" width="7" height="7" rx="1" />
                        <path d="M14 14h3v3h-3zM20 14v3M14 20h7" />
                      </svg>
                    </span>
                    <span className="tool-tile-title">QR Scanner</span>
                  </button>

                  <button
                    type="button"
                    className="tool-tile"
                    onClick={() => {
                      setActiveTab('command');
                      setCommandFocusNonce((n) => n + 1);
                    }}
                  >
                    <span className="tool-tile-icon">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="4 17 10 11 4 5" />
                        <line x1="12" y1="19" x2="20" y2="19" />
                      </svg>
                    </span>
                    <span className="tool-tile-title">Command</span>
                  </button>
                  </div>
                </div>
                )
              )}

              {activeTab === 'settings' && (
                <div className="island-preview-controls">
                  <div className="control-row">
                    <span className="control-label">Expand Mode</span>
                    <div className="pill-group">
                      <button
                        type="button"
                        className={`pill-btn ${settings.triggerMode === 'hover' ? 'active' : ''}`}
                        onClick={() => updateSettings({ triggerMode: 'hover' })}
                      >
                        Hover
                      </button>
                      <button
                        type="button"
                        className={`pill-btn ${settings.triggerMode === 'click' ? 'active' : ''}`}
                        onClick={() => updateSettings({ triggerMode: 'click' })}
                      >
                        Click
                      </button>
                    </div>
                  </div>

                  <div className="control-row">
                    <span className="control-label">Eye Mood</span>
                    <div className="pill-group">
                      {(['normal', 'happy', 'angry'] as EyeMood[]).map((mood) => (
                        <button
                          key={mood}
                          type="button"
                          className={`pill-btn ${eyeMood === mood ? 'active' : ''}`}
                          onClick={() => setEyeMood(mood)}
                        >
                          {mood[0].toUpperCase() + mood.slice(1)}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="control-row">
                    <span className="control-label">Theme (1-Click)</span>
                    <div className="pill-group">
                      {themes.map((theme) => (
                        <button
                          key={theme.id}
                          type="button"
                          className={`pill-btn ${activeTheme.id === theme.id ? 'active' : ''}`}
                          onClick={() => updateSettings({ activeThemeId: theme.id })}
                        >
                          {theme.name}
                        </button>
                      ))}
                      <button
                        type="button"
                        className="pill-btn"
                        onClick={() => window.islandAPI?.quit()}
                      >
                        Quit
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {settings.triggerMode === 'click' && (
              <div className="island-open-topbar">
                <button
                  type="button"
                  className="island-close-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsOpen(false);
                  }}
                >
                  Collapse
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
