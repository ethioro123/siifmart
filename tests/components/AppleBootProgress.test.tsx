// @vitest-environment jsdom
import React from 'react';
import { cleanup, render, screen, act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AppleBootProgress from '../../components/AppleBootProgress';

describe('AppleBootProgress', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('renders with accessible progressbar semantics', () => {
    render(<AppleBootProgress isReady={false} />);
    const bar = screen.getByRole('progressbar', { name: /loading application/i });
    expect(bar).toBeTruthy();
    expect(bar.getAttribute('aria-valuemin')).toBe('0');
    expect(bar.getAttribute('aria-valuemax')).toBe('100');
  });

  it('completes as soon as readiness changes without an animation delay', async () => {
    const onComplete = vi.fn();
    const { rerender } = render(<AppleBootProgress isReady={false} onComplete={onComplete} />);

    // Advance 10 frames while not ready
    act(() => {
      for (let i = 0; i < 10; i++) {
        vi.advanceTimersByTime(20);
      }
    });

    expect(onComplete).not.toHaveBeenCalled();

    // Signal ready
    rerender(<AppleBootProgress isReady={true} onComplete={onComplete} />);
    expect(onComplete).toHaveBeenCalledTimes(1);

    // Advance frames to reach 100% and then fire completion timer
    act(() => {
      for (let i = 0; i < 40; i++) {
        vi.advanceTimersByTime(25);
      }
    });

    expect(onComplete).toHaveBeenCalled();
  });

  it('never bypasses readiness after a timeout', () => {
    const onComplete = vi.fn();
    render(<AppleBootProgress isReady={false} onComplete={onComplete} />);
    act(() => { vi.advanceTimersByTime(30_000); });
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('freezes animation and does not complete when error is present', () => {
    const onComplete = vi.fn();
    render(<AppleBootProgress isReady={false} hasError={true} onComplete={onComplete} />);

    act(() => {
      vi.advanceTimersByTime(1000);
    });

    expect(onComplete).not.toHaveBeenCalled();
  });

  it('respects prefers-reduced-motion', () => {
    const onComplete = vi.fn();
    const originalMatchMedia = window.matchMedia;

    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    render(<AppleBootProgress isReady={true} onComplete={onComplete} />);

    expect(onComplete).toHaveBeenCalled();

    window.matchMedia = originalMatchMedia;
  });
});
