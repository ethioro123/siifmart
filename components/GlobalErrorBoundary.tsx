import React from 'react';
import { ErrorBoundary, FallbackProps } from 'react-error-boundary';

function ErrorFallback({ error, resetErrorBoundary }: FallbackProps) {
    return (
        <div className="min-h-screen bg-[var(--theme-bg-app)] flex flex-col items-center justify-center p-6 text-center">
            <div className="w-full max-w-lg rounded-3xl border border-[var(--theme-status-danger-border)] bg-[var(--theme-bg-panel)] p-6 sm:p-8">
                <div className="w-16 h-16 bg-[var(--theme-status-danger-bg)] rounded-full flex items-center justify-center mx-auto mb-6">
                    <svg className="w-8 h-8 text-[var(--theme-status-danger-text)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                    </svg>
                </div>
                <h2 className="mb-4 text-2xl font-semibold text-[var(--theme-text-primary)]">
                    Something went wrong
                </h2>
                <p className="mb-6 break-words rounded-xl bg-[var(--theme-bg-subtle)] p-4 text-sm text-[var(--theme-text-secondary)]">
                    {(error as any).message || 'Unknown system anomaly detected.'}
                </p>
                <button
                    onClick={resetErrorBoundary}
                    className="min-h-11 w-full rounded-xl bg-[var(--theme-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--theme-primary-text)] transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]"
                >
                    Try again
                </button>
            </div>
        </div>
    );
}

export function GlobalErrorBoundary({ children }: { children: React.ReactNode }) {
    return (
        <ErrorBoundary
            FallbackComponent={ErrorFallback}
            onReset={() => {
                // Optional: clear caches or local storage here
                window.location.href = '/';
            }}
        >
            {children}
        </ErrorBoundary>
    );
}
