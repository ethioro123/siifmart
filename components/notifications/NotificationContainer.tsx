import React, { useState, useEffect, useCallback, useRef } from 'react';
import { notificationBus, NotificationToastItem } from '../../services/notification-bus';
import { NotificationCard } from './NotificationCard';

interface LegacyToastItem {
  id: string;
  message: string;
  type?: 'info' | 'warning' | 'error' | 'success';
  duration?: number;
  title?: string;
}

interface NotificationContainerProps {
  toasts?: LegacyToastItem[];
  onRemoveToast?: (id: string) => void;
}

export const NotificationContainer: React.FC<NotificationContainerProps> = ({ toasts, onRemoveToast }) => {
  const [items, setItems] = useState<NotificationToastItem[]>([]);
  const legacyRef = useRef({ toasts, onRemoveToast });
  legacyRef.current = { toasts, onRemoveToast };
  const dragRef = useRef<{ id: string; startX: number; lastX: number; el: HTMLDivElement } | null>(null);

  useEffect(() => notificationBus.subscribeClear(() => {
    setItems([]);
    const legacy = legacyRef.current;
    legacy.toasts?.forEach(toast => legacy.onRemoveToast?.(toast.id));
  }), []);

  const handleDismiss = useCallback((id: string) => {
    setItems(prev => prev.filter(item => item.id !== id));
    if (onRemoveToast) {
      onRemoveToast(id);
    }
  }, [onRemoveToast]);

  // Subscribe to the global notification bus
  useEffect(() => {
    const unsubscribe = notificationBus.subscribe(newItem => {
      // Trigger native device haptic feedback on errors/alerts if available
      try {
        const isNative = (window as any).Capacitor?.isNativePlatform?.();
        if (isNative && (newItem.type === 'error' || newItem.type === 'alert')) {
          const Haptics = (window as any).Capacitor?.Plugins?.Haptics;
          if (Haptics?.notification) {
            Haptics.notification({ type: 'ERROR' }).catch(() => {});
          }
        }
      } catch (e) {
        // Non-blocking haptic attempt
      }

      setItems(prev => {
        // Prevent exact duplicates within a short window
        const isDuplicate = prev.some(
          existing => existing.message === newItem.message && (Date.now() - new Date(existing.timestamp).getTime() < 3000)
        );
        if (isDuplicate) return prev;

        // Keep maximum 4 concurrent notifications to prevent viewport flooding
        const next = [newItem, ...prev].slice(0, 4);
        return next;
      });
    });

    return unsubscribe;
  }, []);

  // Sync legacy toasts if provided from CentralStore
  useEffect(() => {
    if (!toasts || toasts.length === 0) return;

    setItems(prev => {
      const existingIds = new Set(prev.map(p => p.id));
      const newItems: NotificationToastItem[] = [];

      toasts.forEach(t => {
        if (!existingIds.has(t.id)) {
          newItems.push({
            id: t.id,
            type: t.type === 'error' ? 'error' : t.type || 'info',
            message: t.message,
            title: t.title,
            duration: t.duration,
            timestamp: new Date().toISOString()
          });
        }
      });

      if (newItems.length === 0) return prev;
      return [...newItems, ...prev].slice(0, 4);
    });
  }, [toasts]);

  if (items.length === 0) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label="System Notifications"
      className="fixed inset-x-3 top-[calc(env(safe-area-inset-top)+4.5rem)] z-[999999] pointer-events-none mx-auto flex max-h-[calc(100dvh-6rem)] w-auto max-w-[420px] flex-col gap-2.5 overflow-y-auto pb-2 sm:inset-x-auto sm:right-6 sm:top-20 sm:mx-0 sm:w-[420px] sm:gap-3"
    >
      {items.map(item => (
        <div
          key={item.id}
          onPointerDown={(e) => {
            if (e.button !== 0 && e.pointerType === 'mouse') return;
            dragRef.current = {
              id: item.id,
              startX: e.clientX,
              lastX: e.clientX,
              el: e.currentTarget
            };
            e.currentTarget.style.transition = 'none';
          }}
          onPointerMove={(e) => {
            const drag = dragRef.current;
            if (!drag || drag.id !== item.id) return;
            drag.lastX = e.clientX;
            const dx = Math.max(0, e.clientX - drag.startX);
            if (dx > 4) {
              drag.el.style.transform = `translate3d(${dx}px, 0, 0)`;
              drag.el.style.opacity = String(Math.max(0.2, 1 - dx / 220));
            }
          }}
          onPointerUp={() => {
            const drag = dragRef.current;
            if (!drag || drag.id !== item.id) return;
            const dx = drag.lastX - drag.startX;
            dragRef.current = null;
            if (dx > 90) {
              handleDismiss(item.id);
              return;
            }
            drag.el.style.transition = 'transform 180ms ease-out, opacity 180ms ease-out';
            drag.el.style.transform = '';
            drag.el.style.opacity = '';
          }}
          onPointerCancel={() => {
            const drag = dragRef.current;
            if (!drag || drag.id !== item.id) return;
            dragRef.current = null;
            drag.el.style.transition = 'transform 180ms ease-out, opacity 180ms ease-out';
            drag.el.style.transform = '';
            drag.el.style.opacity = '';
          }}
          className="w-full touch-pan-y motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-right-6 duration-200"
        >
          <NotificationCard item={item} onDismiss={handleDismiss} />
        </div>
      ))}
    </div>
  );
};
