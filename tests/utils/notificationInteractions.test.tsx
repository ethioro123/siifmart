// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NotificationCard } from '../../components/notifications/NotificationCard';
import { NotificationContainer } from '../../components/notifications/NotificationContainer';
import { notificationBus } from '../../services/notification-bus';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Action feedback', () => {
  it('keeps the countdown paused while keyboard focus remains inside a hovered card', () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();
    const { container } = render(<NotificationCard
      item={{ id: 'one', type: 'warning', message: 'Check counted stock', duration: 1000, timestamp: new Date().toISOString() }}
      onDismiss={onDismiss}
    />);
    const card = container.firstElementChild!;
    const close = screen.getByRole('button', { name: 'Dismiss notification' });
    act(() => vi.advanceTimersByTime(250));
    fireEvent.mouseEnter(card);
    fireEvent.focus(close);
    fireEvent.mouseLeave(card);
    act(() => vi.advanceTimersByTime(1500));
    expect(onDismiss).not.toHaveBeenCalled();

    fireEvent.blur(close);
    act(() => vi.advanceTimersByTime(749));
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(onDismiss).toHaveBeenCalledWith('one');
  });

  it('shows an error even if recent routine feedback used the same message', () => {
    render(<NotificationContainer />);
    act(() => {
      notificationBus.showInfo('Inventory update');
      notificationBus.showError('Inventory update');
    });
    expect(screen.getByRole('alert').textContent).toContain('Inventory update');
  });

  it('keeps a visible error when several routine confirmations follow', () => {
    render(<NotificationContainer />);
    act(() => {
      notificationBus.showError('Delivery could not be recorded');
      for (let index = 1; index <= 4; index++) notificationBus.showSuccess(`Saved line ${index}`);
    });
    expect(screen.getByRole('alert').textContent).toContain('Delivery could not be recorded');
    expect(screen.getAllByRole('status')).toHaveLength(3);
  });

  it('groups exact repeats and clears all popups on a scope reset', () => {
    render(<NotificationContainer />);
    act(() => {
      notificationBus.showSuccess('Receipt saved');
      notificationBus.showSuccess('Receipt saved');
      notificationBus.showSuccess('Receipt saved', { title: 'Different receipt' });
    });
    expect(screen.getAllByRole('status')).toHaveLength(2);
    expect(screen.getByText('Occurrences').parentElement?.textContent).toBe('Occurrences 2');

    act(() => notificationBus.clear());
    expect(screen.queryAllByRole('status')).toHaveLength(0);
  });

  it('keeps expanded details available after focus leaves the card', () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();
    render(<NotificationCard
      item={{
        id: 'one', type: 'error', message: 'Receipt unavailable', duration: 1000,
        details: 'Reference 123', timestamp: new Date().toISOString(),
      }}
      onDismiss={onDismiss}
    />);
    fireEvent.click(screen.getByRole('button', { name: 'Show technical details' }));
    act(() => vi.advanceTimersByTime(3000));
    expect(onDismiss).not.toHaveBeenCalled();
    expect(screen.getByText('Reference 123').closest('pre')?.hidden).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Hide technical details' }));
    act(() => vi.advanceTimersByTime(1000));
    expect(onDismiss).toHaveBeenCalledWith('one');
  });

});
