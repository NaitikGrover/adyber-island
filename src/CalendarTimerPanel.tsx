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

export function formatStopwatchClock(ms: number, showCentis = false): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (showCentis) {
    const cs = Math.floor((ms % 1000) / 10);
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}:${String(cs).padStart(2, '0')}`;
  }
  return hrs > 0
    ? `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
    : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

interface CalendarTimerPanelProps {
  timerTotalSec: number;
  timerRemainingSec: number;
  timerRunning: boolean;
  timerDone: boolean;
  onStartTimerWithSec: (sec: number) => void;
  onToggleTimer: () => void;
  onResetTimer: () => void;
  swElapsedMs: number;
  swRunning: boolean;
  onToggleStopwatch: () => void;
  onResetStopwatch: () => void;
}

function WheelColumn({
  label,
  value,
  max,
  onChange,
}: {
  label: string;
  value: number;
  max: number;
  onChange: (next: number) => void;
}) {
  const wrap = (n: number) => ((n % (max + 1)) + (max + 1)) % (max + 1);
  const prev = wrap(value - 1);
  const next = wrap(value + 1);
  const pad = (n: number) => String(n).padStart(2, '0');

  return (
    <div
      className="wheel-col"
      onWheel={(e) => {
        e.preventDefault();
        if (e.deltaY > 0) onChange(next);
        else if (e.deltaY < 0) onChange(prev);
      }}
      title={`Scroll to adjust ${label.toLowerCase()}`}
    >
      <span className="wheel-label">{label}</span>
      <button type="button" className="wheel-adj" onClick={() => onChange(prev)}>
        {pad(prev)}
      </button>
      <div className="wheel-cur">{pad(value)}</div>
      <button type="button" className="wheel-adj" onClick={() => onChange(next)}>
        {pad(next)}
      </button>
    </div>
  );
}

export default function CalendarTimerPanel({
  timerTotalSec,
  timerRemainingSec,
  timerRunning,
  timerDone,
  onStartTimerWithSec,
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
  const [isEditingMark, setIsEditingMark] = useState(false);
  const [ymPickerOpen, setYmPickerOpen] = useState(false);

  const [rightMode, setRightMode] = useState<'timer' | 'stopwatch'>(
    swRunning ? 'stopwatch' : 'timer'
  );
  const [pickHrs, setPickHrs] = useState(0);
  const [pickMins, setPickMins] = useState(30);
  const [pickSecs, setPickSecs] = useState(0);
  const [laps, setLaps] = useState<number[]>([]);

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
    setIsEditingMark(false);
  };

  const saveMark = () => {
    const trimmed = noteDraft.trim();
    if (!trimmed) {
      setMarks((prev) => {
        const copy = { ...prev };
        delete copy[selectedKey];
        return copy;
      });
      setIsEditingMark(false);
      return;
    }
    setMarks((prev) => ({
      ...prev,
      [selectedKey]: { note: trimmed, color: noteColor },
    }));
    setIsEditingMark(false);
  };

  const clearMark = () => {
    setNoteDraft('');
    setIsEditingMark(false);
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

  const selectedMark = marks[selectedKey];
  const timerActiveView = timerRunning || timerDone || (timerRemainingSec > 0 && timerRemainingSec < timerTotalSec);
  const pickedTotalSec = pickHrs * 3600 + pickMins * 60 + pickSecs;
  const ringRadius = 58;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringProgress =
    timerTotalSec > 0 ? Math.max(0, Math.min(1, timerRemainingSec / timerTotalSec)) : 0;
  const ringOffset = ringCirc * (1 - ringProgress);

  return (
    <div className="cal-timer-grid">
      <div className="cal-panel">
        <div className="cal-header">
          <button
            type="button"
            className={`cal-ym-trigger ${ymPickerOpen ? 'open' : ''}`}
            onClick={() => setYmPickerOpen((o) => !o)}
            title="Choose month & year"
          >
            <span>{MONTHS[viewMonth]} {viewYear}</span>
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>

          <div className="cal-header-right">
            <button type="button" className="cal-today-btn" onClick={jumpToday}>
              Today
            </button>
            <div className="cal-nav-group">
              <button type="button" className="cal-nav-btn" onClick={prevMonth} title="Previous month" aria-label="Previous month">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="15 18 9 12 15 6" />
                </svg>
              </button>
              <button type="button" className="cal-nav-btn" onClick={nextMonth} title="Next month" aria-label="Next month">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="9 18 15 12 9 6" />
                </svg>
              </button>
            </div>
          </div>
        </div>

        {ymPickerOpen ? (
          <div className="cal-ym-popover">
            <div className="cal-ym-year-bar">
              <button
                type="button"
                className="cal-nav-btn"
                onClick={() => setViewYear((y) => Math.max(1900, y - 1))}
                aria-label="Previous year"
              >
                ‹
              </button>
              <input
                type="number"
                className="cal-ym-year-edit"
                min={1900}
                max={2200}
                value={viewYear}
                onChange={(e) => {
                  const v = parseInt(e.target.value, 10);
                  if (!Number.isNaN(v)) setViewYear(Math.max(1900, Math.min(2200, v)));
                }}
              />
              <button
                type="button"
                className="cal-nav-btn"
                onClick={() => setViewYear((y) => Math.min(2200, y + 1))}
                aria-label="Next year"
              >
                ›
              </button>
            </div>
            <div className="cal-ym-months-grid">
              {MONTHS.map((m, idx) => (
                <button
                  key={m}
                  type="button"
                  className={`cal-ym-month-btn ${viewMonth === idx ? 'active' : ''}`}
                  onClick={() => {
                    setViewMonth(idx);
                    setYmPickerOpen(false);
                  }}
                >
                  {m.slice(0, 3)}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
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
                    className={`cal-day ${c.inMonth ? '' : 'muted'} ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''} ${mark ? 'marked' : ''}`}
                    style={
                      mark
                        ? isSelected
                          ? { boxShadow: `0 0 0 1.5px ${mark.color}` }
                          : { borderColor: mark.color }
                        : undefined
                    }
                    onClick={() => selectDate(c.key)}
                    title={mark ? `${c.key}: ${mark.note}` : c.key}
                  >
                    <span>{c.day}</span>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {selectedMark && !isEditingMark ? (
          <div className="cal-mark-bar cal-mark-view">
            <span className="cal-mark-badge-dot" style={{ background: selectedMark.color }} />
            <span className="cal-mark-view-name" title={selectedMark.note}>
              {selectedMark.note}
            </span>
            <div className="cal-mark-view-actions">
              <button
                type="button"
                className="cal-mark-icon-btn"
                onClick={() => {
                  setNoteDraft(selectedMark.note);
                  setNoteColor(selectedMark.color);
                  setIsEditingMark(true);
                }}
                title="Edit mark"
                aria-label="Edit mark"
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
                </svg>
              </button>
              <button
                type="button"
                className="cal-mark-icon-btn delete"
                onClick={clearMark}
                title="Remove mark"
                aria-label="Remove mark"
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 6h18" />
                  <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
                </svg>
              </button>
            </div>
          </div>
        ) : (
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
                if (e.key === 'Escape' && selectedMark) setIsEditingMark(false);
              }}
            />
            <button type="button" className="cal-mark-btn" onClick={saveMark}>
              {selectedMark ? 'Save' : 'Mark'}
            </button>
          </div>
        )}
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
            {timerActiveView ? (
              <>
                <div className="timer-ring-wrap">
                  <svg className="timer-ring-svg" width="136" height="136" viewBox="0 0 136 136">
                    <circle
                      className="timer-ring-bg"
                      cx="68"
                      cy="68"
                      r={ringRadius}
                      strokeWidth="5.5"
                      fill="none"
                    />
                    <circle
                      className="timer-ring-fg"
                      cx="68"
                      cy="68"
                      r={ringRadius}
                      strokeWidth="5.5"
                      fill="none"
                      strokeDasharray={ringCirc}
                      strokeDashoffset={ringOffset}
                      strokeLinecap="round"
                    />
                  </svg>
                  <div className={`timer-ring-text ${timerDone ? 'done' : ''}`}>
                    {timerDone ? '00:00' : formatTimerClock(timerRemainingSec)}
                  </div>
                </div>

                <div className="timer-actions">
                  <button type="button" className="timer-action-btn" onClick={onResetTimer}>
                    End
                  </button>
                  <button type="button" className="timer-action-btn primary" onClick={onToggleTimer}>
                    {timerRunning ? 'Pause' : timerDone ? 'Restart' : 'Resume'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="wheel-picker">
                  <WheelColumn label="HR" value={pickHrs} max={23} onChange={setPickHrs} />
                  <span className="wheel-sep">:</span>
                  <WheelColumn label="MIN" value={pickMins} max={59} onChange={setPickMins} />
                  <span className="wheel-sep">:</span>
                  <WheelColumn label="SEC" value={pickSecs} max={59} onChange={setPickSecs} />
                </div>

                <div className="timer-actions">
                  <button
                    type="button"
                    className="timer-action-btn primary"
                    disabled={pickedTotalSec <= 0}
                    onClick={() => {
                      if (pickedTotalSec > 0) onStartTimerWithSec(pickedTotalSec);
                    }}
                  >
                    Start
                  </button>
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="timer-body">
            <div className="timer-readout sw-readout">
              {formatStopwatchClock(swElapsedMs, true)}
            </div>

            {laps.length > 0 && (
              <div className="sw-laps-list">
                {laps.map((lapMs, idx) => (
                  <div key={`${idx}-${lapMs}`} className="sw-lap-row">
                    <span>Lap {laps.length - idx}</span>
                    <span>{formatStopwatchClock(lapMs, true)}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="timer-actions">
              {swRunning ? (
                <>
                  <button
                    type="button"
                    className="timer-action-btn"
                    onClick={() => setLaps((prev) => [swElapsedMs, ...prev])}
                  >
                    Lap
                  </button>
                  <button type="button" className="timer-action-btn primary" onClick={onToggleStopwatch}>
                    Stop
                  </button>
                </>
              ) : swElapsedMs > 0 ? (
                <>
                  <button
                    type="button"
                    className="timer-action-btn"
                    onClick={() => {
                      setLaps([]);
                      onResetStopwatch();
                    }}
                  >
                    Reset
                  </button>
                  <button type="button" className="timer-action-btn primary" onClick={onToggleStopwatch}>
                    Resume
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className="timer-action-btn" disabled>
                    Lap
                  </button>
                  <button type="button" className="timer-action-btn primary" onClick={onToggleStopwatch}>
                    Start
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
