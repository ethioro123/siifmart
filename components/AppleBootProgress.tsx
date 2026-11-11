import React from 'react';
import './AppleBootProgress.css';

export interface AppleBootProgressProps {
  realProgress?: number;
  isReady?: boolean;
  hasError?: boolean;
  onComplete?: () => void;
}

export default function AppleBootProgress({
  realProgress = 0,
  isReady = false,
  hasError = false,
  onComplete,
}: AppleBootProgressProps) {
  const completed = React.useRef(false);
  const onCompleteRef = React.useRef(onComplete);
  onCompleteRef.current = onComplete;
  React.useEffect(() => {
    if (isReady && !hasError && !completed.current) {
      completed.current = true;
      onCompleteRef.current?.();
    }
  }, [isReady, hasError]);

  const progress = isReady ? 100 : Math.max(0, Math.min(100, Number.isFinite(realProgress) ? realProgress : 0));
  const indeterminate = progress === 0 && !isReady;
  return (
    <div
      role="progressbar"
      aria-label="Loading application"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={progress > 0 ? progress : undefined}
      className="mt-8"
      data-paused={hasError || undefined}
    >
      <svg viewBox="0 0 48 48" width="48" height="48" fill="none" aria-hidden="true"
        className={`boot-loader-ring ${indeterminate ? 'boot-loader-spin' : ''}`}>
        <circle cx="24" cy="24" r="20" stroke="var(--theme-border-subtle)" strokeWidth="2.5" />
        <circle cx="24" cy="24" r="20" pathLength="100"
          stroke="var(--theme-primary)" strokeWidth="2.5" strokeLinecap="round"
          strokeDasharray={indeterminate ? '25 100' : '100 100'}
          strokeDashoffset={indeterminate ? 0 : 100 - progress}
          className={indeterminate ? 'boot-loader-arc' : 'boot-loader-value'} />
      </svg>
    </div>
  );
}
