import React from 'react';
import { useStore } from '../contexts/CentralStore';
import { WifiOff, ServerOff } from 'lucide-react';

/**
 * Network Status Indicator
 * Shows when the app is offline
 */
export default function NetworkStatusIndicator() {
    const { isOnline, isServerDown } = useStore();

    if (isOnline && !isServerDown) return null;

    return (
        <div style={{ paddingTop: 'max(0.5rem, env(safe-area-inset-top, 0px))' }} className={`fixed top-0 left-0 right-0 z-[100] ${isServerDown ? 'bg-[var(--theme-status-warning-bg)]' : 'bg-[var(--theme-status-danger-bg)]'} text-[var(--theme-text-primary)] px-4 pb-2 text-center text-xs font-bold flex items-center justify-center gap-2 sm:gap-3 backdrop-blur-md shadow-lg border-b border-[color-mix(in_srgb,var(--theme-border)_20%,transparent)] animate-pulse`}>
            {isServerDown ? (
                <>
                    <ServerOff size={14} className="animate-spin-slow" />
                    <span className="tracking-widest uppercase">Central Intelligence Link Lost - Attempting Reconnection...</span>
                </>
            ) : (
                <>
                    <WifiOff size={14} />
                    <span className="tracking-widest uppercase">Network Disconnected - Check your internet connection</span>
                </>
            )}
        </div>
    );
}
