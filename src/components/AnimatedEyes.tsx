import { useEffect, useRef } from 'react';

export type EyeMood = 'normal' | 'happy' | 'angry';

interface AnimatedEyesProps {
  mood?: EyeMood;
  size?: number;
  trackCursor?: boolean;
}

export function AnimatedEyes({
  mood = 'normal',
  size = 13,
  trackCursor = true,
}: AnimatedEyesProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const leftEyeRef = useRef<HTMLSpanElement>(null);
  const rightEyeRef = useRef<HTMLSpanElement>(null);

  const targetGaze = useRef({ x: 0, y: 0 });
  const currentGaze = useRef({ x: 0, y: 0 });
  const targetBlinkRef = useRef(1);
  const currentBlinkRef = useRef(1);

  // Global cursor tracking (paused when detailed menu is open)
  useEffect(() => {
    if (!trackCursor) {
      targetGaze.current.x = 0;
      targetGaze.current.y = 0;
      return;
    }

    const updateFromDelta = (dx: number, dy: number) => {
      const dist = Math.hypot(dx, dy) || 1;
      const maxOffsetX = 3.6;
      const maxUp = 2.4;
      const maxDown = 0.9;
      const scale = Math.min(1, dist / 240);
      const rawY = (dy / dist) * scale;
      targetGaze.current.x = (dx / dist) * maxOffsetX * scale;
      targetGaze.current.y = rawY >= 0 ? rawY * maxDown : rawY * maxUp;
    };

    if (window.islandAPI?.onCursorMove) {
      return window.islandAPI.onCursorMove(({ dx, dy }) => updateFromDelta(dx, dy));
    }

    const handleMouseMove = (e: MouseEvent) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      updateFromDelta(
        e.clientX - (rect.left + rect.width / 2),
        e.clientY - (rect.top + rect.height / 2)
      );
    };

    window.addEventListener('mousemove', handleMouseMove);
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, [trackCursor]);

  // 60fps smooth lerping animation loop (gaze + blink)
  useEffect(() => {
    let rafId = 0;

    const tick = () => {
      const gazeLerp = 0.28;
      currentGaze.current.x += (targetGaze.current.x - currentGaze.current.x) * gazeLerp;
      currentGaze.current.y += (targetGaze.current.y - currentGaze.current.y) * gazeLerp;

      const blinkLerp = targetBlinkRef.current < currentBlinkRef.current ? 0.36 : 0.24;
      currentBlinkRef.current += (targetBlinkRef.current - currentBlinkRef.current) * blinkLerp;

      const transform = `translate3d(${currentGaze.current.x.toFixed(2)}px, ${currentGaze.current.y.toFixed(2)}px, 0) scaleY(${currentBlinkRef.current.toFixed(3)})`;
      if (leftEyeRef.current) leftEyeRef.current.style.transform = transform;
      if (rightEyeRef.current) rightEyeRef.current.style.transform = transform;

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  // Natural periodic blink
  useEffect(() => {
    let timeoutId: number;
    let blinkTimeoutId: number;

    const scheduleBlink = () => {
      const delay = 2600 + Math.random() * 2400;
      timeoutId = window.setTimeout(() => {
        targetBlinkRef.current = 0.08;
        blinkTimeoutId = window.setTimeout(() => {
          targetBlinkRef.current = 1;
          scheduleBlink();
        }, 115);
      }, delay);
    };

    scheduleBlink();
    return () => {
      window.clearTimeout(timeoutId);
      window.clearTimeout(blinkTimeoutId);
    };
  }, []);

  const eyeWidth = Math.max(6, Math.round(size * 0.8));
  const eyeHeight = Math.max(12, Math.round(size * 1.4));

  return (
    <div
      ref={containerRef}
      className={`animated-eyes mood-${mood}`}
      aria-label="Animated eyes"
    >
      <span
        ref={leftEyeRef}
        className="eye-dot eye-left"
        style={{ width: `${eyeWidth}px`, height: `${eyeHeight}px` }}
      />
      <span
        ref={rightEyeRef}
        className="eye-dot eye-right"
        style={{ width: `${eyeWidth}px`, height: `${eyeHeight}px` }}
      />
    </div>
  );
}
