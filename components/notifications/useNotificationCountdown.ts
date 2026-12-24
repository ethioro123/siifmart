import { useEffect, useRef, useState } from 'react';

export function useNotificationCountdown(duration: number, pausedByInteraction: boolean, onExpire: () => void) {
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.hidden);
  const paused = pausedByInteraction || hidden;
  const remaining = useRef(duration);
  const expireRef = useRef(onExpire);
  expireRef.current = onExpire;

  useEffect(() => {
    const updateVisibility = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', updateVisibility);
    updateVisibility();
    return () => document.removeEventListener('visibilitychange', updateVisibility);
  }, []);

  useEffect(() => {
    remaining.current = duration;
  }, [duration]);

  useEffect(() => {
    if (paused) return;
    const startedAt = performance.now();
    const timer = window.setTimeout(() => expireRef.current(), remaining.current);
    return () => {
      window.clearTimeout(timer);
      remaining.current = Math.max(0, remaining.current - (performance.now() - startedAt));
    };
  }, [duration, paused]);

  return paused;
}
