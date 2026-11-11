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
      className="w-48 sm:w-56 mt-8"
    >
      <div className="w-full h-1 bg-[var(--theme-border-subtle)] rounded-full overflow-hidden">
        <div
          style={{
            width: indeterminate ? '33%' : '100%',
            transform: indeterminate ? undefined : `scaleX(${progress / 100})`,
            animationPlayState: hasError ? 'paused' : undefined,
          }}
          className={`h-full bg-[var(--theme-primary)] rounded-full ${indeterminate ? 'boot-progress-glide' : 'boot-progress-value'}`}
        />
      </div>
    </div>
  );
}
