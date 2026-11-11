import React, { useState } from 'react';

interface Tab {
    id: string;
    label: string;
    icon?: React.ReactNode;
    badge?: number | string;
    disabled?: boolean;
}

interface TabSystemProps {
    tabs: Tab[];
    activeTab: string;
    onChange: (tabId: string) => void;
    className?: string;
}

export default function TabSystem({ tabs, activeTab, onChange, className = '' }: TabSystemProps) {
    return (
        <div className={`ui-segmented ${className}`}>
            {tabs.map((tab) => (
                <button
                    key={tab.id}
                    type="button"
                    onClick={() => !tab.disabled && onChange(tab.id)}
                    disabled={tab.disabled}
                    aria-pressed={activeTab === tab.id}
                    className="ui-segment flex-1 cursor-pointer"
                >
                    {tab.icon && <span className="text-base">{tab.icon}</span>}
                    <span>{tab.label}</span>
                    {tab.badge !== undefined && (
                        <span className="rounded-full bg-[var(--theme-bg-subtle)] px-2 py-0.5 text-xs font-semibold tabular-nums text-[var(--theme-text-primary)]">
                            {tab.badge}
                        </span>
                    )}
                </button>
            ))}
        </div>
    );
}
