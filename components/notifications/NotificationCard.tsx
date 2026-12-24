import React, { useId, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, ChevronDown, Info, X } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { getNotificationDuration, type NotificationToastItem } from '../../services/notification-bus';
import { notificationFeedback } from '../../utils/translations/notificationFeedback';
import { useNotificationCountdown } from './useNotificationCountdown';

interface NotificationCardProps {
  item: NotificationToastItem;
  count?: number;
  onDismiss: (id: string) => void;
}

const THEMES = {
  error: {
    color: 'bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)]',
    progress: 'bg-[var(--theme-status-danger)]',
    Icon: AlertCircle,
  },
  warning: {
    color: 'bg-[var(--theme-status-warning-bg)] text-[var(--theme-status-warning-text)]',
    progress: 'bg-[var(--theme-status-warning)]',
    Icon: AlertTriangle,
  },
  success: {
    color: 'bg-[var(--theme-status-success-bg)] text-[var(--theme-status-success-text)]',
    progress: 'bg-[var(--theme-status-success)]',
    Icon: CheckCircle2,
  },
  info: {
    color: 'bg-[var(--theme-status-info-bg)] text-[var(--theme-status-info-text)]',
    progress: 'bg-[var(--theme-status-info)]',
    Icon: Info,
  },
};

export function NotificationCard({ item, count = 1, onDismiss }: NotificationCardProps) {
  const { language } = useLanguage();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [swiping, setSwiping] = useState(false);
  const swipeStart = useRef<number | null>(null);
  const detailsId = useId();
  const urgent = item.type === 'alert' || item.type === 'error';
  const theme = THEMES[item.type === 'alert' ? 'warning' : item.type];
  const duration = item.duration ?? getNotificationDuration(item.type);
  const dismiss = () => onDismiss(item.id);
  const paused = useNotificationCountdown(duration, hovered || focused || swiping || detailsOpen, dismiss);
  const status = notificationFeedback[item.type][language];
  const dismissLabel = notificationFeedback.dismiss[language];

  function endSwipe(card: HTMLDivElement) {
    swipeStart.current = null;
    card.style.transform = '';
    setSwiping(false);
  }

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={event => {
        const nextTarget = event.relatedTarget;
        if (!(nextTarget instanceof Node) || !event.currentTarget.contains(nextTarget)) setFocused(false);
      }}
      onKeyDown={event => {
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        event.stopPropagation();
        dismiss();
      }}
      onPointerDown={event => {
        if (event.pointerType !== 'touch' || !event.isPrimary) return;
        if (event.target instanceof Element && event.target.closest('button, pre')) return;
        swipeStart.current = event.clientX;
        setSwiping(true);
      }}
      onPointerMove={event => {
        if (swipeStart.current === null || !event.isPrimary) return;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        event.currentTarget.style.transform = `translateX(${Math.max(0, event.clientX - swipeStart.current)}px)`;
      }}
      onPointerUp={event => {
        if (swipeStart.current === null || !event.isPrimary) return;
        const shouldDismiss = event.clientX - swipeStart.current > 90;
        endSwipe(event.currentTarget);
        if (shouldDismiss) dismiss();
      }}
      onPointerCancel={event => {
        if (event.isPrimary) endSwipe(event.currentTarget);
      }}
      className="pointer-events-auto relative grid touch-pan-y grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 overflow-hidden rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg-card)] p-3 text-[var(--theme-text-primary)] shadow-lg"
    >
      <span aria-hidden="true" className={`flex size-9 items-center justify-center rounded-xl ${theme.color}`}>
        <theme.Icon size={18} />
      </span>

      <div className="min-w-0 pt-0.5">
        <div role={urgent ? 'alert' : 'status'} aria-atomic="true">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <p className="text-sm font-semibold leading-snug [overflow-wrap:anywhere]">
              {item.title || status}
            </p>
            {item.title && item.title !== status && (
              <span className={`rounded-md px-1.5 py-0.5 text-xs font-medium ${theme.color}`}>{status}</span>
            )}
            {count > 1 && (
              <span className="rounded-md bg-[var(--theme-bg-subtle)] px-1.5 py-0.5 text-xs font-semibold tabular-nums">
                <span className="sr-only">{notificationFeedback.repeats[language]} </span>
                {count}
              </span>
            )}
          </div>
          <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-[var(--theme-text-secondary)] [overflow-wrap:anywhere]">
            {item.message}
          </p>
          {item.tip && (
            <div className="mt-2 rounded-lg bg-[var(--theme-bg-subtle)] px-2.5 py-2 text-xs leading-relaxed [overflow-wrap:anywhere]">
              <p className="font-semibold">{notificationFeedback.nextStep[language]}</p>
              <p>{item.tip}</p>
            </div>
          )}
        </div>

        {item.details && (
          <>
            <button
              type="button"
              aria-expanded={detailsOpen}
              aria-controls={detailsId}
              onClick={() => setDetailsOpen(open => !open)}
              className="ui-action ui-action--ghost mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-left text-xs font-semibold"
            >
              <ChevronDown size={14} className={detailsOpen ? 'shrink-0 rotate-180' : 'shrink-0'} aria-hidden="true" />
              {notificationFeedback[detailsOpen ? 'hideDetails' : 'showDetails'][language]}
            </button>
            <pre
              id={detailsId}
              hidden={!detailsOpen}
              tabIndex={detailsOpen ? 0 : undefined}
              className="max-h-32 overflow-auto whitespace-pre-wrap rounded-lg bg-[var(--theme-bg-subtle)] p-2.5 text-xs leading-relaxed [overflow-wrap:anywhere]"
            >
              {item.details}
            </pre>
          </>
        )}
      </div>

      <button
        type="button"
        onClick={dismiss}
        className="ui-action ui-action--ghost -mr-1 -mt-1 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[var(--theme-text-secondary)]"
        title={dismissLabel}
        aria-label={dismissLabel}
      >
        <X size={16} aria-hidden="true" />
      </button>

      <div className="absolute inset-x-0 bottom-0 h-0.5 bg-[var(--theme-bg-subtle)] motion-reduce:hidden" aria-hidden="true">
        <div
          className={`h-full origin-left ${theme.progress}`}
          style={{ animation: `notif-countdown ${duration}ms linear forwards`, animationPlayState: paused ? 'paused' : 'running' }}
        />
      </div>
    </div>
  );
}
