import React from 'react';
import { ListFilter, ChevronDown, CheckCircle } from 'lucide-react';

export const isUUID = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id.trim());

export const MetricBadge = ({ label, value, color }: { label: string, value: string | number, color: string }) => (
    <div className={`flex flex-col px-4 py-2 rounded-xl border ${color} bg-opacity-10`}>
        <span className="text-[11px] uppercase font-semibold opacity-80">{label}</span>
        <span className="text-base font-mono tabular-nums font-bold">{value}</span>
    </div>
);

export const SortDropdown = <T extends string>({
    options,
    value,
    onChange,
    isOpen,
    setIsOpen,
    label
}: {
    options: { id: T, label: string, icon?: React.ReactNode }[],
    value: T,
    onChange: (val: T) => void,
    isOpen: boolean,
    setIsOpen: (val: boolean) => void,
    label: string
}) => (
    <div className="relative min-w-0 max-w-full">
        <button
            type="button"
            onClick={() => setIsOpen(!isOpen)}
            aria-expanded={isOpen}
            className="ui-action ui-action--secondary min-w-0 max-w-full min-h-11 justify-between text-sm touch-manipulation"
        >
            <ListFilter size={16} className="shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words text-left">{label}: {options.find(o => o.id === value)?.label || value}</span>
            <ChevronDown size={16} className={`shrink-0 transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>

        {isOpen && (
            <>
                <div className="fixed inset-0 z-[50]" onClick={() => setIsOpen(false)} />
                <div className="absolute top-full right-0 mt-2 w-56 max-w-[calc(100vw-2rem)] ui-popover p-2 shadow-sm z-[51]">
                    {options.map(option => (
                        <button
                            key={option.id}
                            type="button"
                            aria-pressed={value === option.id}
                            onClick={() => {
                                onChange(option.id);
                                setIsOpen(false);
                            }}
                            className={`w-full min-w-0 text-left px-3 py-2 rounded-lg text-sm font-medium transition-colors flex items-center justify-between gap-2 min-h-11 touch-manipulation ${value === option.id
                                ? 'bg-[var(--theme-pill-bg)] text-[var(--theme-pill-text)]'
                                : 'text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-subtle)] hover:text-[var(--theme-text-primary)]'
                                }`}
                        >
                            <div className="flex min-w-0 items-center gap-2 break-words">
                                {option.icon}
                                {option.label}
                            </div>
                            {value === option.id && <CheckCircle size={14} strokeWidth={2.5} />}
                        </button>
                    ))}
                </div>
            </>
        )}
    </div>
);
