import { useEffect, useState } from 'react';
import type { RecordSource } from './types';

interface ScreenRecorderPanelProps {
  includeMic: boolean;
  onToggleMic: () => void;
  onBack: () => void;
  onStartSource: (sourceId: string) => void;
  onSelectArea: () => void;
}

export default function ScreenRecorderPanel({
  includeMic,
  onToggleMic,
  onBack,
  onStartSource,
  onSelectArea,
}: ScreenRecorderPanelProps) {
  const [mode, setMode] = useState<'screen' | 'window' | 'area'>('screen');
  const [sources, setSources] = useState<RecordSource[]>([]);
  const [loading, setLoading] = useState(true);

  const loadSources = async () => {
    setLoading(true);
    try {
      const list = await window.islandAPI?.getRecordSources?.();
      if (Array.isArray(list)) setSources(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSources();
  }, []);

  const screens = sources.filter((s) => s.kind === 'screen');
  const windows = sources.filter((s) => s.kind === 'window');

  return (
    <div className="recorder-panel">
      <div className="recorder-header">
        <div className="recorder-header-left">
          <button
            type="button"
            className="recorder-back-btn"
            onClick={onBack}
            title="Back to Tools"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
              <path d="m15 18-6-6 6-6" />
            </svg>
          </button>
          <span className="recorder-title">Screen Recorder</span>
        </div>
        <div className="recorder-header-actions">
          <button
            type="button"
            className={`recorder-mic-btn ${includeMic ? 'active' : ''}`}
            onClick={onToggleMic}
            title="Toggle microphone audio"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
              <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
              <line x1="12" y1="19" x2="12" y2="22" />
            </svg>
            <span>{includeMic ? 'Mic On' : 'Mic Off'}</span>
          </button>
          <button
            type="button"
            className="recorder-refresh-btn"
            onClick={() => void loadSources()}
            title="Refresh screens & windows"
            aria-label="Refresh sources"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
              <path d="M21 3v5h-5" />
            </svg>
          </button>
        </div>
      </div>

      <div className="recorder-mode-tabs">
        <button
          type="button"
          className={`recorder-mode-tab ${mode === 'screen' ? 'active' : ''}`}
          onClick={() => setMode('screen')}
        >
          Entire Screen
        </button>
        <button
          type="button"
          className={`recorder-mode-tab ${mode === 'window' ? 'active' : ''}`}
          onClick={() => setMode('window')}
        >
          Window ({windows.length})
        </button>
        <button
          type="button"
          className={`recorder-mode-tab ${mode === 'area' ? 'active' : ''}`}
          onClick={() => setMode('area')}
        >
          Select Area
        </button>
      </div>

      {mode === 'area' ? (
        <div className="recorder-area-card">
          <div className="recorder-area-icon">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 7V5a1 1 0 0 1 1-1h2M17 4h2a1 1 0 0 1 1 1v2M4 17v2a1 1 0 0 0 1 1h2M17 20h2a1 1 0 0 0 1-1v-2" />
              <circle cx="12" cy="12" r="3" fill="#ef4444" stroke="none" />
            </svg>
          </div>
          <span className="recorder-area-title">Record Custom Screen Region</span>
          <span className="recorder-area-sub">
            Drag a box over any part of your screen to start recording
          </span>
          <button
            type="button"
            className="recorder-start-area-btn"
            onClick={onSelectArea}
          >
            Select Area &amp; Record
          </button>
        </div>
      ) : loading ? (
        <div className="recorder-loading">Loading available {mode === 'screen' ? 'screens' : 'windows'}...</div>
      ) : (
        <div className="recorder-source-grid">
          {(mode === 'screen' ? screens : windows).map((src) => (
            <button
              key={src.id}
              type="button"
              className="recorder-source-card"
              onClick={() => onStartSource(src.id)}
              title={`Click to record ${src.name}`}
            >
              <div className="recorder-source-thumb">
                {src.thumbnailDataUrl ? (
                  <img src={src.thumbnailDataUrl} alt="" draggable={false} />
                ) : (
                  <span className="recorder-source-placeholder">Preview</span>
                )}
                <span className="recorder-rec-badge">REC</span>
              </div>
              <span className="recorder-source-name">{src.name}</span>
            </button>
          ))}
          {(mode === 'screen' ? screens : windows).length === 0 && (
            <div className="recorder-loading">No {mode === 'screen' ? 'screens' : 'open windows'} found.</div>
          )}
        </div>
      )}
    </div>
  );
}
