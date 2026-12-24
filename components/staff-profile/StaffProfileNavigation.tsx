import type { KeyboardEvent } from 'react';
import { LayoutDashboard, Trophy, ClipboardList, CalendarDays, FileText, Wallet, Settings } from 'lucide-react';

export const PROFILE_TABS = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'tasks', label: 'Tasks', icon: ClipboardList },
    { id: 'timeoff', label: 'Leave', icon: CalendarDays },
    { id: 'docs', label: 'Documents', icon: FileText },
    { id: 'payroll', label: 'Payroll', icon: Wallet },
    { id: 'gamification', label: 'Points', icon: Trophy },
    { id: 'settings', label: 'Settings', icon: Settings }
];

interface StaffProfileNavigationProps {
    idPrefix: string;
    activeProfileTab: string;
    setActiveProfileTab: (id: string) => void;
    canViewPayroll: boolean;
    canViewDocuments: boolean;
    canViewPoints: boolean;
}

export default function StaffProfileNavigation({
    idPrefix, activeProfileTab, setActiveProfileTab, canViewPayroll, canViewDocuments, canViewPoints
}: StaffProfileNavigationProps) {
    const tabs = PROFILE_TABS.filter(tab =>
        (tab.id !== 'payroll' || canViewPayroll) &&
        (tab.id !== 'docs' || canViewDocuments) &&
        (tab.id !== 'gamification' || canViewPoints)
    );

    const handleKeys = (event: KeyboardEvent<HTMLDivElement>) => {
        const index = tabs.findIndex(tab => tab.id === activeProfileTab);
        let next: number;
        switch (event.key) {
            case 'ArrowRight': next = (index + 1) % tabs.length; break;
            case 'ArrowLeft': next = (index - 1 + tabs.length) % tabs.length; break;
            case 'Home': next = 0; break;
            case 'End': next = tabs.length - 1; break;
            default: return;
        }
        event.preventDefault();
        const tab = tabs[next];
        setActiveProfileTab(tab.id);
        event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
    };

    return (
        <div className="overflow-x-auto overscroll-x-contain border-b border-[var(--theme-border)]">
            <div role="tablist" aria-label="Profile sections" onKeyDown={handleKeys} className="grid grid-cols-3 gap-1 px-1 min-[360px]:grid-cols-4 sm:flex sm:w-max sm:min-w-full">
                {tabs.map(tab => {
                    const selected = activeProfileTab === tab.id;
                    return (
                        <button
                            key={tab.id}
                            id={`${idPrefix}-${tab.id}`}
                            type="button"
                            role="tab"
                            aria-selected={selected}
                            aria-controls={`${idPrefix}-panel`}
                            tabIndex={selected ? 0 : -1}
                            onClick={() => setActiveProfileTab(tab.id)}
                            className={`inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-t-lg border-b-2 px-1 text-[13px] font-medium sm:justify-start sm:px-3.5 sm:text-sm hover:bg-[var(--theme-bg-subtle)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--theme-accent)] ${selected
                                ? 'border-[var(--theme-accent)] bg-[var(--theme-bg-subtle)] font-semibold text-[var(--theme-text-primary)]'
                                : 'border-transparent text-[var(--theme-text-secondary)]'}`}
                        >
                            <tab.icon size={16} className="hidden sm:block" aria-hidden="true" />
                            {tab.label}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}
