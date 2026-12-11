import { useEffect, useState } from 'react';
import type {
  AvatarPreset,
  ClosedPillItemConfig,
  ClosedPillItemId,
  IslandHotkeys,
  IslandSettings,
  MusicBuddyStyle,
  OpenNavTabId,
} from './types';

type SettingsSection =
  | 'character'
  | 'closed-pill'
  | 'extended-menu'
  | 'general'
  | 'appearance'
  | 'hotkeys'
  | 'clipboard';

const DEFAULT_CLOSED_PILL_ITEMS: ClosedPillItemConfig[] = [
  { id: 'avatar', enabled: true, slot: 'left' },
  { id: 'clock', enabled: true, slot: 'mid' },
  { id: 'music', enabled: true, slot: 'right' },
  { id: 'weather', enabled: false, slot: 'right' },
];

const DEFAULT_EXTENDED_MENU_ORDER: OpenNavTabId[] = [
  'home',
  'clipboard',
  'shelf',
  'command',
  'calendar',
  'media',
  'notepad',
  'tools',
];

const EXTENDED_TAB_LABELS: Record<OpenNavTabId, string> = {
  home: 'Home',
  clipboard: 'Clipboard',
  shelf: 'File Shelf',
  command: 'Command',
  calendar: 'Calendar',
  media: 'Media',
  notepad: 'Notepad',
  tools: 'Tools',
};

const CLOSED_PILL_META: Record<ClosedPillItemId, { label: string; sub: string }> = {
  avatar: { label: 'Avatar / Eyes', sub: 'Character companion in the folded pill' },
  clock: { label: 'Clock / Timer', sub: 'Current time, timer, or stopwatch' },
  music: { label: 'Music Badge', sub: 'Now-playing artwork & equalizer' },
  weather: { label: 'Weather', sub: 'Live temperature indicator' },
};

const ISLAND_COLORS = [
  { label: 'Theme Default', value: '' },
  { label: 'Midnight', value: '#181822' },
  { label: 'Navy', value: '#13223a' },
  { label: 'Violet', value: '#27193f' },
  { label: 'Forest', value: '#122c23' },
  { label: 'Burgundy', value: '#381523' },
  { label: 'Espresso', value: '#2d2118' },
  { label: 'Cream', value: '#eee8dc' },
  { label: 'Mint', value: '#dcefe8' },
  { label: 'Lavender', value: '#e6e2f5' },
];

const ACCENT_COLORS = [
  { label: 'White', value: '#ffffff' },
  { label: 'Blue', value: '#3b82f6' },
  { label: 'Indigo', value: '#818cf8' },
  { label: 'Green', value: '#22c55e' },
  { label: 'Amber', value: '#f59e0b' },
  { label: 'Rose', value: '#ec4899' },
  { label: 'Purple', value: '#a855f7' },
];

const BROWSER_EXES = [
  'chrome.exe',
  'msedge.exe',
  'brave.exe',
  'firefox.exe',
  'opera.exe',
  'vivaldi.exe',
  'tor.exe',
];

const DEFAULT_HOTKEYS: IslandHotkeys = {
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
};

function formatAccelerator(e: React.KeyboardEvent): string | null {
  const key = e.key;
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(key)) return null;
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('CommandOrControl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  if (parts.length === 0) return null;
  const normalized =
    key === ' '
      ? 'Space'
      : key.length === 1
        ? key.toUpperCase()
        : key.replace(/^Arrow/, '');
  parts.push(normalized);
  return parts.join('+');
}

function prettyAccel(accel: string): string {
  return accel
    .replace(/CommandOrControl/g, 'Ctrl')
    .replace(/\+/g, ' + ');
}

function formatPreviewTime(tf: IslandSettings['timeFormat']): string {
  const now = new Date();
  if (tf === '24h') {
    return now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
  }
  return now
    .toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
    .replace(/\s*(AM|PM)$/i, '');
}

function isPreviewLight(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62;
}

function FoldedIslandPreview({ settings }: { settings: IslandSettings }) {
  const isGlass = settings.themeMode === 'glass';
  const light = settings.islandColor
    ? isPreviewLight(settings.islandColor)
    : settings.themeMode === 'light';
  const glassTint = settings.islandColor
    ? `${settings.islandColor}78`
    : 'rgba(24, 28, 38, 0.48)';
  const bg = isGlass
    ? glassTint
    : settings.islandColor || (light ? '#f2f3f7' : '#0b0b0e');
  const fg = light ? '#0b0b0e' : '#f5f5f7';
  const opacity = 1 - (settings.foldedTransparency ?? 0) / 100;

  const pillItems = settings.closedPillItems?.length
    ? settings.closedPillItems
    : DEFAULT_CLOSED_PILL_ITEMS;
  const orderedPreviewItems = pillItems.filter((i) => i.enabled);

  return (
    <div className="preview-stage-card">
      <div
        className={`preview-folded-pill shape-${settings.islandShape} ${settings.characterSize === 'large' ? 'pill-large' : settings.characterSize === 'small' ? 'pill-small' : ''} size-${settings.islandSize} ${isGlass ? 'is-glass-ui' : ''}`}
        style={{ background: isGlass ? `linear-gradient(165deg, rgba(255,255,255,0.22) 0%, ${bg} 55%)` : bg, color: fg, opacity: Math.max(0.2, opacity) }}
      >
        {settings.islandShape === 'notch' && (
          <>
            <svg className="preview-ear left" viewBox="0 0 9 9" style={{ fill: bg }}>
              <path d="M 9 0 L 0 0 A 9 9 0 0 1 9 9 Z" />
            </svg>
            <svg className="preview-ear right" viewBox="0 0 9 9" style={{ fill: bg }}>
              <path d="M 0 0 L 9 0 A 9 9 0 0 0 0 9 Z" />
            </svg>
          </>
        )}
        {orderedPreviewItems.map((item) => {
          if (item.id === 'avatar') {
            if (settings.character === 'eyes') {
              return (
                <span key="avatar" className="preview-eyes">
                  <span />
                  <span />
                </span>
              );
            }
            if (settings.character === 'legs') {
              return (
                <svg key="avatar" width="20" height="10" viewBox="0 0 24 12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                  <path d="M4 8.5c1.5-3 4.5-3 6 0" />
                  <path d="M14 8.5c1.5-3 4.5-3 6 0" />
                </svg>
              );
            }
            return null;
          }
          if (item.id === 'clock') {
            return (
              <span key="clock" className="preview-time">
                {formatPreviewTime(settings.timeFormat)}
              </span>
            );
          }
          if (item.id === 'weather') {
            return (
              <span key="weather" className="preview-weather">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />
                </svg>
                <span>24°</span>
              </span>
            );
          }
          if (item.id === 'music') {
            return (
              <span key="music" className={`preview-bars buddy-${settings.musicBuddy}`}>
                <span />
                <span />
                <span />
              </span>
            );
          }
          return null;
        })}
        {settings.character === 'legs' && (
          <svg className="preview-legs-dangler" width="32" height="15" viewBox="0 0 38 18" fill="none">
            <path d="M11 0 L9 9 L12 14" stroke="#0b0b0e" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            <rect x="9" y="12.5" width="7" height="4.2" rx="2.1" fill="#84cc16" transform="rotate(-12 12 14)" />
            <path d="M27 0 L29 9 L26 14" stroke="#0b0b0e" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            <rect x="22" y="12.5" width="7" height="4.2" rx="2.1" fill="#84cc16" transform="rotate(12 25 14)" />
          </svg>
        )}
      </div>
      <span className="preview-stage-label">The folded island</span>
    </div>
  );
}

const CHARACTER_CARDS: AvatarPreset[] = [
  { id: 'none', name: 'None', desc: 'Clock-only minimal folded pill.', character: 'none' },
  { id: 'eyes', name: 'Eyes', desc: 'Expressive eyes that follow your cursor.', character: 'eyes' },
  {
    id: 'legs',
    name: 'Island on legs',
    desc: 'The island itself is the character: eyes inside, legs below.',
    character: 'legs',
  },
];

export default function SettingsPage() {
  const [section, setSection] = useState<SettingsSection>('character');
  const [settings, setSettings] = useState<IslandSettings | null>(null);
  const [openApps, setOpenApps] = useState<string[] | null>(null);
  const [recordingKey, setRecordingKey] = useState<keyof IslandHotkeys | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [dragClosedIdx, setDragClosedIdx] = useState<number | null>(null);
  const [dragExtIdx, setDragExtIdx] = useState<number | null>(null);

  useEffect(() => {
    window.islandAPI?.getSettings?.().then((s) => setSettings(s));
    const unsub = window.islandAPI?.onSettingsUpdated?.((s) => setSettings(s));
    return () => unsub?.();
  }, []);

  const patch = async (partial: Partial<IslandSettings>) => {
    if (!settings) return;
    const optimistic: IslandSettings = {
      ...settings,
      ...partial,
      hotkeys: partial.hotkeys ? { ...settings.hotkeys, ...partial.hotkeys } : settings.hotkeys,
    };
    setSettings(optimistic);
    const saved = await window.islandAPI?.saveSettings?.(partial);
    if (saved) setSettings(saved);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1200);
  };

  const applyAvatarPreset = async (preset: AvatarPreset) => {
    const nextPatch: Partial<IslandSettings> = { character: preset.character };
    if (preset.timeFormat) nextPatch.timeFormat = preset.timeFormat;
    if (preset.themeMode) nextPatch.themeMode = preset.themeMode;
    if (preset.islandColor !== undefined) nextPatch.islandColor = preset.islandColor;
    if (preset.accentColor) nextPatch.accentColor = preset.accentColor;
    if (preset.islandShape) nextPatch.islandShape = preset.islandShape;
    if (preset.closedPillItems) nextPatch.closedPillItems = preset.closedPillItems;
    if (preset.extendedMenuOrder) nextPatch.extendedMenuOrder = preset.extendedMenuOrder;
    if (preset.showClipboard !== undefined) nextPatch.showClipboard = preset.showClipboard;
    await patch(nextPatch);
  };

  if (!settings) {
    return <div className="settings-page-shell loading">Loading settings...</div>;
  }

  const addProcesses = (exes: string[]) => {
    const existing = settings.chosenApps
      .split(/\r?\n/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const merged = Array.from(new Set([...existing, ...exes.map((x) => x.toLowerCase())]));
    void patch({ chosenApps: merged.join('\n') });
  };

  const handlePickApps = async () => {
    const apps = await window.islandAPI?.getRunningApps?.();
    setOpenApps(apps ?? []);
  };

  return (
    <div className="settings-page-shell">
      <aside className="settings-sidebar">
        <div className="settings-brand">
          <span className="settings-brand-logo" aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 256 256">
              <rect x="6" y="6" width="244" height="244" rx="54" fill="#121218" stroke="rgba(255,255,255,0.16)" strokeWidth="10" />
              <rect x="64" y="84" width="48" height="88" rx="24" fill="#f8f8fa" />
              <rect x="144" y="84" width="48" height="88" rx="24" fill="#f8f8fa" />
            </svg>
          </span>
          <div>
            <div className="settings-brand-name">Adyber Island</div>
            <div className="settings-brand-ver">v1.0.5 Settings</div>
          </div>
        </div>

        <nav className="settings-nav">
          {(
            [
              { id: 'character', label: 'Character' },
              { id: 'closed-pill', label: 'Closed Pill' },
              { id: 'extended-menu', label: 'Extended Menu' },
              { id: 'general', label: 'General' },
              { id: 'appearance', label: 'Appearance' },
              { id: 'hotkeys', label: 'Hotkeys' },
              { id: 'clipboard', label: 'Clipboard' },
            ] as { id: SettingsSection; label: string }[]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              className={`settings-nav-item ${section === item.id ? 'active' : ''}`}
              onClick={() => setSection(item.id)}
            >
              <span className="settings-nav-icon" aria-hidden="true">
                {item.id === 'character' && (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="8" r="4" />
                    <path d="M5 20a7 7 0 0 1 14 0" />
                  </svg>
                )}
                {item.id === 'closed-pill' && (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="8" width="18" height="8" rx="4" />
                    <circle cx="8.5" cy="12" r="1" fill="currentColor" />
                    <path d="M13 12h4" />
                  </svg>
                )}
                {item.id === 'extended-menu' && (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="4" width="18" height="16" rx="3" />
                    <path d="M7 16h10" />
                  </svg>
                )}
                {item.id === 'general' && (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="3" />
                    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                  </svg>
                )}
                {item.id === 'appearance' && (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
                    <circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
                    <circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
                    <circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
                    <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z" />
                  </svg>
                )}
                {item.id === 'hotkeys' && (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="2" y="4" width="20" height="16" rx="2" />
                    <path d="M6 8h.01M10 8h.01M14 8h.01M18 8h.01M8 12h.01M12 12h.01M16 12h.01M7 16h10" />
                  </svg>
                )}
                {item.id === 'clipboard' && (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="8" y="2" width="8" height="4" rx="1" />
                    <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
                  </svg>
                )}
              </span>
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="settings-sidebar-foot">
          {savedNotice ? <span className="settings-saved-pill">Saved</span> : <span>Auto-saved</span>}
        </div>
      </aside>

      <main className="settings-main">
        {section === 'character' && (
          <div className="settings-section">
            <div className="settings-sticky-head">
              <div className="settings-head-row">
                <div>
                  <h1 className="settings-h1">Character</h1>
                  <p className="settings-head-sub">Customize your notch companion &amp; pill size</p>
                </div>
              </div>
              <FoldedIslandPreview settings={settings} />
            </div>

            <div className="settings-card">
              <div className="settings-row">
                <div>
                  <div className="settings-label">Size in the pill</div>
                  <div className="settings-sub">Height and presence of the folded pill</div>
                </div>
                <div className="settings-seg">
                  {(
                    [
                      { id: 'small', label: 'Small' },
                      { id: 'usual', label: 'Usual' },
                      { id: 'large', label: 'Large' },
                    ] as const
                  ).map((sz) => (
                    <button
                      key={sz.id}
                      type="button"
                      className={settings.characterSize === sz.id ? 'active' : ''}
                      onClick={() => void patch({ characterSize: sz.id })}
                    >
                      {sz.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-label">Eyes follow pointer</div>
                  <div className="settings-sub">Track cursor position with the notch eyes</div>
                </div>
                <button
                  type="button"
                  className={`settings-switch ${settings.eyesFollowCursor !== false ? 'on' : ''}`}
                  onClick={() =>
                    void patch({ eyesFollowCursor: settings.eyesFollowCursor === false })
                  }
                  aria-label="Toggle eyes follow pointer"
                >
                  <span />
                </button>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-label">While playing music</div>
                  <div className="settings-sub">Animation on the pill during playback</div>
                </div>
                <div className="settings-seg">
                  {(['bars', 'bounce', 'pulse'] as MusicBuddyStyle[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={settings.musicBuddy === m ? 'active' : ''}
                      onClick={() => void patch({ musicBuddy: m })}
                    >
                      {m[0].toUpperCase() + m.slice(1)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="settings-char-cards">
              {CHARACTER_CARDS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`settings-char-tile ${settings.character === c.character ? 'active' : ''}`}
                  onClick={() => void applyAvatarPreset(c)}
                >
                  <div className="settings-char-thumb">
                    <div className="settings-char-mini-pill">
                      {c.id === 'eyes' && (
                        <span className="preview-eyes">
                          <span />
                          <span />
                        </span>
                      )}
                      {c.id === 'legs' && (
                        <>
                          <svg width="24" height="11" viewBox="0 0 24 12" fill="none" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round">
                            <path d="M4 8.5c1.5-3 4.5-3 6 0" />
                            <path d="M14 8.5c1.5-3 4.5-3 6 0" />
                          </svg>
                          <svg className="settings-char-mini-legs" width="36" height="17" viewBox="0 0 38 18" fill="none">
                            <path d="M11 0 L9 9 L12 14" stroke="#0b0b0e" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                            <rect x="9" y="12.5" width="7" height="4.2" rx="2.1" fill="#84cc16" transform="rotate(-12 12 14)" />
                            <path d="M27 0 L29 9 L26 14" stroke="#0b0b0e" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                            <rect x="22" y="12.5" width="7" height="4.2" rx="2.1" fill="#84cc16" transform="rotate(12 25 14)" />
                          </svg>
                        </>
                      )}
                      {c.id === 'none' && <span className="settings-char-none">12:00</span>}
                    </div>
                  </div>
                  <div className="settings-char-title">{c.name}</div>
                  <div className="settings-char-desc">{c.desc}</div>
                </button>
              ))}
            </div>
          </div>
        )}

        {section === 'general' && (
          <div className="settings-section">
            <div className="settings-sticky-head">
              <div className="settings-head-row">
                <div>
                  <h1 className="settings-h1">General</h1>
                  <p className="settings-head-sub">Behavior, startup, and window visibility</p>
                </div>
              </div>
              <FoldedIslandPreview settings={settings} />
            </div>

            <div className="settings-card">
              <div className="settings-row">
                <div>
                  <div className="settings-label">Language</div>
                  <div className="settings-sub">Use English or match your Windows system language</div>
                </div>
                <div className="settings-seg">
                  {(
                    [
                      { id: 'en', label: 'English' },
                      { id: 'system', label: 'System' },
                    ] as const
                  ).map((lang) => (
                    <button
                      key={lang.id}
                      type="button"
                      className={(settings.language || 'en') === lang.id ? 'active' : ''}
                      onClick={() => void patch({ language: lang.id })}
                    >
                      {lang.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-label">Start with Windows</div>
                  <div className="settings-sub">Launch Adyber Island automatically on sign-in</div>
                </div>
                <button
                  type="button"
                  className={`settings-switch ${settings.startWithWindows ? 'on' : ''}`}
                  onClick={() => void patch({ startWithWindows: !settings.startWithWindows })}
                >
                  <span />
                </button>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-label">Hide in full-screen apps</div>
                  <div className="settings-sub">Automatically slide away when a full-screen window is active</div>
                </div>
                <button
                  type="button"
                  className={`settings-switch ${settings.hideInFullscreen ? 'on' : ''}`}
                  onClick={() => void patch({ hideInFullscreen: !settings.hideInFullscreen })}
                >
                  <span />
                </button>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-label">Show island in screenshots &amp; recordings</div>
                  <div className="settings-sub">Allow screen capture tools to see the island overlay</div>
                </div>
                <button
                  type="button"
                  className={`settings-switch ${settings.showInCapture ? 'on' : ''}`}
                  onClick={() => void patch({ showInCapture: !settings.showInCapture })}
                >
                  <span />
                </button>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-label">Hide the island until it is needed</div>
                  <div className="settings-sub">Tuck the island above the top edge until you move your mouse there</div>
                </div>
                <button
                  type="button"
                  className={`settings-switch ${settings.autoHide ? 'on' : ''}`}
                  onClick={() => void patch({ autoHide: !settings.autoHide })}
                >
                  <span />
                </button>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-label">Stay in sight on desktop</div>
                  <div className="settings-sub">Keep the island visible above the desktop</div>
                </div>
                <button
                  type="button"
                  className={`settings-switch ${settings.stayOnDesktop ? 'on' : ''}`}
                  onClick={() => void patch({ stayOnDesktop: !settings.stayOnDesktop })}
                >
                  <span />
                </button>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-label">Welcome onboarding</div>
                  <div className="settings-sub">Replay the first-time setup and theme picker</div>
                </div>
                <button
                  type="button"
                  className="settings-reset-btn"
                  onClick={() => window.islandAPI?.openOnboarding?.()}
                >
                  Open
                </button>
              </div>
            </div>

            <div className="settings-card">
              <div className="settings-row">
                <div>
                  <div className="settings-label">The island in chosen apps</div>
                  <div className="settings-sub">
                    While a window of one of these apps is in front, the island leaves the screen and comes back from the top edge. One process name per line: photoshop.exe, premiere.exe.
                  </div>
                </div>
                <div className="settings-seg">
                  <button
                    type="button"
                    className={settings.chosenAppsMode === 'hide' ? 'active' : ''}
                    onClick={() => void patch({ chosenAppsMode: 'hide' })}
                  >
                    Hide
                  </button>
                  <button
                    type="button"
                    className={settings.chosenAppsMode === 'keep' ? 'active' : ''}
                    onClick={() => void patch({ chosenAppsMode: 'keep' })}
                  >
                    Keep
                  </button>
                </div>
              </div>

              <textarea
                className="settings-textarea"
                rows={4}
                placeholder={'photoshop.exe\npremiere.exe'}
                value={settings.chosenApps}
                onChange={(e) => void patch({ chosenApps: e.target.value })}
              />

              <div className="settings-app-actions">
                <button type="button" className="settings-pill-btn" onClick={handlePickApps}>
                  Pick from open apps
                </button>
                <button
                  type="button"
                  className="settings-pill-btn"
                  onClick={() => addProcesses(BROWSER_EXES)}
                >
                  Browsers
                </button>
                <span className="settings-hint-inline">
                  &ldquo;Browsers&rdquo; adds Chrome, Edge, Brave, Firefox, Opera, Vivaldi, and Tor.
                </span>
              </div>

              {openApps && (
                <div className="settings-open-apps">
                  {openApps.length === 0 ? (
                    <span className="settings-sub">No windowed apps detected.</span>
                  ) : (
                    openApps.map((exe) => (
                      <button
                        key={exe}
                        type="button"
                        className="settings-app-chip"
                        onClick={() => addProcesses([exe])}
                      >
                        + {exe}
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {section === 'appearance' && (
          <div className="settings-section">
            <div className="settings-sticky-head">
              <div className="settings-head-row">
                <div>
                  <h1 className="settings-h1">Appearance</h1>
                  <p className="settings-head-sub">Shape, Glass UI theme, colors &amp; transparency</p>
                </div>
              </div>
              <FoldedIslandPreview settings={settings} />
            </div>

            <div className="settings-card">
              <div className="settings-row">
                <div>
                  <div className="settings-label">Island shape</div>
                  <div className="settings-sub">Top-attached notch or floating pill</div>
                </div>
                <div className="settings-seg">
                  <button
                    type="button"
                    className={settings.islandShape === 'notch' ? 'active' : ''}
                    onClick={() => void patch({ islandShape: 'notch' })}
                  >
                    Notch
                  </button>
                  <button
                    type="button"
                    className={settings.islandShape === 'pill' ? 'active' : ''}
                    onClick={() => void patch({ islandShape: 'pill' })}
                  >
                    Pill
                  </button>
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-label">Theme</div>
                  <div className="settings-sub">Black, white, system, or Apple Liquid Glass UI</div>
                </div>
                <div className="settings-seg">
                  {(
                    [
                      { id: 'dark', label: 'Black' },
                      { id: 'light', label: 'White' },
                      { id: 'system', label: 'System' },
                      { id: 'glass', label: 'Glass UI' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={settings.themeMode === t.id ? 'active' : ''}
                      onClick={() => void patch({ themeMode: t.id })}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row-col">
                <div className="settings-label">Island colour</div>
                <div className="settings-sub">
                  A colour of its own instead of the theme&apos;s. Text contrast adapts automatically.
                </div>
                <div className="settings-color-row">
                  {ISLAND_COLORS.map((c) => (
                    <button
                      key={c.label}
                      type="button"
                      title={c.label}
                      className={`settings-color-dot ${settings.islandColor === c.value ? 'active' : ''} ${c.value === '' ? 'default-split' : ''}`}
                      style={c.value ? { background: c.value } : undefined}
                      onClick={() => void patch({ islandColor: c.value })}
                    />
                  ))}
                  <label className="settings-color-wheel" title="Custom colour">
                    <input
                      type="color"
                      value={settings.islandColor || '#181822'}
                      onChange={(e) => void patch({ islandColor: e.target.value })}
                    />
                  </label>
                </div>
              </div>

              <div className="settings-row-col">
                <div className="settings-label">Accent colour</div>
                <div className="settings-sub">
                  Colour for active Wi-Fi/Bluetooth tiles, Volume &amp; Brightness bars, and Music timeline.
                </div>
                <div className="settings-color-row">
                  {ACCENT_COLORS.map((c) => (
                    <button
                      key={c.label}
                      type="button"
                      title={c.label}
                      className={`settings-color-dot ${(settings.accentColor || '#ffffff') === c.value ? 'active' : ''}`}
                      style={{ background: c.value }}
                      onClick={() => void patch({ accentColor: c.value })}
                    />
                  ))}
                  <label className="settings-color-wheel" title="Custom accent colour">
                    <input
                      type="color"
                      value={settings.accentColor || '#ffffff'}
                      onChange={(e) => void patch({ accentColor: e.target.value })}
                    />
                  </label>
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-label">Folded island size</div>
                  <div className="settings-sub">Scale of the closed pill</div>
                </div>
                <div className="settings-seg">
                  {(['compact', 'default', 'large'] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      className={settings.islandSize === sz ? 'active' : ''}
                      onClick={() => void patch({ islandSize: sz })}
                    >
                      {sz[0].toUpperCase() + sz.slice(1)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-label">Open island size</div>
                  <div className="settings-sub">Size of the extended island menu</div>
                </div>
                <div className="settings-seg">
                  {(['compact', 'default', 'large'] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      className={(settings.openIslandSize || 'default') === sz ? 'active' : ''}
                      onClick={() => void patch({ openIslandSize: sz })}
                    >
                      {sz[0].toUpperCase() + sz.slice(1)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-label">Transparency of the folded island</div>
                  <div className="settings-sub">The pill and its cards</div>
                </div>
                <div className="settings-range-wrap">
                  <input
                    type="range"
                    min={0}
                    max={80}
                    value={settings.foldedTransparency}
                    onChange={(e) => void patch({ foldedTransparency: Number(e.target.value) })}
                  />
                  <span className="settings-range-val">{settings.foldedTransparency} %</span>
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-label">Transparency of the open island</div>
                  <div className="settings-sub">Expanded menu surface</div>
                </div>
                <div className="settings-range-wrap">
                  <input
                    type="range"
                    min={0}
                    max={80}
                    value={settings.openTransparency}
                    onChange={(e) => void patch({ openTransparency: Number(e.target.value) })}
                  />
                  <span className="settings-range-val">{settings.openTransparency} %</span>
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-label">Time format</div>
                  <div className="settings-sub">The clock on the island</div>
                </div>
                <div className="settings-seg">
                  {(
                    [
                      { id: 'auto', label: 'Auto' },
                      { id: '24h', label: '24-hour' },
                      { id: '12h', label: '12-hour' },
                    ] as const
                  ).map((tf) => (
                    <button
                      key={tf.id}
                      type="button"
                      className={settings.timeFormat === tf.id ? 'active' : ''}
                      onClick={() => void patch({ timeFormat: tf.id })}
                    >
                      {tf.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-label">Open delay</div>
                  <div className="settings-sub">Milliseconds before expanding on hover (default 150 ms)</div>
                </div>
                <div className="settings-range-wrap">
                  <input
                    type="range"
                    min={0}
                    max={800}
                    step={25}
                    value={settings.openDelayMs}
                    onChange={(e) => void patch({ openDelayMs: Number(e.target.value) })}
                  />
                  <span className="settings-range-val">{settings.openDelayMs} ms</span>
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-label">Close delay</div>
                  <div className="settings-sub">Milliseconds before folding on mouse leave (default 350 ms)</div>
                </div>
                <div className="settings-range-wrap">
                  <input
                    type="range"
                    min={0}
                    max={1000}
                    step={25}
                    value={settings.closeDelayMs}
                    onChange={(e) => void patch({ closeDelayMs: Number(e.target.value) })}
                  />
                  <span className="settings-range-val">{settings.closeDelayMs} ms</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {section === 'closed-pill' && (
          <div className="settings-section">
            <div className="settings-sticky-head">
              <div className="settings-head-row">
                <div>
                  <h1 className="settings-h1">Closed Pill</h1>
                  <p className="settings-head-sub">Drag items to reorder their position and toggle visibility</p>
                </div>
                <button
                  type="button"
                  className="settings-reset-btn"
                  onClick={() => void patch({ closedPillItems: DEFAULT_CLOSED_PILL_ITEMS })}
                >
                  Reset
                </button>
              </div>
              <FoldedIslandPreview settings={settings} />
            </div>

            <div className="settings-card">
              {(settings.closedPillItems?.length
                ? settings.closedPillItems
                : DEFAULT_CLOSED_PILL_ITEMS
              ).map((item, idx, arr) => {
                const meta = CLOSED_PILL_META[item.id];
                return (
                  <div
                    key={item.id}
                    draggable
                    className={`settings-row is-draggable ${dragClosedIdx === idx ? 'is-dragging' : ''}`}
                    onDragStart={(e) => {
                      setDragClosedIdx(idx);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', String(idx));
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragClosedIdx === null || dragClosedIdx === idx) {
                        setDragClosedIdx(null);
                        return;
                      }
                      const next = [...arr];
                      const [moved] = next.splice(dragClosedIdx, 1);
                      next.splice(idx, 0, moved);
                      setDragClosedIdx(null);
                      void patch({ closedPillItems: next });
                    }}
                    onDragEnd={() => setDragClosedIdx(null)}
                  >
                    <div className="settings-drag-row-left">
                      <span className="settings-drag-handle" title="Drag to reorder" aria-hidden="true">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                          <circle cx="9" cy="6" r="1.6" />
                          <circle cx="15" cy="6" r="1.6" />
                          <circle cx="9" cy="12" r="1.6" />
                          <circle cx="15" cy="12" r="1.6" />
                          <circle cx="9" cy="18" r="1.6" />
                          <circle cx="15" cy="18" r="1.6" />
                        </svg>
                      </span>
                      <div>
                        <div className="settings-label">{meta.label}</div>
                        <div className="settings-sub">{meta.sub}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className={`settings-switch ${item.enabled ? 'on' : ''}`}
                      onClick={() =>
                        void patch({
                          closedPillItems: arr.map((entry) =>
                            entry.id === item.id ? { ...entry, enabled: !entry.enabled } : entry
                          ),
                        })
                      }
                      aria-label={`Toggle ${meta.label}`}
                    >
                      <span />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {section === 'extended-menu' && (
          <div className="settings-section">
            <div className="settings-sticky-head">
              <div className="settings-head-row">
                <div>
                  <h1 className="settings-h1">Extended Menu</h1>
                  <p className="settings-head-sub">Drag to reorder open Island tabs and toggle visibility</p>
                </div>
                <button
                  type="button"
                  className="settings-reset-btn"
                  onClick={() =>
                    void patch({
                      extendedMenuOrder: DEFAULT_EXTENDED_MENU_ORDER,
                      hiddenTabs: [],
                      showClipboard: true,
                    })
                  }
                >
                  Reset
                </button>
              </div>
            </div>

            <div className="settings-card">
              {(settings.extendedMenuOrder?.length
                ? settings.extendedMenuOrder
                : DEFAULT_EXTENDED_MENU_ORDER
              ).map((tabId, idx, arr) => {
                const hiddenSet = new Set(settings.hiddenTabs ?? []);
                if (settings.showClipboard === false) hiddenSet.add('clipboard');
                const isVisible = !hiddenSet.has(tabId);
                const toggleTab = () => {
                  const nextHidden = new Set(hiddenSet);
                  if (isVisible) nextHidden.add(tabId);
                  else nextHidden.delete(tabId);
                  void patch({
                    hiddenTabs: Array.from(nextHidden),
                    showClipboard: !nextHidden.has('clipboard'),
                  });
                };
                return (
                  <div
                    key={tabId}
                    draggable
                    className={`settings-row is-draggable ${dragExtIdx === idx ? 'is-dragging' : ''}`}
                    onDragStart={(e) => {
                      setDragExtIdx(idx);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', String(idx));
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragExtIdx === null || dragExtIdx === idx) {
                        setDragExtIdx(null);
                        return;
                      }
                      const next = [...arr];
                      const [moved] = next.splice(dragExtIdx, 1);
                      next.splice(idx, 0, moved);
                      setDragExtIdx(null);
                      void patch({ extendedMenuOrder: next });
                    }}
                    onDragEnd={() => setDragExtIdx(null)}
                  >
                    <div className="settings-drag-row-left">
                      <span className="settings-drag-handle" title="Drag to reorder" aria-hidden="true">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                          <circle cx="9" cy="6" r="1.6" />
                          <circle cx="15" cy="6" r="1.6" />
                          <circle cx="9" cy="12" r="1.6" />
                          <circle cx="15" cy="12" r="1.6" />
                          <circle cx="9" cy="18" r="1.6" />
                          <circle cx="15" cy="18" r="1.6" />
                        </svg>
                      </span>
                      <div>
                        <div className="settings-label">{EXTENDED_TAB_LABELS[tabId] || tabId}</div>
                        <div className="settings-sub">Position {idx + 1}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className={`settings-switch ${isVisible ? 'on' : ''}`}
                      onClick={toggleTab}
                      aria-label={`Toggle ${EXTENDED_TAB_LABELS[tabId] || tabId}`}
                    >
                      <span />
                    </button>
                  </div>
                );
              })}

              {(['Pin', 'Settings'] as const).map((lockedLabel) => (
                <div key={lockedLabel} className="settings-row is-locked">
                  <div className="settings-drag-row-left">
                    <span className="settings-drag-handle is-disabled" aria-hidden="true">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <rect x="5" y="11" width="14" height="10" rx="2" />
                        <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                      </svg>
                    </span>
                    <div>
                      <div className="settings-label">{lockedLabel}</div>
                      <div className="settings-sub">Fixed right-side control</div>
                    </div>
                  </div>
                  <span className="settings-locked-badge">Locked</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {section === 'hotkeys' && (
          <div className="settings-section">
            <h1 className="settings-h1">Hotkeys</h1>
            <p className="settings-desc">Click any shortcut and press a key combination (e.g. Ctrl + Shift + V).</p>

            <div className="settings-card">
              {(
                [
                  { id: 'toggleIsland', label: 'Toggle Island', sub: 'Open or fold the extended menu' },
                  { id: 'openCommand', label: 'Open Command Panel', sub: 'Open quick access launcher (plus Alt+Shift tap)' },
                  { id: 'openClipboard', label: 'Open Clipboard', sub: 'Jump straight to Clipboard History' },
                  { id: 'quickNote', label: 'Write a Note', sub: 'Jump straight to Notepad' },
                  { id: 'screenshot', label: 'Take Snip / Screenshot', sub: 'Open rectangular snipping overlay' },
                  { id: 'screenRecord', label: 'Start Screen Recording', sub: 'Open Screen Recorder source picker' },
                  { id: 'colorPicker', label: 'Color Picker', sub: 'Pick any pixel HEX color on screen' },
                  { id: 'ocrSnip', label: 'Screen Text (OCR)', sub: 'Snip a region and copy its text' },
                  { id: 'qrScan', label: 'QR Scanner', sub: 'Scan a QR code on screen' },
                  { id: 'mediaToggle', label: 'Play / Pause Media', sub: 'Toggle active media playback' },
                ] as { id: keyof IslandHotkeys; label: string; sub: string }[]
              ).map((hk) => {
                const isRec = recordingKey === hk.id;
                return (
                  <div className="settings-row" key={hk.id}>
                    <div>
                      <div className="settings-label">{hk.label}</div>
                      <div className="settings-sub">{hk.sub}</div>
                    </div>
                    <div className="settings-hk-actions">
                      <button
                        type="button"
                        className={`settings-hk-btn ${isRec ? 'recording' : ''}`}
                        onClick={() => setRecordingKey(isRec ? null : hk.id)}
                        onKeyDown={(e) => {
                          if (!isRec) return;
                          e.preventDefault();
                          if (e.key === 'Escape') {
                            setRecordingKey(null);
                            return;
                          }
                          const accel = formatAccelerator(e);
                          if (accel) {
                            setRecordingKey(null);
                            void patch({ hotkeys: { ...settings.hotkeys, [hk.id]: accel } });
                          }
                        }}
                      >
                        {isRec
                          ? 'Press keys...'
                          : settings.hotkeys[hk.id]
                            ? prettyAccel(settings.hotkeys[hk.id]!)
                            : 'Not set'}
                      </button>
                      {settings.hotkeys[hk.id] && (
                        <button
                          type="button"
                          className="settings-hk-clear"
                          onClick={() =>
                            void patch({ hotkeys: { ...settings.hotkeys, [hk.id]: '' } })
                          }
                          title="Clear shortcut"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              <div className="settings-row">
                <span className="settings-sub">Restore built-in shortcut defaults</span>
                <button
                  type="button"
                  className="settings-pill-btn"
                  onClick={() => void patch({ hotkeys: { ...DEFAULT_HOTKEYS } })}
                >
                  Reset Defaults
                </button>
              </div>
            </div>
          </div>
        )}

        {section === 'clipboard' && (
          <div className="settings-section">
            <h1 className="settings-h1">Clipboard</h1>
            <p className="settings-desc">Quick clipboard shortcut and history behaviour.</p>

            <div className="settings-card">
              <div className="settings-row">
                <div>
                  <div className="settings-label">Clipboard shortcut</div>
                  <div className="settings-sub">Press this hotkey anywhere to open the Clipboard tab</div>
                </div>
                <button
                  type="button"
                  className={`settings-hk-btn ${recordingKey === 'openClipboard' ? 'recording' : ''}`}
                  onClick={() =>
                    setRecordingKey(recordingKey === 'openClipboard' ? null : 'openClipboard')
                  }
                  onKeyDown={(e) => {
                    if (recordingKey !== 'openClipboard') return;
                    e.preventDefault();
                    if (e.key === 'Escape') {
                      setRecordingKey(null);
                      return;
                    }
                    const accel = formatAccelerator(e);
                    if (accel) {
                      setRecordingKey(null);
                      void patch({ hotkeys: { ...settings.hotkeys, openClipboard: accel } });
                    }
                  }}
                >
                  {recordingKey === 'openClipboard'
                    ? 'Press keys...'
                    : settings.hotkeys.openClipboard
                      ? prettyAccel(settings.hotkeys.openClipboard)
                      : 'Not set'}
                </button>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-label">Import Windows (Win+V) history</div>
                  <div className="settings-sub">Load existing PC clipboard items when Adyber Island starts</div>
                </div>
                <button
                  type="button"
                  className={`settings-switch ${settings.importWinClipboard ? 'on' : ''}`}
                  onClick={() => void patch({ importWinClipboard: !settings.importWinClipboard })}
                >
                  <span />
                </button>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-label">Clear unpinned clipboard history</div>
                  <div className="settings-sub">Keeps all pinned items safe</div>
                </div>
                <button
                  type="button"
                  className="settings-pill-btn"
                  onClick={() => void window.islandAPI?.clearClipboardHistory?.()}
                >
                  Clear Unpinned
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
