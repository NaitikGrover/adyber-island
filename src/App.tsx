import { useEffect, useMemo, useRef, useState } from 'react';
import obsidianBlackTheme from '../themes/obsidian-black.json';
import midnightGlassTheme from '../themes/midnight-glass.json';
import { AnimatedEyes, type EyeMood } from './components/AnimatedEyes';
import { SquigglyMediaBar } from './components/SquigglyMediaBar';
import { fetchLyrics, type LyricsResult } from './utils/lyrics';
import CalendarTimerPanel, { formatStopwatchClock, formatTimerClock } from './CalendarTimerPanel';
import type {
  ClipboardEntry,
  IslandSettings,
  IslandTheme,
  SystemTelemetryState,
} from './types';

type OpenTab = 'home' | 'clipboard' | 'calendar' | 'media' | 'devices' | 'tools' | 'settings';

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

function formatTime(date: Date): string {
  return date
    .toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
    .replace(/\s*(AM|PM)$/i, '');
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
    case 'devices':
      return (
        <svg {...common}>
          <path d="M4 14v-2a8 8 0 0 1 16 0v2" />
          <rect x="3" y="14" width="4" height="6" rx="1.5" />
          <rect x="17" y="14" width="4" height="6" rx="1.5" />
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
  const [eyeMood, setEyeMood] = useState<EyeMood>('normal');
  const [now, setNow] = useState(() => new Date());
  const [closedWidth, setClosedWidth] = useState<number>(150);
  const closedBarRef = useRef<HTMLDivElement>(null);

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
  const [clipboardQuery, setClipboardQuery] = useState('');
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
  });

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
      setClosedWidth(Math.max(120, Math.ceil(el.getBoundingClientRect().width)));
    };
    updateWidth();

    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, [
    isOpen,
    eyeMood,
    systemState.media?.isPlaying,
    copiedToast,
    screenshotToast,
    timerRunning,
    swRunning,
    timerRemainingSec,
    swElapsedMs,
    showClockInTimer,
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
    window.islandAPI?.setIgnoreMouseEvents(false);
    if (settings.triggerMode === 'hover' && !copiedToast && !screenshotToast) {
      setIsOpen(true);
    }
  };

  const handleMouseLeave = () => {
    window.islandAPI?.setIgnoreMouseEvents(true);
    if (settings.triggerMode === 'hover' && !isPinned) {
      setIsOpen(false);
    }
  };

  const handleShellClick = () => {
    if (settings.triggerMode === 'click' && !isOpen && !copiedToast && !screenshotToast) {
      setIsOpen(true);
    }
  };

  const navItems: { id: OpenTab; label: string }[] = [
    { id: 'home', label: 'Home' },
    { id: 'clipboard', label: 'Clipboard' },
    { id: 'calendar', label: 'Calendar' },
    { id: 'media', label: 'Media' },
    { id: 'devices', label: 'Devices' },
    { id: 'tools', label: 'Tools' },
  ];

  const media = systemState.media;
  const mediaDuration = media?.durationSec ?? 0;
  const mediaPosition = Math.min(media?.positionSec ?? 0, mediaDuration || 0);

  // Sync live lyric timestamp with playback
  useEffect(() => {
    setLiveLyricsPos(mediaPosition);
  }, [mediaPosition]);

  useEffect(() => {
    if (!media?.isPlaying) return;
    const id = window.setInterval(() => {
      setLiveLyricsPos((prev) => prev + 0.25);
    }, 250);
    return () => window.clearInterval(id);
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
      if (lyrics.synced[i].timeSec <= liveLyricsPos + 0.35) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [lyrics.synced, liveLyricsPos]);

  useEffect(() => {
    if (activeTab === 'media' && activeLyricRef.current) {
      activeLyricRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLyricIndex, activeTab]);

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

  return (
    <div className="overlay-stage">
      <div
        className={`island-shell ${isOpen ? 'is-open' : copiedToast || screenshotToast ? 'is-toast' : ''}`}
        style={isOpen ? undefined : { width: `${closedWidth}px` }}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onClick={handleShellClick}
      >
        <svg className="notch-ear notch-ear-left" viewBox="0 0 9 9" aria-hidden="true">
          <path d="M 9 0 L 0 0 A 9 9 0 0 1 9 9 Z" />
        </svg>
        <svg className="notch-ear notch-ear-right" viewBox="0 0 9 9" aria-hidden="true">
          <path d="M 0 0 L 9 0 A 9 9 0 0 0 0 9 Z" />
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
            ) : (
              <>
                <AnimatedEyes mood={eyeMood} size={10} />
                {(() => {
                  const closedMode = swRunning
                    ? 'stopwatch'
                    : timerRunning
                      ? showClockInTimer
                        ? 'clock'
                        : 'timer'
                      : 'clock';
                  return (
                    <span className="island-clock-slot">
                      <span key={closedMode} className="island-clock island-clock-slide">
                        {closedMode === 'stopwatch' && (
                          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <line x1="10" y1="2" x2="14" y2="2" />
                            <line x1="12" y1="14" x2="15" y2="11" />
                            <circle cx="12" cy="14" r="8" />
                          </svg>
                        )}
                        {closedMode === 'timer' && (
                          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M5 22h14" />
                            <path d="M5 2h14" />
                            <path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22" />
                            <path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2" />
                          </svg>
                        )}
                        <span>
                          {closedMode === 'stopwatch'
                            ? formatStopwatchClock(swElapsedMs, false)
                            : closedMode === 'timer'
                              ? formatTimerClock(timerRemainingSec)
                              : formatTime(now)}
                        </span>
                      </span>
                    </span>
                  );
                })()}
                {media?.isPlaying && (
                  <span className="closed-music-badge" aria-label="Playing music">
                    {media.thumbnail && (
                      <img className="closed-music-thumb" src={media.thumbnail} alt="" />
                    )}
                    <span className="closed-music-bars">
                      <span />
                      <span />
                      <span />
                    </span>
                  </span>
                )}
              </>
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
                  className={`nav-icon-btn ${activeTab === 'settings' ? 'active' : ''}`}
                  onClick={() => setActiveTab('settings')}
                  title="Settings"
                >
                  <NavIcon id="settings" />
                  {activeTab === 'settings' && <span>Settings</span>}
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
                        placeholder="Search clipboard history..."
                        value={clipboardQuery}
                        onChange={(e) => setClipboardQuery(e.target.value)}
                      />
                    </div>
                    <button
                      type="button"
                      className="clipboard-clear-btn"
                      disabled={!clipboardItems.some((item) => !item.pinned)}
                      title="Delete all unpinned items (keeps pinned items)"
                      onClick={async () => {
                        const next = await window.islandAPI?.clearClipboardHistory?.();
                        if (next) setClipboardItems(next);
                      }}
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M3 6h18" />
                        <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
                      </svg>
                      <span>Clear</span>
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
                      {filteredClipboardItems.map((item) => (
                        <div
                          key={item.id}
                          className={`clipboard-item ${item.pinned ? 'is-pinned' : ''}`}
                          onClick={() => window.islandAPI?.copyClipboardItem?.(item.id)}
                          title="Click to copy again"
                        >
                          <div className="clipboard-item-main">
                            {item.kind === 'image' && item.imageDataUrl ? (
                              <img className="clipboard-thumb" src={item.imageDataUrl} alt="" />
                            ) : (
                              <span className="clipboard-kind-badge">
                                {item.kind === 'files' ? '📁' : 'T'}
                              </span>
                            )}
                            <div className="clipboard-meta">
                              <span className="clipboard-preview">{item.preview}</span>
                              <span className="clipboard-time">
                                {formatTime(new Date(item.createdAt))} ·{' '}
                                {item.kind === 'files'
                                  ? `${item.files?.length ?? 1} file${(item.files?.length ?? 1) > 1 ? 's' : ''}`
                                  : item.kind === 'image'
                                  ? 'Image'
                                  : 'Text'}
                              </span>
                            </div>
                          </div>

                          <div className="clipboard-actions">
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
                </div>
              )}

              {activeTab === 'calendar' && (
                <CalendarTimerPanel
                  timerRemainingSec={timerRemainingSec}
                  timerRunning={timerRunning}
                  timerDone={timerDone}
                  onSelectTimerPreset={(sec) => {
                    setTimerRunning(false);
                    setTimerDone(false);
                    setTimerTotalSec(sec);
                    setTimerRemainingSec(sec);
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
                <div className="media-split">
                  <div className="media-left-col">
                    <div className="media-header-row">
                      <div className="media-cover-clean">
                        {media?.thumbnail ? (
                          <img src={media.thumbnail} alt="" />
                        ) : (
                          '♪'
                        )}
                      </div>
                      <div className="media-meta-stack">
                        <span className="media-track-title">
                          {media?.title || 'No Media Playing'}
                        </span>
                        <span className="media-track-artist">
                          {media
                            ? [media.artist, media.sourceApp].filter(Boolean).join(' · ')
                            : 'Play a song to view lyrics'}
                        </span>
                      </div>
                    </div>

                    <div className="media-player-bottom">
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

                  <div className="media-lyrics-panel">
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
                            onClick={() =>
                              window.islandAPI?.sendMediaCommand?.(
                                `media:seek:${Math.floor(line.timeSec)}`
                              )
                            }
                          >
                            {line.text}
                          </div>
                        );
                      })
                    ) : lyrics.plain && lyrics.plain.length > 0 ? (
                      lyrics.plain.map((line, i) => (
                        <div key={i} className="lyric-line active" style={{ fontSize: 12, fontWeight: 500 }}>
                          {line}
                        </div>
                      ))
                    ) : (
                      <span className="lyric-empty">No lyrics found for this track.</span>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'devices' && (
                <div className="panel-grid">
                  <div className="mini-card">
                    <span className="mini-card-label">Connected Audio</span>
                    <span className="mini-card-value">Earphones</span>
                    <span className="mini-card-sub">Battery % · Charging status</span>
                  </div>
                  <div className="mini-card">
                    <span className="mini-card-label">Peripherals</span>
                    <span className="mini-card-value">Ready</span>
                    <span className="mini-card-sub">Custom device modes &amp; alerts</span>
                  </div>
                </div>
              )}

              {activeTab === 'tools' && (
                <div className="tools-grid">
                  <button type="button" className="tool-tile">
                    <span>📸</span>
                    <span>Screenshot</span>
                  </button>
                  <button type="button" className="tool-tile">
                    <span>⏺</span>
                    <span>Screen Record</span>
                  </button>
                  <button type="button" className="tool-tile">
                    <span>📅</span>
                    <span>Calendar</span>
                  </button>
                  <button type="button" className="tool-tile">
                    <span>🎙</span>
                    <span>Voice Typing</span>
                  </button>
                  <button type="button" className="tool-tile">
                    <span>⏱</span>
                    <span>Stopwatch</span>
                  </button>
                  <button type="button" className="tool-tile">
                    <span>🤖</span>
                    <span>AI Approvals</span>
                  </button>
                </div>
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
