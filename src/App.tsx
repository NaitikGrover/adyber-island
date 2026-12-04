import { useEffect, useMemo, useRef, useState } from 'react';
import obsidianBlackTheme from '../themes/obsidian-black.json';
import midnightGlassTheme from '../themes/midnight-glass.json';
import { AnimatedEyes, type EyeMood } from './components/AnimatedEyes';
import { SquigglyMediaBar } from './components/SquigglyMediaBar';
import type { IslandSettings, IslandTheme, SystemTelemetryState } from './types';

type OpenTab = 'home' | 'clipboard' | 'shelf' | 'media' | 'devices' | 'tools' | 'settings';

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

function formatTime(date: Date): string {
  return date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

function formatCountdown(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatNetSpeed(bps: number): string {
  if (bps < 1024) return `${bps} B/s`;
  if (bps < 1024 * 1024) return `${Math.round(bps / 1024)} KB/s`;
  return `${(bps / (1024 * 1024)).toFixed(1)} MB/s`;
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
          <path d="M4 13V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v7" />
          <path d="M4 13h4l2 3h4l2-3h4v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-5Z" />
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
    media: null,
  });

  useEffect(() => {
    if (!window.islandAPI?.onSystemState) return;
    return window.islandAPI.onSystemState((next) => {
      setSystemState(next);
    });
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
  }, [isOpen, eyeMood, systemState.media?.isPlaying]);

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
    if (settings.triggerMode === 'hover') {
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
    if (settings.triggerMode === 'click' && !isOpen) {
      setIsOpen(true);
    }
  };

  const navItems: { id: OpenTab; label: string }[] = [
    { id: 'home', label: 'Home' },
    { id: 'clipboard', label: 'Clipboard' },
    { id: 'shelf', label: 'Shelf' },
    { id: 'media', label: 'Media' },
    { id: 'devices', label: 'Devices' },
    { id: 'tools', label: 'Tools' },
  ];

  const media = systemState.media;
  const mediaDuration = media?.durationSec ?? 0;
  const mediaPosition = Math.min(media?.positionSec ?? 0, mediaDuration || 0);

  return (
    <div className="overlay-stage">
      <div
        className={`island-shell ${isOpen ? 'is-open' : ''}`}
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
            <AnimatedEyes mood={eyeMood} size={10} />
            <span className="island-clock">{formatTime(now)}</span>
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
          </div>
        ) : (
          <div className="island-open-content">
            <div className="island-tab-panel">
              {activeTab === 'home' && (
                <div className="home-stage">
                  <div className="home-player-card">
                    {media?.thumbnail && (
                      <div
                        className="home-player-glow"
                        style={{ backgroundImage: `url(${media.thumbnail})` }}
                      />
                    )}
                    <div className="home-player-cover">
                      {media?.thumbnail ? (
                        <img src={media.thumbnail} alt="" />
                      ) : (
                        '♪'
                      )}
                    </div>
                    <div className="home-player-meta">
                      <span className="home-title">
                        {media?.title || 'No Media Playing'}
                      </span>
                      <span className="home-sub">
                        {media
                          ? [media.artist, media.sourceApp].filter(Boolean).join(' · ')
                          : 'Spotify, Chrome, Brave & Windows Media'}
                      </span>
                    </div>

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

                    <div className="home-media-controls-row">
                      <button
                        type="button"
                        className="ghost-icon-btn"
                        aria-label="Previous or Rewind"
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
                        aria-label="Next or Forward"
                        onClick={() => window.islandAPI?.sendMediaCommand?.('media:next')}
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M16 6h2v12h-2zm-10 12 8.5-6L6 6z" />
                        </svg>
                      </button>
                    </div>
                  </div>

                  <div className="home-health-col" aria-label="PC Health">
                    <div className="health-row">
                      <span className="health-label">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <rect x="4" y="4" width="16" height="16" rx="2" />
                          <rect x="9" y="9" width="6" height="6" />
                        </svg>
                        CPU
                      </span>
                      <span className="health-val">{systemState.cpuPct}%</span>
                    </div>
                    <div className="health-row">
                      <span className="health-label">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M2 12h4l3-7 4 14 3-7h6" />
                        </svg>
                        GPU
                      </span>
                      <span className="health-val">{systemState.gpuPct}%</span>
                    </div>
                    <div className="health-row">
                      <span className="health-label">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M6 19v-8a6 6 0 0 1 12 0v8" />
                          <path d="M4 19h16" />
                        </svg>
                        RAM
                      </span>
                      <span className="health-val">{systemState.ramPct}%</span>
                    </div>
                    <div className="health-row">
                      <span className="health-label">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M5 12.55a11 11 0 0 1 14.08 0M8.53 16.11a6 6 0 0 1 6.95 0M12 20h.01" />
                        </svg>
                        Net
                      </span>
                      <span className="health-val">{formatNetSpeed(systemState.netDownBps)}</span>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'clipboard' && (
                <div className="panel-grid">
                  <div className="mini-card" style={{ gridColumn: 'span 2' }}>
                    <span className="mini-card-label">Clipboard History</span>
                    <span className="mini-card-value">No recent clips yet</span>
                    <span className="mini-card-sub">
                      Copied text, links, and screenshots will appear here for 1-click paste &amp; pinning.
                    </span>
                  </div>
                </div>
              )}

              {activeTab === 'shelf' && (
                <div className="panel-grid">
                  <div className="mini-card" style={{ gridColumn: 'span 2' }}>
                    <span className="mini-card-label">File Shelf &amp; Drag-and-Drop</span>
                    <span className="mini-card-value">Drop files here</span>
                    <span className="mini-card-sub">
                      Stage temporary files or drop directly to upload to connected plugins (e.g., Google Drive).
                    </span>
                  </div>
                </div>
              )}

              {activeTab === 'media' && (
                <div className="media-split">
                  <div className="media-left">
                    <div className="media-cover">
                      {media?.thumbnail ? (
                        <img src={media.thumbnail} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 10 }} />
                      ) : (
                        '♪'
                      )}
                    </div>
                    <div className="media-info">
                      <span className="mini-card-value">{media?.title || 'No Media Playing'}</span>
                      <span className="mini-card-sub">
                        {media
                          ? [media.artist, media.sourceApp].filter(Boolean).join(' · ')
                          : 'Waiting for Windows media'}
                      </span>
                      <div className="media-controls">
                        <button
                          type="button"
                          className="media-btn"
                          aria-label="Rewind"
                          onClick={() => window.islandAPI?.sendMediaCommand?.('media:rewind')}
                        >
                          ⏮
                        </button>
                        <button
                          type="button"
                          className="media-btn"
                          aria-label="Play or Pause"
                          onClick={() => window.islandAPI?.sendMediaCommand?.('media:toggle')}
                        >
                          {media?.isPlaying ? '⏸' : '▶'}
                        </button>
                        <button
                          type="button"
                          className="media-btn"
                          aria-label="Forward"
                          onClick={() => window.islandAPI?.sendMediaCommand?.('media:forward')}
                        >
                          ⏭
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="media-lyrics">
                    {media
                      ? `Playing via ${media.sourceApp || 'Windows Media'} (${formatCountdown(mediaPosition)} / ${formatCountdown(mediaDuration)})`
                      : 'Synced lyrics will stream here when a track is playing via Windows GSMTC.'}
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
          </div>
        )}
      </div>
    </div>
  );
}
