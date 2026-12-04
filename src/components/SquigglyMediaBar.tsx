import { useEffect, useRef, useState } from 'react';

interface SquigglyMediaBarProps {
  positionSec: number;
  durationSec: number;
  isPlaying: boolean;
  disabled?: boolean;
  onSeek: (seconds: number) => void;
}

export function SquigglyMediaBar({
  positionSec,
  durationSec,
  isPlaying,
  disabled = false,
  onSeek,
}: SquigglyMediaBarProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const wavePathRef = useRef<SVGPathElement>(null);
  const [isHovered, setIsHovered] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [dragSec, setDragSec] = useState<number | null>(null);
  const [holdSeekUntil, setHoldSeekUntil] = useState(0);
  const [smoothPos, setSmoothPos] = useState(positionSec);

  const phaseRef = useRef(0);
  const ampRef = useRef(0);

  // Sync smooth position with backend updates unless actively dragging or just seeked
  useEffect(() => {
    if (isDragging) return;
    if (Date.now() < holdSeekUntil) return;
    setSmoothPos(positionSec);
  }, [positionSec, isDragging, holdSeekUntil]);

  // Smooth local playback tick between 850ms backend polls
  useEffect(() => {
    if (!isPlaying || isDragging || durationSec <= 0) return;
    const id = window.setInterval(() => {
      setSmoothPos((prev) => Math.min(durationSec, prev + 0.25));
    }, 250);
    return () => window.clearInterval(id);
  }, [isPlaying, isDragging, durationSec]);

  const effectivePos = dragSec !== null ? dragSec : smoothPos;
  const ratio = durationSec > 0 ? Math.max(0, Math.min(1, effectivePos / durationSec)) : 0;

  // Animate curved sine-wave when playing & not hovered/dragging; flatten smoothly otherwise
  useEffect(() => {
    let rafId = 0;
    const width = 260;
    const centerY = 9;
    const wavelength = 22;

    const tick = () => {
      const shouldWave = isPlaying && !isHovered && !isDragging && !disabled && ratio > 0.01;
      const targetAmp = shouldWave ? 3.2 : 0;
      ampRef.current += (targetAmp - ampRef.current) * 0.16;

      if (shouldWave) {
        phaseRef.current = (phaseRef.current + 0.045) % (Math.PI * 200);
      }

      const activeEnd = Math.max(2, ratio * width);
      const amp = ampRef.current;

      if (wavePathRef.current) {
        if (amp < 0.08) {
          wavePathRef.current.setAttribute('d', `M 0 ${centerY} L ${activeEnd.toFixed(1)} ${centerY}`);
        } else {
          const step = 3;
          let d = `M 0 ${(centerY + Math.sin(phaseRef.current) * amp).toFixed(2)}`;
          for (let x = step; x <= activeEnd; x += step) {
            const y = centerY + Math.sin((x / wavelength) * Math.PI * 2 + phaseRef.current) * amp;
            d += ` L ${x.toFixed(1)} ${y.toFixed(2)}`;
          }
          const endY =
            centerY + Math.sin((activeEnd / wavelength) * Math.PI * 2 + phaseRef.current) * amp;
          d += ` L ${activeEnd.toFixed(1)} ${endY.toFixed(2)}`;
          wavePathRef.current.setAttribute('d', d);
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, isHovered, isDragging, disabled, ratio]);

  const calcSecondsFromClientX = (clientX: number): number => {
    const el = trackRef.current;
    if (!el || durationSec <= 0) return 0;
    const rect = el.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return Math.round(pct * durationSec);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || durationSec <= 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    setDragSec(calcSecondsFromClientX(e.clientX));
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    setDragSec(calcSecondsFromClientX(e.clientX));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    const finalSec = calcSecondsFromClientX(e.clientX);
    setIsDragging(false);
    setDragSec(null);
    setSmoothPos(finalSec);
    setHoldSeekUntil(Date.now() + 1400);
    onSeek(finalSec);
  };

  const pctPercent = (ratio * 100).toFixed(2);

  return (
    <div
      ref={trackRef}
      className={`squiggly-bar-hit ${disabled ? 'is-disabled' : ''}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        setIsDragging(false);
        setDragSec(null);
      }}
    >
      <div className="squiggly-track-bg" style={{ left: `${pctPercent}%` }} />
      <svg
        className="squiggly-svg"
        viewBox="0 0 260 18"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          ref={wavePathRef}
          className="squiggly-active-path"
          vectorEffect="non-scaling-stroke"
          d={`M 0 9 L ${(ratio * 260).toFixed(1)} 9`}
        />
      </svg>
      {!disabled && (
        <span
          className={`squiggly-thumb ${isHovered || isDragging ? 'visible' : ''}`}
          style={{ left: `${pctPercent}%` }}
        />
      )}
    </div>
  );
}
