import { useCallback, useEffect, useRef, useState } from 'react';

type EditorTool = 'pencil' | 'highlighter' | 'text' | 'crop';

interface Point {
  x: number;
  y: number;
}

interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const COLORS = [
  '#ffffff',
  '#111116',
  '#ef4444',
  '#f59e0b',
  '#22c55e',
  '#3b82f6',
  '#a855f7',
];

export default function ImageEditor() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textInputRef = useRef<HTMLInputElement | null>(null);
  const textOpenedAtRef = useRef<number>(0);

  const [filePath, setFilePath] = useState<string>('');
  const [tool, setTool] = useState<EditorTool>('pencil');
  const [color, setColor] = useState<string>('#ef4444');
  const [statusMsg, setStatusMsg] = useState<string>('');

  const historyRef = useRef<string[]>([]);
  const historyIdxRef = useRef<number>(-1);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const drawingRef = useRef(false);
  const pointsRef = useRef<Point[]>([]);
  const baseSnapshotRef = useRef<ImageData | null>(null);

  const [cropRect, setCropRect] = useState<CropRect | null>(null);
  const cropStartRef = useRef<Point | null>(null);

  const [textInput, setTextInput] = useState<{
    canvasX: number;
    canvasY: number;
    cssX: number;
    cssY: number;
    value: string;
  } | null>(null);

  const syncHistoryFlags = () => {
    setCanUndo(historyIdxRef.current > 0);
    setCanRedo(historyIdxRef.current < historyRef.current.length - 1);
  };

  const pushSnapshot = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const next = historyRef.current.slice(0, historyIdxRef.current + 1);
    next.push(url);
    if (next.length > 35) next.shift();
    historyRef.current = next;
    historyIdxRef.current = next.length - 1;
    syncHistoryFlags();
  }, []);

  const loadDataUrlToCanvas = useCallback((dataUrl: string, resetHistory = false) => {
    const img = new Image();
    img.onload = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
      if (resetHistory) {
        historyRef.current = [canvas.toDataURL('image/png')];
        historyIdxRef.current = 0;
        syncHistoryFlags();
      }
    };
    img.src = dataUrl;
  }, []);

  useEffect(() => {
    window.islandAPI?.getEditorImage?.().then((payload) => {
      if (payload?.dataUrl) {
        setFilePath(payload.filePath || '');
        loadDataUrlToCanvas(payload.dataUrl, true);
      }
    });
    const unsub = window.islandAPI?.onEditorLoad?.((payload) => {
      if (payload?.dataUrl) {
        setFilePath(payload.filePath || '');
        loadDataUrlToCanvas(payload.dataUrl, true);
      }
    });
    return () => {
      unsub?.();
    };
  }, [loadDataUrlToCanvas]);

  useEffect(() => {
    if (textInput) {
      const id = window.requestAnimationFrame(() => {
        textInputRef.current?.focus();
      });
      return () => window.cancelAnimationFrame(id);
    }
  }, [textInput]);

  const handleUndo = useCallback(() => {
    if (historyIdxRef.current <= 0) return;
    historyIdxRef.current -= 1;
    syncHistoryFlags();
    loadDataUrlToCanvas(historyRef.current[historyIdxRef.current], false);
  }, [loadDataUrlToCanvas]);

  const handleRedo = useCallback(() => {
    if (historyIdxRef.current >= historyRef.current.length - 1) return;
    historyIdxRef.current += 1;
    syncHistoryFlags();
    loadDataUrlToCanvas(historyRef.current[historyIdxRef.current], false);
  }, [loadDataUrlToCanvas]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (textInput) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (e.key === 'Escape' && cropRect) {
        setCropRect(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cropRect, handleRedo, handleUndo, textInput]);

  const getCanvasPoint = (clientX: number, clientY: number): Point => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: Math.max(0, Math.min(canvas.width, (clientX - rect.left) * scaleX)),
      y: Math.max(0, Math.min(canvas.height, (clientY - rect.top) * scaleY)),
    };
  };

  const drawStroke = (ctx: CanvasRenderingContext2D, pts: Point[], isHighlighter: boolean) => {
    if (pts.length === 0) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = color;
    ctx.globalAlpha = isHighlighter ? 0.36 : 1;
    ctx.lineWidth = isHighlighter ? 18 : 5;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    if (pts.length === 1) {
      ctx.lineTo(pts[0].x + 0.1, pts[0].y + 0.1);
    }
    ctx.stroke();
    ctx.restore();
  };

  const commitText = () => {
    if (!textInput) return;
    const val = textInput.value.trim();
    const canvas = canvasRef.current;
    if (val && canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const rect = canvas.getBoundingClientRect();
        const scaleY = canvas.height / Math.max(1, rect.height);
        const fontSize = Math.max(18, Math.round(20 * scaleY));
        ctx.save();
        ctx.font = `600 ${fontSize}px "Segoe UI", system-ui, sans-serif`;
        ctx.fillStyle = color;
        ctx.textBaseline = 'top';
        ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
        ctx.shadowBlur = 4;
        ctx.fillText(val, textInput.canvasX, textInput.canvasY);
        ctx.restore();
        pushSnapshot();
      }
    }
    setTextInput(null);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (tool === 'text') {
      e.preventDefault();
      if (textInput) {
        commitText();
      }
      const pt = getCanvasPoint(e.clientX, e.clientY);
      const rect = canvas.getBoundingClientRect();
      textOpenedAtRef.current = Date.now();
      setTextInput({
        canvasX: pt.x,
        canvasY: pt.y,
        cssX: Math.max(4, Math.min(rect.width - 140, e.clientX - rect.left)),
        cssY: Math.max(4, Math.min(rect.height - 34, e.clientY - rect.top)),
        value: '',
      });
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getCanvasPoint(e.clientX, e.clientY);

    if (tool === 'crop') {
      cropStartRef.current = pt;
      setCropRect({ x: pt.x, y: pt.y, w: 0, h: 0 });
      return;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawingRef.current = true;
    pointsRef.current = [pt];
    baseSnapshotRef.current = ctx.getImageData(0, 0, canvas.width, canvas.height);
    drawStroke(ctx, pointsRef.current, tool === 'highlighter');
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const pt = getCanvasPoint(e.clientX, e.clientY);

    if (tool === 'crop' && cropStartRef.current) {
      const s = cropStartRef.current;
      setCropRect({
        x: Math.min(s.x, pt.x),
        y: Math.min(s.y, pt.y),
        w: Math.abs(pt.x - s.x),
        h: Math.abs(pt.y - s.y),
      });
      return;
    }

    if (!drawingRef.current) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    pointsRef.current.push(pt);
    if (baseSnapshotRef.current) {
      ctx.putImageData(baseSnapshotRef.current, 0, 0);
    }
    drawStroke(ctx, pointsRef.current, tool === 'highlighter');
  };

  const handlePointerUp = () => {
    if (tool === 'crop' && cropStartRef.current) {
      cropStartRef.current = null;
      return;
    }
    if (!drawingRef.current) return;
    drawingRef.current = false;
    baseSnapshotRef.current = null;
    pointsRef.current = [];
    pushSnapshot();
  };

  const applyCrop = () => {
    const canvas = canvasRef.current;
    if (!canvas || !cropRect || cropRect.w < 8 || cropRect.h < 8) {
      setCropRect(null);
      return;
    }
    const sx = Math.round(cropRect.x);
    const sy = Math.round(cropRect.y);
    const sw = Math.round(cropRect.w);
    const sh = Math.round(cropRect.h);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const data = ctx.getImageData(sx, sy, sw, sh);
    canvas.width = sw;
    canvas.height = sh;
    ctx.putImageData(data, 0, 0);
    setCropRect(null);
    setTool('pencil');
    pushSnapshot();
  };

  const handleRotate = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const temp = document.createElement('canvas');
    temp.width = canvas.width;
    temp.height = canvas.height;
    const tCtx = temp.getContext('2d');
    if (!tCtx) return;
    tCtx.drawImage(canvas, 0, 0);

    const oldW = canvas.width;
    const oldH = canvas.height;
    canvas.width = oldH;
    canvas.height = oldW;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(temp, -oldW / 2, -oldH / 2);
    ctx.restore();
    setCropRect(null);
    pushSnapshot();
  };

  const flashStatus = (msg: string) => {
    setStatusMsg(msg);
    window.setTimeout(() => setStatusMsg(''), 1800);
  };

  const handleCopy = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ok = await window.islandAPI?.editorCopyImage?.(canvas.toDataURL('image/png'));
    if (ok) flashStatus('Copied to clipboard');
  };

  const handleSave = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const saved = await window.islandAPI?.editorSaveImage?.(
      canvas.toDataURL('image/png'),
      filePath
    );
    if (saved) flashStatus('Saved');
  };

  const getCropOverlayStyle = () => {
    const canvas = canvasRef.current;
    if (!canvas || !cropRect || cropRect.w < 2 || cropRect.h < 2) return null;
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width / Math.max(1, canvas.width);
    const scaleY = rect.height / Math.max(1, canvas.height);
    return {
      left: cropRect.x * scaleX,
      top: cropRect.y * scaleY,
      width: cropRect.w * scaleX,
      height: cropRect.h * scaleY,
    };
  };

  const cropStyle = getCropOverlayStyle();

  return (
    <div className="editor-shell">
      <div className="editor-toolbar">
        <div className="editor-group">
          <button
            type="button"
            className={`editor-tool-icon ${tool === 'pencil' ? 'active' : ''}`}
            onClick={() => {
              setCropRect(null);
              setTool('pencil');
            }}
            title="Pencil"
            aria-label="Pencil"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
            </svg>
          </button>

          <button
            type="button"
            className={`editor-tool-icon ${tool === 'highlighter' ? 'active' : ''}`}
            onClick={() => {
              setCropRect(null);
              setTool('highlighter');
            }}
            title="Highlighter"
            aria-label="Highlighter"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m9 11-6 6v3h9l3-3" />
              <path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" />
            </svg>
          </button>

          <button
            type="button"
            className={`editor-tool-icon ${tool === 'text' ? 'active' : ''}`}
            onClick={() => {
              setCropRect(null);
              setTool('text');
            }}
            title="Text"
            aria-label="Text"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="4 7 4 4 20 4 20 7" />
              <line x1="9" y1="20" x2="15" y2="20" />
              <line x1="12" y1="4" x2="12" y2="20" />
            </svg>
          </button>

          <button
            type="button"
            className={`editor-tool-icon ${tool === 'crop' ? 'active' : ''}`}
            onClick={() => setTool('crop')}
            title="Crop"
            aria-label="Crop"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6 2v14a2 2 0 0 0 2 2h14" />
              <path d="M18 22V8a2 2 0 0 0-2-2H2" />
            </svg>
          </button>

          <button
            type="button"
            className="editor-tool-icon"
            onClick={handleRotate}
            title="Rotate 90°"
            aria-label="Rotate 90°"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
              <path d="M21 3v5h-5" />
            </svg>
          </button>
        </div>

        <div className="editor-sep" />

        <div className="editor-color-palette">
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              className={`editor-swatch ${color === c ? 'active' : ''}`}
              style={{ background: c }}
              onClick={() => setColor(c)}
              aria-label={`Color ${c}`}
            />
          ))}
          <label className="editor-color-picker" title="Custom color">
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              aria-label="Custom color"
            />
            <span
              className="editor-color-wheel"
              style={{ background: color }}
            />
          </label>
        </div>

        <div className="editor-sep" />

        <div className="editor-group">
          <button
            type="button"
            className="editor-tool-icon"
            onClick={handleUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 7v6h6" />
              <path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" />
            </svg>
          </button>
          <button
            type="button"
            className="editor-tool-icon"
            onClick={handleRedo}
            disabled={!canRedo}
            title="Redo (Ctrl+Y)"
            aria-label="Redo"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 7v6h-6" />
              <path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3L21 13" />
            </svg>
          </button>
        </div>

        <div className="editor-spacer" />

        {statusMsg && <span className="editor-status">{statusMsg}</span>}
      </div>

      <div className="editor-stage">
        <div className="editor-canvas-wrap">
          <canvas
            ref={canvasRef}
            className={`editor-canvas tool-${tool}`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
          />
          {cropStyle && (
            <div className="editor-crop-box" style={cropStyle} />
          )}
          {textInput && (
            <input
              ref={textInputRef}
              type="text"
              className="editor-floating-text"
              style={{
                left: textInput.cssX,
                top: textInput.cssY,
                color,
              }}
              value={textInput.value}
              placeholder="Type & press Enter"
              onChange={(e) => setTextInput({ ...textInput, value: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitText();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setTextInput(null);
                }
              }}
              onBlur={() => {
                if (Date.now() - textOpenedAtRef.current < 300) return;
                commitText();
              }}
            />
          )}
        </div>
      </div>

      <div className="editor-bottombar">
        {cropRect && cropRect.w >= 8 && cropRect.h >= 8 && (
          <div className="editor-group">
            <button type="button" className="editor-btn active" onClick={applyCrop}>
              Apply Crop
            </button>
            <button type="button" className="editor-btn" onClick={() => setCropRect(null)}>
              Cancel
            </button>
          </div>
        )}
        <div className="editor-spacer" />
        <div className="editor-group">
          <button type="button" className="editor-btn" onClick={handleCopy} title="Copy to Clipboard">
            Copy
          </button>
          <button type="button" className="editor-btn primary" onClick={handleSave} title="Save Image">
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
