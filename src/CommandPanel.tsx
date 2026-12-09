import { useEffect, useMemo, useRef, useState } from 'react';

export type CommandKind =
  | 'math'
  | 'convert'
  | 'color'
  | 'path'
  | 'folder'
  | 'app'
  | 'tool'
  | 'tab'
  | 'system'
  | 'web';

export interface CommandItem {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  kind: CommandKind;
  iconKey?: string;
  iconTarget?: string;
  swatch?: string;
  run: () => void | Promise<void>;
}

interface CommandPanelProps {
  focusNonce: number;
  onNavigateTab: (tab: 'home' | 'clipboard' | 'command' | 'calendar' | 'media' | 'notepad' | 'tools' | 'shelf') => void;
  onShowToast?: (title: string, subtitle?: string) => void;
  onOpenRecorder?: () => void;
  onStartTimer?: (seconds: number) => void;
  onToggleStopwatch?: () => void;
  onToggleIslandTheme?: () => void;
  onSetBrightness?: (pct: number) => void;
  onAdjustBrightness?: (delta: number) => void;
  onQuickNote?: (text: string) => void;
}

function evaluateMath(raw: string): string | null {
  let s = raw.trim();
  if (!s) return null;

  // Handle "15% of 200"
  const pctOf = s.match(/^(-?\d+(?:\.\d+)?)\s*%\s*of\s*(-?\d+(?:\.\d+)?)$/i);
  if (pctOf) {
    const val = (parseFloat(pctOf[1]) / 100) * parseFloat(pctOf[2]);
    return Number.isFinite(val) ? formatNum(val) : null;
  }

  // Must contain at least one digit and one operator/function to avoid matching plain words
  if (!/\d/.test(s) || !/[+\-*/%^()]/.test(s)) return null;
  if (/[^0-9a-zA-Z+\-*/%^().,\s]/.test(s)) return null;

  s = s
    .replace(/\bpi\b/gi, String(Math.PI))
    .replace(/\be\b/gi, String(Math.E))
    .replace(/(\d+(?:\.\d+)?)%/g, '($1/100)');

  let pos = 0;
  const skipWs = () => {
    while (pos < s.length && /\s/.test(s[pos])) pos++;
  };

  const parseExpr = (): number => {
    let val = parseTerm();
    while (true) {
      skipWs();
      if (s[pos] === '+') {
        pos++;
        val += parseTerm();
      } else if (s[pos] === '-') {
        pos++;
        val -= parseTerm();
      } else break;
    }
    return val;
  };

  const parseTerm = (): number => {
    let val = parsePower();
    while (true) {
      skipWs();
      if (s[pos] === '*') {
        pos++;
        val *= parsePower();
      } else if (s[pos] === '/') {
        pos++;
        val /= parsePower();
      } else if (s[pos] === '%') {
        pos++;
        val %= parsePower();
      } else break;
    }
    return val;
  };

  const parsePower = (): number => {
    const base = parseUnary();
    skipWs();
    if (s[pos] === '^') {
      pos++;
      return Math.pow(base, parsePower());
    }
    return base;
  };

  const parseUnary = (): number => {
    skipWs();
    if (s[pos] === '-') {
      pos++;
      return -parseUnary();
    }
    if (s[pos] === '+') {
      pos++;
      return parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    skipWs();
    if (s[pos] === '(') {
      pos++;
      const v = parseExpr();
      skipWs();
      if (s[pos] !== ')') throw new Error('Expected )');
      pos++;
      return v;
    }

    const fnMatch = s.slice(pos).match(/^(sqrt|abs|round|floor|ceil|sin|cos|tan|log)\s*\(/i);
    if (fnMatch) {
      const fn = fnMatch[1].toLowerCase();
      pos += fnMatch[0].length;
      const arg = parseExpr();
      skipWs();
      if (s[pos] !== ')') throw new Error('Expected )');
      pos++;
      switch (fn) {
        case 'sqrt': return Math.sqrt(arg);
        case 'abs': return Math.abs(arg);
        case 'round': return Math.round(arg);
        case 'floor': return Math.floor(arg);
        case 'ceil': return Math.ceil(arg);
        case 'sin': return Math.sin(arg);
        case 'cos': return Math.cos(arg);
        case 'tan': return Math.tan(arg);
        case 'log': return Math.log10(arg);
      }
    }

    const numMatch = s.slice(pos).match(/^\d+(?:\.\d+)?/);
    if (!numMatch) throw new Error('Expected number');
    pos += numMatch[0].length;
    return parseFloat(numMatch[0]);
  };

  try {
    const res = parseExpr();
    skipWs();
    if (pos !== s.length || !Number.isFinite(res)) return null;
    return formatNum(res);
  } catch {
    return null;
  }
}

function formatNum(n: number): string {
  if (Number.isInteger(n)) return String(n);
  return String(Number(n.toFixed(6)));
}

function evaluateUnit(raw: string): { result: string; detail: string } | null {
  const m = raw.trim().match(/^(-?\d+(?:\.\d+)?)\s*([a-zA-Z]+)\s+(?:to|in)\s+([a-zA-Z]+)$/i);
  if (!m) return null;
  const val = parseFloat(m[1]);
  const from = m[2].toLowerCase();
  const to = m[3].toLowerCase();
  const pair = `${from}->${to}`;
  const map: Record<string, (v: number) => number> = {
    'km->mi': (v) => v * 0.621371,
    'km->miles': (v) => v * 0.621371,
    'mi->km': (v) => v / 0.621371,
    'miles->km': (v) => v / 0.621371,
    'm->ft': (v) => v * 3.28084,
    'ft->m': (v) => v / 3.28084,
    'cm->in': (v) => v / 2.54,
    'in->cm': (v) => v * 2.54,
    'kg->lb': (v) => v * 2.20462,
    'kg->lbs': (v) => v * 2.20462,
    'lb->kg': (v) => v / 2.20462,
    'lbs->kg': (v) => v / 2.20462,
    'c->f': (v) => (v * 9) / 5 + 32,
    'f->c': (v) => ((v - 32) * 5) / 9,
    'mb->gb': (v) => v / 1024,
    'gb->mb': (v) => v * 1024,
    'gb->tb': (v) => v / 1024,
    'tb->gb': (v) => v * 1024,
    'hr->min': (v) => v * 60,
    'hrs->min': (v) => v * 60,
    'min->sec': (v) => v * 60,
  };
  const fn = map[pair];
  if (!fn) return null;
  const out = formatNum(fn(val));
  return { result: `${out} ${m[3]}`, detail: `${m[1]} ${m[2]} = ${out} ${m[3]}` };
}

function CommandItemGlyph({
  item,
  iconUrl,
}: {
  item: CommandItem;
  iconUrl?: string | null;
}) {
  if (item.swatch) {
    return <span className="command-swatch" style={{ background: item.swatch }} />;
  }
  if (item.iconTarget && iconUrl) {
    return <img src={iconUrl} alt="" className="command-app-img" draggable={false} />;
  }
  if (item.iconKey === 'snip') {
    return (
      <span className="command-glyph" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 7V5a1 1 0 0 1 1-1h2" />
          <path d="M17 4h2a1 1 0 0 1 1 1v2" />
          <path d="M4 17v2a1 1 0 0 0 1 1h2" />
          <path d="M11 4h2" />
          <path d="M4 11v2" />
          <path d="M12 12l7 3-3 1.5L14.5 20 12 12z" />
        </svg>
      </span>
    );
  }
  if (item.iconKey === 'fullscreen') {
    return (
      <span className="command-glyph" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="4" width="18" height="12" rx="2" />
          <path d="M8 20h8" />
          <path d="M12 16v4" />
        </svg>
      </span>
    );
  }
  if (item.iconKey === 'ocr') {
    return (
      <span className="command-glyph" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 7V5a1 1 0 0 1 1-1h2" />
          <path d="M17 4h2a1 1 0 0 1 1 1v2" />
          <path d="M4 17v2a1 1 0 0 0 1 1h2" />
          <path d="M17 20h2a1 1 0 0 0 1-1v-2" />
          <path d="M7 9h10" />
          <path d="M7 12h10" />
          <path d="M7 15h6" />
        </svg>
      </span>
    );
  }
  if (item.iconKey === 'qr') {
    return (
      <span className="command-glyph" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="3" width="7" height="7" rx="1" />
          <rect x="14" y="3" width="7" height="7" rx="1" />
          <rect x="3" y="14" width="7" height="7" rx="1" />
          <path d="M14 14h3v3h-3z" />
          <path d="M20 14v7h-3" />
          <path d="M14 20h3" />
        </svg>
      </span>
    );
  }
  if (item.iconKey === 'color') {
    return (
      <span className="command-glyph" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <path d="m2 22 1-1h3l9-9" />
          <path d="M3 21v-3l9-9" />
          <path d="m15 6 3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4Z" />
        </svg>
      </span>
    );
  }
  if (item.kind === 'folder' || item.kind === 'path') {
    return (
      <span className="command-glyph is-folder" aria-hidden="true">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
          <path d="M10 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z" />
        </svg>
      </span>
    );
  }
  if (item.kind === 'app') {
    return (
      <span className="command-glyph is-app" aria-hidden="true">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="3" width="8" height="8" rx="2" />
          <rect x="13" y="3" width="8" height="8" rx="2" />
          <rect x="3" y="13" width="8" height="8" rx="2" />
          <rect x="13" y="13" width="8" height="8" rx="2" />
        </svg>
      </span>
    );
  }
  if (item.kind === 'math') {
    return <span className="command-glyph is-math" aria-hidden="true">=</span>;
  }
  if (item.kind === 'convert') {
    return (
      <span className="command-glyph is-convert" aria-hidden="true">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M7 16V4m0 0L3 8m4-4 4 4" />
          <path d="M17 8v12m0 0 4-4m-4 4-4-4" />
        </svg>
      </span>
    );
  }
  if (item.kind === 'web') {
    return (
      <span className="command-glyph is-web" aria-hidden="true">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" />
          <path d="M3.6 9h16.8M3.6 15h16.8" />
          <path d="M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18Z" />
        </svg>
      </span>
    );
  }
  if (item.kind === 'system') {
    return (
      <span className="command-glyph is-system" aria-hidden="true">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      </span>
    );
  }
  return (
    <span className="command-glyph is-tool" aria-hidden="true">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
      </svg>
    </span>
  );
}

const SAVED_URLS_KEY = 'adyber-command-saved-urls-v1';

interface SavedUrlEntry {
  url: string;
  label: string;
  lastUsed: number;
}

function loadSavedUrls(): SavedUrlEntry[] {
  try {
    const raw = localStorage.getItem(SAVED_URLS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is SavedUrlEntry =>
        Boolean(x) &&
        typeof x === 'object' &&
        typeof (x as SavedUrlEntry).url === 'string' &&
        typeof (x as SavedUrlEntry).label === 'string'
    );
  } catch {
    return [];
  }
}

export default function CommandPanel({
  focusNonce,
  onNavigateTab,
  onShowToast,
  onOpenRecorder,
  onStartTimer,
  onToggleStopwatch,
  onToggleIslandTheme,
  onSetBrightness,
  onAdjustBrightness,
  onQuickNote,
}: CommandPanelProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const selectedRowRef = useRef<HTMLButtonElement | null>(null);
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [apps, setApps] = useState<{ name: string; target: string }[]>([]);
  const [folders, setFolders] = useState<{ name: string; path: string }[]>([]);
  const [recentFiles, setRecentFiles] = useState<{ name: string; path: string; lnkPath: string; isDir: boolean }[]>([]);
  const [savedUrls, setSavedUrls] = useState<SavedUrlEntry[]>(() => loadSavedUrls());
  const [appIcons, setAppIcons] = useState<Record<string, string | null>>({});

  const rememberUrl = (rawUrl: string) => {
    const normalized = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    const label = normalized.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
    setSavedUrls((prev) => {
      const next = [
        { url: normalized, label, lastUsed: Date.now() },
        ...prev.filter((u) => u.url.toLowerCase() !== normalized.toLowerCase()),
      ].slice(0, 50);
      try {
        localStorage.setItem(SAVED_URLS_KEY, JSON.stringify(next));
      } catch {
        // ignore storage error
      }
      return next;
    });
  };

  useEffect(() => {
    window.islandAPI?.getInstalledApps?.().then((list) => {
      if (Array.isArray(list)) setApps(list);
    });
    window.islandAPI?.getQuickFolders?.().then((list) => {
      if (Array.isArray(list)) setFolders(list);
    });
    window.islandAPI?.getRecentFiles?.().then((list) => {
      if (Array.isArray(list)) setRecentFiles(list);
    });
  }, []);

  useEffect(() => {
    const focusInput = () => {
      inputRef.current?.focus();
    };
    const raf = window.requestAnimationFrame(focusInput);
    const t1 = window.setTimeout(focusInput, 60);
    const t2 = window.setTimeout(focusInput, 180);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [focusNonce]);

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onShowToast?.(label, text);
    } catch {
      // ignore clipboard errors
    }
  };

  const results = useMemo<CommandItem[]>(() => {
    const q = query.trim();
    const ql = q.toLowerCase();
    const items: CommandItem[] = [];

    // 0. Terminal command (> ipconfig, etc.)
    if (q.startsWith('>') && q.slice(1).trim()) {
      const cmdText = q.slice(1).trim();
      items.push({
        id: `cmd-${cmdText}`,
        title: `Run "${cmdText}"`,
        subtitle: 'Open in Command Prompt',
        badge: 'Command',
        kind: 'system',
        run: async () => {
          await window.islandAPI?.openTarget?.(`cmd:${cmdText}`);
        },
      });
    }

    // 0b. Dynamic Volume / Brightness / Timer / Quick Note
    const volMatch = q.match(/^(?:vol|volume)\s+(\d{1,3})%?$/i);
    if (volMatch) {
      const pct = Math.max(0, Math.min(100, parseInt(volMatch[1], 10)));
      items.push({
        id: `set-vol-${pct}`,
        title: `Set Volume to ${pct}%`,
        subtitle: 'System volume',
        badge: 'Audio',
        kind: 'system',
        run: () => {
          window.islandAPI?.sendMediaCommand?.(`volume:set:${pct}`);
          onShowToast?.('Volume', `${pct}%`);
        },
      });
    }

    const brightMatch = q.match(/^(?:bright|brightness)\s+(\d{1,3})%?$/i);
    if (brightMatch) {
      const pct = Math.max(0, Math.min(100, parseInt(brightMatch[1], 10)));
      items.push({
        id: `set-bright-${pct}`,
        title: `Set Brightness to ${pct}%`,
        subtitle: 'Display brightness',
        badge: 'Display',
        kind: 'system',
        run: () => onSetBrightness?.(pct),
      });
    }

    const timerMatch = q.match(/^timer\s+(\d+(?:\.\d+)?)\s*(s|sec|secs|m|min|mins|h|hr|hrs)?$/i);
    if (timerMatch) {
      const num = parseFloat(timerMatch[1]);
      const unit = (timerMatch[2] || 'm').toLowerCase();
      const secs = Math.max(
        1,
        Math.round(unit.startsWith('h') ? num * 3600 : unit.startsWith('s') ? num : num * 60)
      );
      items.push({
        id: `start-timer-${secs}`,
        title: `Start ${timerMatch[1]}${timerMatch[2] || 'm'} Timer`,
        subtitle: 'Starts Island countdown timer',
        badge: 'Timer',
        kind: 'tool',
        run: () => onStartTimer?.(secs),
      });
    }

    const noteMatch = q.match(/^note\s+(.+)$/i);
    if (noteMatch) {
      const noteText = noteMatch[1].trim();
      items.push({
        id: 'quick-note-save',
        title: `Save Note: "${noteText}"`,
        subtitle: 'Save directly to Notepad',
        badge: 'Note',
        kind: 'tab',
        run: () => {
          onQuickNote?.(noteText);
          setQuery('');
        },
      });
    }

    // 1. Live Math
    const mathRes = evaluateMath(q);
    if (mathRes !== null) {
      items.push({
        id: 'math-result',
        title: `= ${mathRes}`,
        subtitle: `Press Enter to copy result (${q})`,
        badge: 'Math',
        kind: 'math',
        run: () => copyText(mathRes, 'Result Copied'),
      });
    }

    // 2. Unit conversion
    const unitRes = evaluateUnit(q);
    if (unitRes) {
      items.push({
        id: 'unit-result',
        title: `= ${unitRes.result}`,
        subtitle: unitRes.detail,
        badge: 'Convert',
        kind: 'convert',
        run: () => copyText(unitRes.result, 'Converted Value Copied'),
      });
    }

    // 3. Hex Color Preview
    const hexMatch = q.match(/^#?([0-9a-f]{6})$/i);
    if (hexMatch) {
      const hex = `#${hexMatch[1].toUpperCase()}`;
      items.push({
        id: 'hex-preview',
        title: hex,
        subtitle: 'Press Enter to copy color hex',
        badge: 'Color',
        kind: 'color',
        swatch: hex,
        run: () => copyText(hex, 'Color Copied'),
      });
    }

    // 4. Direct path typed (C:\..., D:\..., ~/...)
    if (/^([a-zA-Z]:[\\/]|~[\\/]|\\\\)/.test(q)) {
      items.push({
        id: `path-${q}`,
        title: `Open ${q}`,
        subtitle: 'Open folder or file in Explorer',
        badge: 'Path',
        kind: 'path',
        run: async () => {
          await window.islandAPI?.openTarget?.(q);
        },
      });
    }

    // 5. Built-in Island Tools & Tabs
    const toolEntries: (CommandItem & { keywords: string })[] = [
      {
        id: 'tool-record',
        title: 'Screen Recorder',
        subtitle: 'Record screen, window, or selected area',
        badge: '',
        kind: 'tool',
        keywords: 'screen recorder video capture cast window',
        run: () => onOpenRecorder?.(),
      },
      {
        id: 'tool-snip',
        title: 'Screenshot of an area',
        subtitle: 'Capture a selected area of the screen',
        badge: '',
        kind: 'tool',
        iconKey: 'snip',
        keywords: 'screenshot snip snipping capture area',
        run: () => window.islandAPI?.startScreenshot?.(),
      },
      {
        id: 'tool-fullscreen',
        title: 'Screenshot of the screen',
        subtitle: 'Capture the entire screen immediately',
        badge: '',
        kind: 'tool',
        iconKey: 'fullscreen',
        keywords: 'fullscreen full screen screenshot capture',
        run: () => window.islandAPI?.captureFullscreen?.(),
      },
      {
        id: 'tool-ocr',
        title: 'Text from the screen',
        subtitle: 'Select an area and copy all text on screen',
        badge: '',
        kind: 'tool',
        iconKey: 'ocr',
        keywords: 'screen text ocr copy text snip read',
        run: () => window.islandAPI?.startOcrSnip?.(),
      },
      {
        id: 'tool-qr',
        title: 'QR code from the screen',
        subtitle: 'Scan a QR code on screen and open its link',
        badge: '',
        kind: 'tool',
        iconKey: 'qr',
        keywords: 'qr code scan scanner link',
        run: () => window.islandAPI?.startQrScan?.(),
      },
      {
        id: 'tool-color',
        title: 'Color picker',
        subtitle: 'Pick any pixel color on screen as HEX',
        badge: '',
        kind: 'tool',
        iconKey: 'color',
        keywords: 'color picker eyedropper hex rgb',
        run: () => window.islandAPI?.startColorPicker?.(),
      },
      {
        id: 'tab-clipboard',
        title: 'Open Clipboard',
        subtitle: 'View recent copied text, images & files',
        badge: 'Tab',
        kind: 'tab',
        keywords: 'clipboard history paste',
        run: () => onNavigateTab('clipboard'),
      },
      {
        id: 'tab-notepad',
        title: 'Open Notepad',
        subtitle: 'Quick notes, checklists & saved notes',
        badge: 'Tab',
        kind: 'tab',
        keywords: 'notepad notes write todo',
        run: () => onNavigateTab('notepad'),
      },
      {
        id: 'tab-calendar',
        title: 'Open Calendar & Timer',
        subtitle: 'Calendar, countdown timer & stopwatch',
        badge: 'Tab',
        kind: 'tab',
        keywords: 'calendar timer stopwatch clock',
        run: () => onNavigateTab('calendar'),
      },
      {
        id: 'tab-media',
        title: 'Open Media & Lyrics',
        subtitle: 'Now playing controls and live lyrics',
        badge: 'Tab',
        kind: 'tab',
        keywords: 'media music lyrics spotify player',
        run: () => onNavigateTab('media'),
      },
      {
        id: 'tab-shelf',
        title: 'Open File Shelf',
        subtitle: 'Drag-and-drop tray to hold files across apps',
        badge: 'Tab',
        kind: 'tab',
        keywords: 'file shelf tray drop drag files',
        run: () => onNavigateTab('shelf'),
      },
      {
        id: 'tab-settings',
        title: 'Island Settings',
        subtitle: 'Configure themes, hotkeys & behavior',
        badge: 'App',
        kind: 'system',
        keywords: 'settings preferences themes hotkeys',
        run: () => window.islandAPI?.openSettings?.(),
      },
    ];

    // 6. Quick Folders
    const folderEntries: (CommandItem & { keywords: string })[] = folders.map((f) => ({
      id: `folder-${f.path}`,
      title: f.name,
      subtitle: f.path,
      badge: 'Folder',
      kind: 'folder',
      keywords: `${f.name} ${f.path} folder directory open`,
      run: async () => {
        await window.islandAPI?.openTarget?.(f.path);
      },
    }));

    // 7. System & Island Actions
    const systemEntries: (CommandItem & { keywords: string })[] = [
      {
        id: 'sys-shutdown',
        title: 'Shutdown PC',
        subtitle: 'Turn off your computer immediately',
        badge: 'Power',
        kind: 'system',
        keywords: 'shutdown power off turn off pc',
        run: async () => {
          await window.islandAPI?.openTarget?.('system:shutdown');
        },
      },
      {
        id: 'sys-restart',
        title: 'Restart PC',
        subtitle: 'Reboot Windows immediately',
        badge: 'Power',
        kind: 'system',
        keywords: 'restart reboot pc',
        run: async () => {
          await window.islandAPI?.openTarget?.('system:restart');
        },
      },
      {
        id: 'sys-sleep',
        title: 'Sleep PC',
        subtitle: 'Put Windows to sleep',
        badge: 'Power',
        kind: 'system',
        keywords: 'sleep suspend pc',
        run: async () => {
          await window.islandAPI?.openTarget?.('system:sleep');
        },
      },
      {
        id: 'sys-signout',
        title: 'Sign Out',
        subtitle: 'Log off your Windows session',
        badge: 'Power',
        kind: 'system',
        keywords: 'sign out signout log off logoff user',
        run: async () => {
          await window.islandAPI?.openTarget?.('system:signout');
        },
      },
      {
        id: 'sys-lock',
        title: 'Lock PC',
        subtitle: 'Lock your Windows session',
        badge: 'Power',
        kind: 'system',
        keywords: 'lock screen pc',
        run: async () => {
          await window.islandAPI?.openTarget?.('system:lock');
        },
      },
      {
        id: 'sys-vol-up',
        title: 'Volume Up',
        subtitle: 'Increase system volume',
        badge: 'Audio',
        kind: 'system',
        keywords: 'volume up louder audio sound',
        run: () => {
          window.islandAPI?.sendMediaCommand?.('volume:up');
          onShowToast?.('Volume Up');
        },
      },
      {
        id: 'sys-vol-down',
        title: 'Volume Down',
        subtitle: 'Decrease system volume',
        badge: 'Audio',
        kind: 'system',
        keywords: 'volume down quieter audio sound',
        run: () => {
          window.islandAPI?.sendMediaCommand?.('volume:down');
          onShowToast?.('Volume Down');
        },
      },
      {
        id: 'sys-mute',
        title: 'Toggle Mute',
        subtitle: 'Mute or unmute system audio',
        badge: 'Audio',
        kind: 'system',
        keywords: 'mute unmute volume audio sound',
        run: () => window.islandAPI?.sendMediaCommand?.('volume:mute'),
      },
      {
        id: 'sys-bright-up',
        title: 'Brightness Up',
        subtitle: 'Increase screen brightness',
        badge: 'Display',
        kind: 'system',
        keywords: 'brightness up screen display',
        run: () => onAdjustBrightness?.(10),
      },
      {
        id: 'sys-bright-down',
        title: 'Brightness Down',
        subtitle: 'Decrease screen brightness',
        badge: 'Display',
        kind: 'system',
        keywords: 'brightness down dim screen display',
        run: () => onAdjustBrightness?.(-10),
      },
      {
        id: 'sys-win-theme',
        title: 'Toggle Windows Dark / Light Mode',
        subtitle: 'Switch Windows system & app theme',
        badge: 'Windows',
        kind: 'system',
        keywords: 'toggle windows dark light mode theme personalize',
        run: async () => {
          await window.islandAPI?.openTarget?.('system:toggle-windows-theme');
          onShowToast?.('Windows Theme Toggled');
        },
      },
      {
        id: 'sys-island-theme',
        title: 'Toggle Island Dark / Light Mode',
        subtitle: 'Switch Adyber Island theme',
        badge: 'Island',
        kind: 'system',
        keywords: 'toggle island dark light mode theme',
        run: () => onToggleIslandTheme?.(),
      },
      {
        id: 'sys-empty-bin',
        title: 'Empty Recycle Bin',
        subtitle: 'Permanently delete items in Recycle Bin',
        badge: 'System',
        kind: 'system',
        keywords: 'empty recycle bin trash clean clear',
        run: async () => {
          await window.islandAPI?.openTarget?.('system:empty-recycle-bin');
          onShowToast?.('Recycle Bin Emptied');
        },
      },
      {
        id: 'sys-recycle',
        title: 'Recycle Bin',
        subtitle: 'Open Windows Recycle Bin',
        badge: 'System',
        kind: 'system',
        keywords: 'recycle bin trash open',
        run: async () => {
          await window.islandAPI?.openTarget?.('system:recycle-bin');
        },
      },
      {
        id: 'sys-timer',
        title: 'Start Timer (5 min)',
        subtitle: 'Or type "timer 10m" / "timer 30s"',
        badge: 'Timer',
        kind: 'tool',
        keywords: 'timer countdown alarm',
        run: () => onStartTimer?.(300),
      },
      {
        id: 'sys-stopwatch',
        title: 'Stopwatch (Start / Pause)',
        subtitle: 'Toggle Island stopwatch',
        badge: 'Timer',
        kind: 'tool',
        keywords: 'stopwatch lap timer',
        run: () => onToggleStopwatch?.(),
      },
      {
        id: 'sys-quick-note',
        title: 'Quick Note (Open Notepad)',
        subtitle: 'Or type "note buy milk" to save directly',
        badge: 'Note',
        kind: 'tab',
        keywords: 'quick note notepad write',
        run: () => onNavigateTab('notepad'),
      },
      {
        id: 'sys-clear-clipboard',
        title: 'Clear Clipboard History',
        subtitle: 'Delete all unpinned clipboard items',
        badge: 'Clipboard',
        kind: 'system',
        keywords: 'clear clipboard history delete',
        run: async () => {
          await window.islandAPI?.clearClipboardHistory?.();
          onShowToast?.('Clipboard Cleared');
        },
      },
      {
        id: 'sys-playpause',
        title: 'Play / Pause Media',
        subtitle: 'Toggle current media playback',
        badge: 'Media',
        kind: 'system',
        keywords: 'play pause music media toggle',
        run: () => window.islandAPI?.sendMediaCommand?.('toggle'),
      },
      {
        id: 'sys-wifi',
        title: 'Wi-Fi Settings',
        subtitle: 'Open Windows Wi-Fi settings',
        badge: 'System',
        kind: 'system',
        keywords: 'wifi network internet settings',
        run: async () => {
          await window.islandAPI?.openTarget?.('ms-settings:network-wifi');
        },
      },
      {
        id: 'sys-bt',
        title: 'Bluetooth Settings',
        subtitle: 'Open Windows Bluetooth settings',
        badge: 'System',
        kind: 'system',
        keywords: 'bluetooth devices settings',
        run: async () => {
          await window.islandAPI?.openTarget?.('ms-settings:bluetooth');
        },
      },
      {
        id: 'sys-quit',
        title: 'Quit Adyber Island',
        subtitle: 'Close the Island app',
        badge: 'Island',
        kind: 'system',
        keywords: 'quit exit close adyber island',
        run: () => window.islandAPI?.quit?.(),
      },
    ];

    // 8. Installed Apps (with smart aliases like cmd, terminal, wt, calc)
    const appEntries: (CommandItem & { keywords: string })[] = apps.map((a) => {
      const lowerName = a.name.toLowerCase();
      const extra: string[] = [lowerName, a.target.toLowerCase()];
      if (lowerName === 'command prompt' || /cmd\.exe/i.test(a.target)) {
        extra.push('cmd', 'terminal', 'console', 'prompt');
      } else if (lowerName === 'terminal' || /windowsterminal/i.test(a.target)) {
        extra.push('wt', 'terminal', 'cmd', 'shell', 'bash');
      } else if (lowerName === 'powershell') {
        extra.push('terminal', 'ps', 'shell');
      } else if (lowerName === 'calculator') {
        extra.push('calc');
      }
      return {
        id: `app-${a.name}-${a.target}`,
        title: a.name,
        subtitle: 'Launch application',
        badge: 'App',
        kind: 'app',
        iconTarget: a.target,
        keywords: extra.join(' '),
        run: async () => {
          await window.islandAPI?.openTarget?.(a.target);
        },
      };
    });

    const scoreMatch = (text: string, title: string): number => {
      const tl = title.toLowerCase();
      if (tl === ql) return 100;
      if (tl.startsWith(ql)) return 80;
      if (tl.includes(ql)) return 60;
      if (text.toLowerCase().includes(ql)) return 40;
      return 0;
    };

    if (!ql) {
      const recentEntries: CommandItem[] = recentFiles.slice(0, 3).map((rf) => ({
        id: `recent-${rf.path}`,
        title: rf.name,
        subtitle: rf.path,
        badge: 'Recent file',
        kind: rf.isDir ? 'folder' : 'app',
        iconTarget: rf.path,
        run: async () => {
          await window.islandAPI?.openTarget?.(rf.path);
        },
      }));
      const defaultFolders = recentEntries.length
        ? []
        : folderEntries.slice(0, 2).map((f) => ({ ...f, badge: 'Recent file' }));
      items.push(...recentEntries, ...defaultFolders, ...toolEntries.slice(0, 4));
      return items;
    }

    const savedUrlEntries: (CommandItem & { keywords: string })[] = savedUrls.map((u) => ({
      id: `saved-url-${u.url}`,
      title: u.label,
      subtitle: u.url,
      badge: 'Saved URL',
      kind: 'web',
      keywords: `${u.label} ${u.url}`.toLowerCase(),
      run: async () => {
        rememberUrl(u.url);
        await window.islandAPI?.openTarget?.(u.url);
      },
    }));

    const matched: { item: CommandItem; score: number }[] = [];
    for (const entry of [...savedUrlEntries, ...toolEntries, ...folderEntries, ...systemEntries, ...appEntries]) {
      const sc = scoreMatch(entry.keywords, entry.title);
      if (sc > 0) matched.push({ item: entry, score: sc });
    }
    matched.sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title));
    items.push(...matched.slice(0, 14).map((m) => m.item));

    // URL or Google search fallback
    if (
      /^(https?:\/\/|www\.)\S+/i.test(q) ||
      /^localhost(:\d+)?(\/\S*)?$/i.test(q) ||
      /^[a-z0-9-]+(\.[a-z0-9-]+)*\.(com|org|net|io|dev|in|ai|co|app|me|xyz|edu|gov|uk)(\/\S*)?$/i.test(q)
    ) {
      const url = /^https?:\/\//i.test(q)
        ? q
        : /^localhost/i.test(q)
        ? `http://${q}`
        : `https://${q}`;
      if (!savedUrls.some((u) => u.url.toLowerCase() === url.toLowerCase())) {
        items.push({
          id: 'open-url',
          title: `Open ${url}`,
          subtitle: 'Open in default browser',
          badge: 'Web',
          kind: 'web',
          run: async () => {
            rememberUrl(url);
            await window.islandAPI?.openTarget?.(url);
          },
        });
      }
    } else if (mathRes === null && !unitRes) {
      items.push({
        id: 'web-search',
        title: `Search Google for "${q}"`,
        subtitle: 'Open web search in browser',
        badge: 'Web',
        kind: 'web',
        run: async () => {
          await window.islandAPI?.openTarget?.(`https://www.google.com/search?q=${encodeURIComponent(q)}`);
        },
      });
    }

    return items;
  }, [
    query,
    apps,
    folders,
    recentFiles,
    savedUrls,
    onNavigateTab,
    onShowToast,
    onOpenRecorder,
    onStartTimer,
    onToggleStopwatch,
    onToggleIslandTheme,
    onSetBrightness,
    onAdjustBrightness,
    onQuickNote,
  ]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  useEffect(() => {
    selectedRowRef.current?.scrollIntoView({ block: 'nearest' });
  }, [selectedIdx]);

  useEffect(() => {
    const missing = results
      .map((r) => r.iconTarget)
      .filter((t): t is string => Boolean(t))
      .filter((t) => !(t in appIcons));
    if (missing.length === 0) return;

    let cancelled = false;
    Promise.all(
      missing.map(async (target) => {
        const dataUrl = await window.islandAPI?.getAppIcon?.(target);
        return [target, dataUrl ?? null] as const;
      })
    ).then((pairs) => {
      if (cancelled) return;
      setAppIcons((prev) => {
        const next = { ...prev };
        for (const [k, v] of pairs) next[k] = v;
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [results, appIcons]);

  const executeItem = (item?: CommandItem) => {
    if (!item) return;
    void item.run();
  };

  return (
    <div className="command-panel">
      <div className="command-input-box">
        <svg className="command-search-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="11" cy="11" r="8" />
          <path d="m21 21-4.3-4.3" />
        </svg>
        <input
          ref={inputRef}
          autoFocus
          type="text"
          className="command-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="App, 12*34, 5 km to miles, > ipconfig..."
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setSelectedIdx((i) => (results.length ? (i + 1) % results.length : 0));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setSelectedIdx((i) => (results.length ? (i - 1 + results.length) % results.length : 0));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              executeItem(results[selectedIdx] ?? results[0]);
            } else if (e.key === 'Escape' && query) {
              e.preventDefault();
              setQuery('');
            }
          }}
        />
        <span className="command-kbd">Alt+Shift</span>
      </div>

      <div className="command-results-box">
        {results.map((item, idx) => {
          const isSelected = idx === selectedIdx;
          return (
            <button
              key={item.id}
              ref={isSelected ? selectedRowRef : undefined}
              type="button"
              className={`command-row ${isSelected ? 'selected' : ''}`}
              onMouseEnter={() => setSelectedIdx(idx)}
              onClick={() => executeItem(item)}
            >
              <div className="command-row-main">
                <div className="command-item-icon">
                  <CommandItemGlyph
                    item={item}
                    iconUrl={item.iconTarget ? appIcons[item.iconTarget] : undefined}
                  />
                </div>
                <span className="command-row-title">{item.title}</span>
              </div>
              {isSelected ? (
                <span className="command-return-hint" aria-hidden="true">↵</span>
              ) : item.badge ? (
                <span className="command-badge">{item.badge}</span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
