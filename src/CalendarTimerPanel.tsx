import { useEffect, useMemo, useState } from 'react';

export interface CalendarMark {
  note: string;
  color: string;
}

const STORAGE_KEY = 'adyber-calendar-marks';
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MARK_COLORS = ['#60a5fa', '#fbbf24', '#f87171', '#4ade80'];

function toDateKey(y: number, m: number, d: number): string {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function formatTimerClock(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatStopwatchClock(ms: number, showTenths = false): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const tenths = Math.floor((ms % 1000) / 100);
  const base =
    hrs > 0
      ? `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
      : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return showTenths ? `${base}.${tenths}` : base;
}

interface CalendarTimerPanelProps {
  timerRemainingSec: number;
  timerRunning: boolean;
  timerDone: boolean;
  onSelectTimerPreset: (sec: number) => void;
  onToggleTimer: () => void;
  onResetTimer: () => void;
  swElapsedMs: number;
  swRunning: boolean;
  onToggleStopwatch: () => void;
  onResetStopwatch: () => void;
}

export default function CalendarTimerPanel({
  timerRemainingSec,
  timerRunning,
  timerDone,
  onSelectTimerPreset,
  onToggleTimer,
  onResetTimer,
  swElapsedMs,
  swRunning,
  onToggleStopwatch,
  onResetStopwatch,
}: CalendarTimerPanelProps) {
  const today = new Date();
  const todayKey = toDateKey(today.getFullYear(), today.getMonth(), today.getDate());

  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedKey, setSelectedKey] = useState(todayKey);

  const [marks, setMarks] = useState<Record<string, CalendarMark>>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Record<string, CalendarMark>) : {};
    } catch {
      return {};
    }
  });

  const [noteDraft, setNoteDraft] = useState(() => marks[todayKey]?.note || '');
  const [noteColor, setNoteColor] = useState(() => marks[todayKey]?.color || MARK_COLORS[0]);

  const [rightMode, setRightMode] = useState<'timer' | 'stopwatch'>(
    swRunning ? 'stopwatch' : 'timer'
  );
  const [customHours, setCustomHours] = useState('0');
  const [customMins, setCustomMins] = useState('30');

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(marks));
    } catch {
      // Ignore storage quota errors
    }
  }, [marks]);

  const selectDate = (key: string) => {
    setSelectedKey(key);
    const existing = marks[key];
    setNoteDraft(existing?.note || '');
    setNoteColor(existing?.color || MARK_COLORS[0]);
  };

  const saveMark = () => {
    const trimmed = noteDraft.trim();
    if (!trimmed) {
      setMarks((prev) => {
        const copy = { ...prev };
        delete copy[selectedKey];
        return copy;
      });
      return;
    }
    setMarks((prev) => ({
      ...prev,
      [selectedKey]: { note: trimmed, color: noteColor },
    }));
  };

  const clearMark = () => {
    setNoteDraft('');
    setMarks((prev) => {
      const copy = { ...prev };
      delete copy[selectedKey];
      return copy;
    });
  };

  const cells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const prevDays = new Date(viewYear, viewMonth, 0).getDate();
    const out: { day: number; key: string; inMonth: boolean }[] = [];

    for (let i = firstDay - 1; i >= 0; i--) {
      const d = prevDays - i;
      const m = viewMonth === 0 ? 11 : viewMonth - 1;
      const y = viewMonth === 0 ? viewYear - 1 : viewYear;
      out.push({ day: d, key: toDateKey(y, m, d), inMonth: false });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      out.push({ day: d, key: toDateKey(viewYear, viewMonth, d), inMonth: true });
    }
    while (out.length < 42) {
      const d = out.length - (firstDay + daysInMonth) + 1;
      const m = viewMonth === 11 ? 0 : viewMonth + 1;
      const y = viewMonth === 11 ? viewYear + 1 : viewYear;
      out.push({ day: d, key: toDateKey(y, m, d), inMonth: false });
    }
    return out;
  }, [viewYear, viewMonth]);

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => Math.max(1900, y - 1));
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => Math.min(2200, y + 1));
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const jumpToday = () => {
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
    selectDate(todayKey);
  };

  const applyCustomTimer = () => {
    const h = Math.max(0, Math.min(23, parseInt(customHours || '0', 10) || 0));
    const m = Math.max(0, Math.min(59, parseInt(customMins || '0', 10) || 0));
    const total = h * 3600 + m * 60;
    if (total > 0) {
      onSelectTimerPreset(total);
    }
  };

  const selectedMark = marks[selectedKey];

  return (
    <div className="cal-timer-grid">
      <div className="cal-panel">
        <div className="cal-header">
          <button type="button" className="cal-nav-btn" onClick={prevMonth} title="Previous month">
            ‹
          </button>
          <div className="cal-ym-controls">
            <select
              className="cal-month-select"
              value={viewMonth}
              onChange={(e) => setViewMonth(Number(e.target.value))}
              aria-label="Month"
            >
              {MONTHS.map((m, idx) => (
                <option key={m} value={idx}>
                  {m.slice(0, 3)}
                </option>
              ))}
            </select>
            <input
              type="number"
              className="cal-year-input"
              min={1900}
              max={2200}
              value={viewYear}
              onChange={(e) => {
                const v = parseInt(e.target.value, 10);
                if (!Number.isNaN(v)) setViewYear(Math.max(1900, Math.min(2200, v)));
              }}
              aria-label="Year"
            />
          </div>
          <button type="button" className="cal-nav-btn" onClick={nextMonth} title="Next month">
            ›
          </button>
          <button type="button" className="cal-today-btn" onClick={jumpToday}>
            Today
          </button>
        </div>

        <div className="cal-weekdays">
          {WEEKDAYS.map((w) => (
            <span key={w}>{w}</span>
          ))}
        </div>

        <div className="cal-days-grid">
          {cells.map((c) => {
            const isToday = c.key === todayKey;
            const isSelected = c.key === selectedKey;
            const mark = marks[c.key];
            return (
              <button
                key={c.key}
                type="button"
                className={`cal-day ${c.inMonth ? '' : 'muted'} ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}`}
                onClick={() => selectDate(c.key)}
                title={mark ? `${c.key}: ${mark.note}` : c.key}
              >
                <span>{c.day}</span>
                {mark && (
                  <span className="cal-day-dot" style={{ background: mark.color }} />
                )}
              </button>
            );
          })}
        </div>

        <div className="cal-mark-bar">
          <div className="cal-mark-colors">
            {MARK_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className={`cal-color-dot ${noteColor === c ? 'active' : ''}`}
                style={{ background: c }}
                onClick={() => setNoteColor(c)}
                aria-label={`Mark color ${c}`}
              />
            ))}
          </div>
          <input
            type="text"
            className="cal-mark-input"
            placeholder={`Mark ${selectedKey}...`}
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') saveMark();
            }}
          />
          <button type="button" className="cal-mark-btn" onClick={saveMark}>
            {selectedMark ? 'Update' : 'Mark'}
          </button>
          {selectedMark && (
            <button type="button" className="cal-mark-clear" onClick={clearMark} title="Remove mark">
              ×
            </button>
          )}
        </div>
      </div>

      <div className="timer-panel">
        <div className="timer-mode-switch">
          <button
            type="button"
            className={`timer-mode-btn ${rightMode === 'timer' ? 'active' : ''}`}
            onClick={() => setRightMode('timer')}
            title="Timer"
            aria-label="Timer"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 22h14" />
              <path d="M5 2h14" />
              <path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22" />
              <path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2" />
            </svg>
          </button>
          <button
            type="button"
            className={`timer-mode-btn ${rightMode === 'stopwatch' ? 'active' : ''}`}
            onClick={() => setRightMode('stopwatch')}
            title="Stopwatch"
            aria-label="Stopwatch"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="10" y1="2" x2="14" y2="2" />
              <line x1="12" y1="14" x2="15" y2="11" />
              <circle cx="12" cy="14" r="8" />
            </svg>
          </button>
        </div>

        {rightMode === 'timer' ? (
          <div className="timer-body">
            <div className={`timer-readout ${timerDone ? 'done' : ''}`}>
              {timerDone ? '00:00' : formatTimerClock(timerRemainingSec)}
            </div>

            <div className="timer-picker-box">
              <div className="timer-picker-field">
                <input
                  type="number"
                  min={0}
                  max={23}
                  className="timer-num-input"
                  value={customHours}
                  onChange={(e) => setCustomHours(e.target.value)}
                  aria-label="Hours"
                />
                <span className="timer-unit">hr</span>
              </div>
              <span className="timer-colon">:</span>
              <div className="timer-picker-field">
                <input
                  type="number"
                  min={0}
                  max={59}
                  className="timer-num-input"
                  value={customMins}
                  onChange={(e) => setCustomMins(e.target.value)}
                  aria-label="Minutes"
                />
                <span className="timer-unit">min</span>
              </div>
              <button type="button" className="timer-set-btn" onClick={applyCustomTimer}>
                Set
              </button>
            </div>

            <div className="timer-actions">
              <button type="button" className="timer-action-btn primary" onClick={onToggleTimer}>
                {timerRunning ? 'Pause' : 'Start'}
              </button>
              <button type="button" className="timer-action-btn" onClick={onResetTimer}>
                Reset
              </button>
            </div>
          </div>
        ) : (
          <div className="timer-body">
            <div className="timer-readout">{formatStopwatchClock(swElapsedMs, true)}</div>
            <span className="timer-sub-hint">
              {swRunning ? 'Running in island bar' : 'Paused'}
            </span>
            <div className="timer-actions">
              <button type="button" className="timer-action-btn primary" onClick={onToggleStopwatch}>
                {swRunning ? 'Pause' : 'Start'}
              </button>
              <button type="button" className="timer-action-btn" onClick={onResetStopwatch}>
                Reset
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
