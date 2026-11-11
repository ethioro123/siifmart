import React from 'react';
import { Monitor, Sun, Moon } from 'lucide-react';
import { useStore } from '../contexts/CentralStore';
import type { ThemePreference } from '../hooks/useTheme';

export function ThemeSelector({ className = '', variant = 'icon' }: { className?: string; variant?: 'select' | 'menu' | 'icon' }) {
    const { themePreference, setThemePreference, theme, toggleTheme } = useStore();

    if (variant === 'icon') {
        const isDark = (theme || themePreference === 'dark') === 'dark';
        return (
            <button
                type="button"
                onClick={toggleTheme}
                aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                className={`ui-action ui-action--secondary min-w-11 p-2 cursor-pointer touch-manipulation ${className}`}
            >
                {isDark ? (
                    <Sun size={18} aria-hidden="true" className="transition-transform duration-200" />
                ) : (
                    <Moon size={18} aria-hidden="true" className="transition-transform duration-200" />
                )}
            </button>
        );
    }

    if (variant === 'menu') {
        const options = [
            { value: 'system', label: 'Device', Icon: Monitor },
            { value: 'light', label: 'Light', Icon: Sun },
            { value: 'dark', label: 'Dark', Icon: Moon }
        ] as const;
        return (
            <fieldset className={`min-w-0 px-1 py-2 ${className}`} onClick={event => event.stopPropagation()}>
                <legend className="px-1 text-xs font-semibold text-[var(--theme-text-secondary)]">Appearance</legend>
                <div className="ui-segmented mt-1 grid grid-cols-3">
                    {options.map(({ value, label, Icon }) => (
                        <button key={value} type="button" aria-pressed={themePreference === value}
                            aria-label={value === 'system' ? 'Use device setting' : `${label} mode`}
                            onClick={() => setThemePreference(value)}
                            className="ui-segment min-w-0 px-2 text-xs cursor-pointer">
                            <Icon size={15} aria-hidden="true" className="shrink-0" />
                            <span>{label}</span>
                        </button>
                    ))}
                </div>
            </fieldset>
        );
    }
    return (
        <select
            aria-label="Appearance"
            value={themePreference}
            onChange={event => setThemePreference(event.target.value as ThemePreference)}
            className={`ui-input cursor-pointer ${className}`}
        >
            <option value="system">Use device setting</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
        </select>
    );
}
