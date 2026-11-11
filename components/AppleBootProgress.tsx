import React from 'react';

export interface AppleBootProgressProps {
  realProgress?: number;
  isReady?: boolean;
  hasError?: boolean;
  onComplete?: () => void;
}

/**
 * Minimal Apple boot-style precision progress bar.
 * Continuously and smoothly glides forward via requestAnimationFrame,
 * gracefully accelerates to 100% on ready, and completes with a seamless transition.
 */
export default function AppleBootProgress({
  realProgress = 0,
  isReady = false,
  hasError = false,
  onComplete,
}: AppleBootProgressProps) {
  const barRef = React.useRef<HTMLDivElement>(null);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const isReadyRef = React.useRef(isReady);
  const realProgressRef = React.useRef(realProgress);
  const hasErrorRef = React.useRef(hasError);
  const onCompleteRef = React.useRef(onComplete);

  isReadyRef.current = isReady;
  realProgressRef.current = realProgress;
  hasErrorRef.current = hasError;
  onCompleteRef.current = onComplete;

  React.useEffect(() => {
    // Respect user's motion preferences
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      if (barRef.current) {
        barRef.current.style.width = isReady ? '100%' : '50%';
      }
      if (isReady && onCompleteRef.current) {
        onCompleteRef.current();
      }
      return;
    }

    let current = 0;
    let animId: number;
    let lastTime: number | null = null;
    let hasFinished = false;

    // Safety fallback: ensure complete is called after 10s if stuck
    const safetyTimer = setTimeout(() => {
      if (!hasFinished && !hasErrorRef.current) {
        hasFinished = true;
        if (barRef.current) barRef.current.style.width = '100%';
        onCompleteRef.current?.();
      }
    }, 10000);

    const tick = (now: number) => {
      if (lastTime === null) {
        lastTime = now;
        animId = requestAnimationFrame(tick);
        return;
      }

      const dt = Math.min(Math.max((now - lastTime) / 1000, 0.001), 0.1);
      lastTime = now;

      // Halt progress animation if an error occurred
      if (hasErrorRef.current) {
        return;
      }

      const ready = isReadyRef.current;
      const real = realProgressRef.current;

      if (ready) {
        // Accelerate smoothly and decisively to 100%
        const remaining = 100 - current;
        const speed = Math.max(remaining * 7.5, 45);
        current = Math.min(100, current + speed * dt);
      } else {
        // Organic startup pacing smoothly approaching ~88%
        // Follows real progress if real data is higher
        const target = real > 0 ? Math.max(current, Math.min(92, real)) : 88;
        const remaining = target - current;
        if (remaining > 0) {
          const speed = current < 30 ? 45 : current < 60 ? 25 : current < 80 ? 12 : 5;
          current = Math.min(target, current + speed * dt);
        }
      }

      if (barRef.current) {
        barRef.current.style.width = `${current}%`;
      }
      if (containerRef.current) {
        containerRef.current.setAttribute('aria-valuenow', Math.round(current).toString());
      }

      if (current >= 99.8) {
        if (barRef.current) barRef.current.style.width = '100%';
        if (!hasFinished) {
          hasFinished = true;
          clearTimeout(safetyTimer);
          // Brief hold at 100% for visual feedback before completing
          setTimeout(() => {
            onCompleteRef.current?.();
          }, 90);
        }
        return;
      }

      animId = requestAnimationFrame(tick);
    };

    animId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(animId);
      clearTimeout(safetyTimer);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      role="progressbar"
      aria-label="Loading application"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={0}
      className="w-48 sm:w-56 mt-8"
    >
      <div className="w-full h-1 bg-[var(--theme-border-subtle)] rounded-full overflow-hidden">
        <div
          ref={barRef}
          style={{ width: '0%' }}
          className="h-full bg-[var(--theme-primary)] rounded-full will-change-[width]"
        />
      </div>
    </div>
  );
}
