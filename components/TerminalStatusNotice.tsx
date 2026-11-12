import React from 'react';
import { ShieldAlert, AlertTriangle } from 'lucide-react';
import { APP_VERSION } from '../lib/app-version';
import { useTerminalTelemetry } from '../hooks/useTerminalTelemetry';

export const TerminalStatusNotice: React.FC = () => {
    const { terminal, policy, isRevoked, isDraining, isUnsupportedVersion } = useTerminalTelemetry();

    if (!isRevoked && !isUnsupportedVersion && !isDraining) {
        return null;
    }

    if (isRevoked) {
        return (
            <div
                role="alert"
                className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-700 dark:text-red-300 flex items-start gap-2.5"
            >
                <ShieldAlert size={16} className="shrink-0 mt-0.5 text-red-500" />
                <div className="space-y-0.5">
                    <p className="font-semibold">
                        Terminal access revoked ({terminal?.terminalKey})
                    </p>
                    <p className="text-[11px] opacity-90">
                        This terminal is marked revoked in {terminal?.countryCode} release control. Contact HQ IT support before processing transactions.
                    </p>
                </div>
            </div>
        );
    }

    if (isUnsupportedVersion && policy) {
        return (
            <div
                role="alert"
                className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2.5"
            >
                <AlertTriangle size={16} className="shrink-0 mt-0.5 text-amber-500" />
                <div className="space-y-0.5">
                    <p className="font-semibold">
                        Client version v{APP_VERSION} is below minimum supported version v{policy.minSupportedVersion}
                    </p>
                    <p className="text-[11px] opacity-90">
                        Release channel {policy.releaseChannel} targets v{policy.targetVersion}. Apply the latest update when idle.
                    </p>
                </div>
            </div>
        );
    }

    return (
        <div
            role="status"
            className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)] px-4 py-2.5 text-xs text-[var(--theme-text-secondary)] flex items-center gap-2"
        >
            <AlertTriangle size={15} className="shrink-0 text-amber-500" />
            <span>
                Terminal {terminal?.terminalKey} is in draining mode pending update or reassignment.
            </span>
        </div>
    );
};
