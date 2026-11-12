import React from 'react';
import { ArrowLeft } from 'lucide-react';
import type { Region } from '../../types';

interface RegionalAuditLensBannerProps {
  isAuditInspection: boolean;
  sovereignRegions: Region[];
  regionCode: string;
  regionName: string;
  navigate: (path: string) => void;
}

export function RegionalAuditLensBanner({
  isAuditInspection,
  sovereignRegions,
  regionCode,
  regionName,
  navigate,
}: RegionalAuditLensBannerProps) {
  if (!isAuditInspection) return null;

  return (
    <div className="ui-panel flex min-w-0 flex-col items-start justify-between gap-3 p-4 sm:flex-row sm:items-center">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="text-sm font-medium text-[var(--theme-text-primary)]">
          Corporate HQ Audit Lens:
        </span>
        {sovereignRegions.length > 1 ? (
          <select
            value={regionCode}
            onChange={(e) => navigate(`/regional-ops?regionCode=${e.target.value}`)}
            aria-label="Select Region to Audit"
            className="ui-input max-w-full"
          >
            {sovereignRegions.map(r => (
              <option key={r.code} value={r.code}>
                {r.name} ({r.code})
              </option>
            ))}
          </select>
        ) : (
          <strong className="text-sm text-[var(--theme-text-primary)]">{regionName}</strong>
        )}
      </div>
      <button
        type="button"
        onClick={() => navigate('/admin')}
        className="ui-action ui-action--secondary"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Return to Central Operations</span>
      </button>
    </div>
  );
}
