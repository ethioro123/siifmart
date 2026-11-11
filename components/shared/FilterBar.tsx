import React from 'react';
import { Search, X } from 'lucide-react';

interface FilterBarProps {
    searchValue?: string;
    onSearchChange?: (value: string) => void;
    searchPlaceholder?: string;
    filters?: React.ReactNode;
    actions?: React.ReactNode;
    resultCount?: number;
    onClearFilters?: () => void;
    showClearButton?: boolean;
}

export default function FilterBar({
    searchValue,
    onSearchChange,
    searchPlaceholder = 'Search...',
    filters,
    actions,
    resultCount,
    onClearFilters,
    showClearButton = false
}: FilterBarProps) {
    return (
        <div className="ui-card p-4 space-y-3 shadow-sm">
            {/* Search Bar */}
            <div className="flex items-center gap-3">
                {onSearchChange && (
                    <div className="ui-input flex min-w-0 flex-1 items-center px-4">
                        <Search className="w-4 h-4 text-[var(--theme-text-muted)]" />
                        <input
                            type="text"
                            placeholder={searchPlaceholder}
                            className="bg-transparent border-none ml-3 flex-1 text-[var(--theme-text-primary)] outline-none placeholder-[var(--theme-text-muted)] text-sm"
                            value={searchValue}
                            onChange={(e) => onSearchChange(e.target.value)}
                        />
                        {searchValue && (
                            <button
                                onClick={() => onSearchChange('')}
                                className="flex min-h-11 min-w-11 items-center justify-center text-[var(--theme-text-muted)] transition-colors hover:text-[var(--theme-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]"
                                aria-label="Clear search"
                            >
                                <X size={16} />
                            </button>
                        )}
                    </div>
                )}
                {resultCount !== undefined && (
                    <div className="text-xs text-[var(--theme-text-secondary)] font-mono whitespace-nowrap">
                        {resultCount} {resultCount === 1 ? 'item' : 'items'}
                    </div>
                )}
                {actions && <div className="flex gap-2">{actions}</div>}
            </div>

            {/* Filters Row */}
            {filters && (
                <div className="flex items-center gap-3 flex-wrap">
                    <span className="text-xs text-[var(--theme-text-secondary)] font-semibold uppercase tracking-wider">Filters:</span>
                    {filters}
                    {showClearButton && onClearFilters && (
                        <button
                            onClick={onClearFilters}
                            className="text-xs text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] underline transition-colors cursor-pointer"
                        >
                            Clear All
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}
