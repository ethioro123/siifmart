import React from 'react';
import { ListFilter, ChevronDown } from 'lucide-react';

interface SortDropdownProps<T extends string> {
    options: { id: T; label: string; icon?: React.ReactNode }[];
    value: T;
    onChange: (val: T) => void;
    isOpen: boolean;
    setIsOpen: (val: boolean) => void;
    label?: string;
}

const SortDropdown = <T extends string>({
    options,
    value,
    onChange,
    isOpen,
    setIsOpen,
    label = "Sort"
}: SortDropdownProps<T>) => (
    <div className="relative">
        <button
            type="button"
            onClick={() => setIsOpen(!isOpen)}
            aria-expanded={isOpen}
            className="ui-action ui-action--secondary whitespace-nowrap"
        >
            <ListFilter size={14} className={value !== options[0].id ? 'text-[var(--theme-primary)]' : 'text-[var(--theme-text-muted)]'} />
            <span>{label}: {options.find(o => o.id === value)?.label || value}</span>
            <ChevronDown size={14} className={`transition-transform duration-200 text-[var(--theme-text-muted)] ${isOpen ? 'rotate-180' : ''}`} />
        </button>

        {isOpen && (
            <>
                <div className="fixed inset-0 z-[50]" onClick={() => setIsOpen(false)} />
                <div className="ui-popover absolute top-full right-0 z-[51] mt-2 w-48 p-1.5 animate-in fade-in slide-in-from-top-2 duration-150">
                    {options.map((option) => (
                        <button
                            key={option.id}
                            type="button"
                            aria-pressed={value === option.id}
                            onClick={() => {
                                onChange(option.id);
                                setIsOpen(false);
                            }}
                            className={`ui-segment w-full justify-start text-left mb-0.5 last:mb-0 cursor-pointer ${value === option.id ? 'bg-[var(--theme-bg-card)] text-[var(--theme-text-primary)] shadow-xs' : ''}`}
                        >
                            {option.icon}
                            {option.label}
                        </button>
                    ))}
                </div>
            </>
        )}
    </div>
);

export default SortDropdown;
