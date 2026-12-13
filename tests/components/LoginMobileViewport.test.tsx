// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import LoginPage from '../../components/LoginPage';

vi.mock('../../contexts/CentralStore', () => ({
    useStore: () => ({
        login: vi.fn().mockResolvedValue(true),
        theme: 'light',
        themePreference: 'light',
        setThemePreference: vi.fn(),
        toggleTheme: vi.fn(),
    }),
}));

vi.mock('../../contexts/DataContext', () => ({
    useData: () => ({ settings: {} }),
}));

vi.mock('../../hooks/useStagingQuickLogin', () => ({
    useStagingAccounts: () => ({ data: [] }),
    useStagingQuickLogin: () => ({ mutateAsync: vi.fn() }),
    useStagingDevicePairing: () => ({
        status: { data: { paired: false }, isError: false },
        code: { mutate: vi.fn(), isPending: false },
        pair: { mutate: vi.fn(), isPending: false },
    }),
}));

vi.mock('../../utils/stagingQuickLogin', () => ({
    checkIsLocalhost: () => false,
    isStagingQuickLoginAvailable: () => false,
}));

describe('LoginPage mobile viewport stability', () => {
    afterEach(() => {
        cleanup();
    });

    it('locks outer container to 100dvh with overscroll-contain and sets autocomplete/accessible toggle', () => {
        const { container } = render(<LoginPage />);
        const outer = container.firstElementChild as HTMLElement;

        expect(outer.className).toContain('h-[100dvh]');
        expect(outer.className).toContain('overscroll-contain');
        expect(outer.className).not.toContain('min-h-screen');

        const emailInput = screen.getByPlaceholderText('name@company.com') as HTMLInputElement;
        const passwordInput = screen.getByPlaceholderText('••••••••') as HTMLInputElement;
        expect(emailInput.getAttribute('autocomplete')).toBe('username');
        expect(emailInput.getAttribute('inputmode')).toBe('email');
        expect(passwordInput.getAttribute('autocomplete')).toBe('current-password');

        const toggleBtn = screen.getByRole('button', { name: 'Show password' });
        expect(passwordInput.type).toBe('password');
        fireEvent.click(toggleBtn);
        expect(passwordInput.type).toBe('text');
        expect(screen.getByRole('button', { name: 'Hide password' })).toBeTruthy();

        // Staging quick login panels are not mounted in production mode
        expect(container.querySelector('.lg\\:hidden')).toBeNull();
    });
});
