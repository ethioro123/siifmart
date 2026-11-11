import React from 'react';
import { Package, ChevronRight, X } from 'lucide-react';
import { WMSJob, Site } from '../../../types';

interface ScannerJobListProps {
    myScannerJobs: WMSJob[];
    sites: Site[];
    formatJobId: (job: WMSJob) => string;
    setSelectedJob: (job: WMSJob | null) => void;
    setScannerStep: (step: 'NAV' | 'SCAN' | 'CONFIRM') => void;
    setIsScannerMode: (isOpen: boolean) => void;
    t: (key: string) => string;
}

export const ScannerJobList: React.FC<ScannerJobListProps> = ({
    myScannerJobs,
    sites,
    formatJobId,
    setSelectedJob,
    setScannerStep,
    setIsScannerMode,
    t
}) => {
    return (
        <div className="fixed inset-0 z-[150] bg-[var(--theme-bg-app)] flex flex-col">
            <div className="p-4 bg-[var(--theme-bg-panel)] border-b border-[var(--theme-border-subtle)] flex justify-between items-center gap-2 min-w-0">
                <h2 className="min-w-0 text-lg font-semibold text-[var(--theme-text-primary)] break-words">{t('warehouse.selectJob')}</h2>
                <button
                    onClick={() => setIsScannerMode(false)}
                    aria-label={t('warehouse.dismiss')}
                    className="ui-action ui-action--ghost min-h-11 min-w-11 touch-manipulation"
                >
                    <X size={20} />
                </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {myScannerJobs.length === 0 ? (
                    <div className="text-center text-[var(--theme-text-muted)] mt-20">
                        <Package size={48} className="mx-auto mb-4 opacity-50 text-[var(--theme-accent)]" />
                        <p className="text-sm font-medium">{t('warehouse.noJobsAvailable')}</p>
                    </div>
                ) : (
                    myScannerJobs.map((job: any) => (
                        <button
                            key={job.id}
                            type="button"
                            onClick={() => {
                                setSelectedJob(job);
                                setScannerStep('NAV');
                            }}
                            className="ui-card w-full min-w-0 text-left p-4 hover:bg-[var(--theme-bg-card-hover)] cursor-pointer group transition-colors touch-manipulation focus-visible:outline-2 focus-visible:outline-[var(--theme-accent)]"
                        >
                            <div className="flex justify-between items-start gap-2 mb-2 min-w-0">
                                <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                                        <span className="px-2 py-0.5 rounded-md bg-[var(--theme-accent-subtle)] text-[var(--theme-accent)] border border-[var(--theme-accent-subtle-border)] font-semibold text-[11px] uppercase">
                                            {job.type}
                                        </span>
                                        <span className="min-w-0 break-all text-[var(--theme-text-primary)] font-mono tabular-nums font-bold text-base">{formatJobId(job)}</span>
                                    </div>
                                    <p className="text-sm text-[var(--theme-text-secondary)] mt-1 break-words">{job.assignedTo ? t('warehouse.scannerAssignedTo').replace('{name}', job.assignedTo) : t('warehouse.scannerUnassigned')}</p>
                                </div>
                                <div className="min-w-0 max-w-[38%] text-right break-words">
                                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${job.priority === 'High' || job.priority === 'Critical' ? 'bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)] border-[var(--theme-status-danger-border)]' : 'bg-[var(--theme-accent-subtle)] text-[var(--theme-accent)] border-[var(--theme-accent-subtle-border)]'} `}>
                                        {job.priority}
                                    </span>
                                    <div className="mt-2 text-[var(--theme-text-muted)] text-xs font-mono tabular-nums">
                                        {t('warehouse.scannerItemsCount').replace('{count}', String(job.items || job.lineItems?.length || 0))}
                                    </div>
                                </div>
                            </div>
                            <div className="mt-2 pt-2 border-t border-[var(--theme-border)] flex justify-between items-center gap-2 min-w-0">
                                <span className="min-w-0 break-words text-sm text-[var(--theme-text-secondary)]">{job.sourceSiteId ? t('warehouse.scannerFrom').replace('{site}', sites.find(s => s.id === job.sourceSiteId)?.name || job.sourceSiteId) : ''}</span>
                                <ChevronRight size={16} className="shrink-0 text-[var(--theme-text-muted)] group-hover:text-[var(--theme-accent)] transition-colors" />
                            </div>
                        </button>
                    ))
                )}
            </div>
        </div>
    );
};
