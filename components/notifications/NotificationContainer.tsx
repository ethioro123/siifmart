import React, { useLayoutEffect, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Haptics, NotificationType } from '@capacitor/haptics';
import { useLanguage } from '../../contexts/LanguageContext';
import { notificationBus, type NotificationToastItem } from '../../services/notification-bus';
import { notificationFeedback } from '../../utils/translations/notificationFeedback';
import { NotificationCard } from './NotificationCard';

interface VisibleNotification {
  item: NotificationToastItem;
  count: number;
  lastSeen: number;
}

const MAX_VISIBLE = 4;
const priorities = { info: 0, success: 0, warning: 1, alert: 2, error: 2 };

function addNotification(visible: VisibleNotification[], item: NotificationToastItem, receivedAt: number) {
  const match = visible.find(entry => entry.item.id === item.id || (
    receivedAt - entry.lastSeen < 3000 &&
    entry.item.type === item.type && entry.item.message === item.message &&
    entry.item.title === item.title && entry.item.tip === item.tip && entry.item.details === item.details
  ));
  if (match) {
    return visible.map(entry => entry === match
      ? { item: { ...item, id: entry.item.id }, count: entry.count + 1, lastSeen: receivedAt }
      : entry);
  }

  const next = { item, count: 1, lastSeen: receivedAt };
  if (visible.length < MAX_VISIBLE) return [...visible, next];

  const leastUrgent = Math.min(...visible.map(entry => priorities[entry.item.type]));
  if (priorities[item.type] < leastUrgent) return visible;
  const replace = visible.findIndex(entry => priorities[entry.item.type] === leastUrgent);
  return [...visible.filter((_, index) => index !== replace), next];
}

export function NotificationContainer() {
  const [visible, setVisible] = useState<VisibleNotification[]>([]);
  const { language } = useLanguage();

  useLayoutEffect(() => {
    const unsubscribe = notificationBus.subscribe(item => {
      const receivedAt = Date.now();
      setVisible(previous => addNotification(previous, item, receivedAt));
    });
    const unsubscribeClear = notificationBus.subscribeClear(() => setVisible([]));
    return () => {
      unsubscribe();
      unsubscribeClear();
    };
  }, []);

  const previousUrgent = useRef(new Set<string>());
  useEffect(() => {
    const urgent = visible.filter(entry => priorities[entry.item.type] === 2).map(entry => entry.item.id);
    const hasNewUrgent = urgent.some(id => !previousUrgent.current.has(id));
    previousUrgent.current = new Set(urgent);
    if (hasNewUrgent && Capacitor.isNativePlatform()) {
      void Haptics.notification({ type: NotificationType.Error }).catch(() => {});
    }
  }, [visible]);

  function dismiss(id: string) {
    setVisible(previous => previous.filter(entry => entry.item.id !== id));
  }

  if (visible.length === 0) return null;

  return (
    <section
      aria-label={notificationFeedback.region[language]}
      className="pointer-events-none fixed inset-x-3 top-[calc(env(safe-area-inset-top,0px)+4.5rem)] z-[999999] mx-auto flex max-h-[calc(100dvh-6rem)] max-w-[400px] flex-col gap-2 overflow-auto px-1 pb-3 pt-1 sm:left-auto sm:right-5 sm:top-20 sm:mx-0 sm:w-[400px]"
    >
      {visible.map(({ item, count }) => (
        <div key={item.id} className="shrink-0 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-right-3 motion-safe:duration-200">
          <NotificationCard item={item} count={count} onDismiss={dismiss} />
        </div>
      ))}
    </section>
  );
}
