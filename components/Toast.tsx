import React, { useRef } from 'react';
import { NotificationCard } from './notifications/NotificationCard';
import type { NotificationToastItem } from '../services/notification-bus';

interface ToastProps {
  message: string;
  type?: 'info' | 'warning' | 'error' | 'success';
  duration?: number;
  onClose: () => void;
  title?: string;
}

/**
 * Toast Notification Component (Legacy Compatible)
 * Renders the new explanatory NotificationCard while preserving the original API.
 * The item identity is stable across re-renders so the countdown never restarts.
 */
export default function Toast({ message, type = 'info', duration, onClose, title }: ToastProps) {
  const idRef = useRef('legacy-toast-' + Math.random().toString(36).substring(2, 9));
  const timestampRef = useRef(new Date().toISOString());

  const item: NotificationToastItem = {
    id: idRef.current,
    type,
    message,
    title,
    duration,
    timestamp: timestampRef.current
  };

  return (
    <div className="fixed inset-x-4 top-[calc(env(safe-area-inset-top,0px)+4.5rem)] sm:inset-x-auto sm:top-20 sm:right-6 z-[999999] pointer-events-none mx-auto sm:mx-0 max-w-[420px] w-auto sm:w-[420px]">
      <div className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-right-6 duration-200">
        <NotificationCard item={item} onDismiss={() => onClose()} />
      </div>
    </div>
  );
}

export { NotificationContainer } from './notifications/NotificationContainer';
export { NotificationCard } from './notifications/NotificationCard';
