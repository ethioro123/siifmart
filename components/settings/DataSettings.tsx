import { csvRow, settingsSnapshot } from '../../utils/settingsExport';
import React, { useEffect, useRef, useState } from 'react';
import {
    Database, Download, RefreshCw, AlertTriangle, FileText, Trash2,
    ChevronDown, ShieldAlert, Archive
} from 'lucide-react';
import { useStore } from '../../contexts/CentralStore';
import { useData } from '../../contexts/DataContext';
import { generateQuarterlyReport } from '../../utils/reportGenerator';
import { logger } from '../../utils/logger';
import { archiveReportPeriod, readSettingsArchive, type ArchiveReportType } from '../../services/settings-archive.service';
import Modal from '../Modal';
import { countrySettings } from '../../utils/posSettings';
import { Country, getCountryProfile } from '../../utils/localization';
import { hasPermission } from '../../utils/permissions';

const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

function buildFiscalQuarterOptions(fiscalYearStart?: string) {
    const match = /^\d{4}-(0[1-9]|1[0-2])$/.exec(fiscalYearStart || '');
    const firstMonth = match ? Number(match[1]) - 1 : 0;
    const quarters = [0, 1, 2, 3].map(q => {
        const startIdx = (firstMonth + q * 3) % 12;
        const endIdx = (startIdx + 2) % 12;
        const value = `Q${q + 1}`;
        return { value, label: `${value} (${MONTH_ABBR[startIdx]}-${MONTH_ABBR[endIdx]})` };
    });
    return [...quarters, { value: 'Full Year', label: 'Full Year' }];
}

type CountryScopedRow = {
    country?: string | null;
    country_code?: string | null;
    siteId?: string | null;
    site_id?: string | null;
};

function triggerBlobDownload(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
}

export default function DataSettings() {
    const { showToast, user } = useStore();
    const { products, customers, settings, sites, effectiveCountry, activeSite } = useData();

    const activeCountry: Country = (effectiveCountry || settings?.country || 'ET') as Country;
    const countryProfile = getCountryProfile(activeCountry);

    // Archive State
    const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
    const [selectedPeriod, setSelectedPeriod] = useState('Full Year');
    const [selectedReportType, setSelectedReportType] = useState<ArchiveReportType>('Financials');
    const [isGenerating, setIsGenerating] = useState(false);
    const archiveRequest = useRef<AbortController | null>(null);
    useEffect(() => () => archiveRequest.current?.abort(), [activeCountry, activeSite?.id, user?.id]);
    const fiscalYearStart = countrySettings(settings, activeCountry).fiscalYearStart;
    const { start: periodStart, end: periodEnd } = archiveReportPeriod(
        selectedYear, selectedPeriod, fiscalYearStart,
    );
    const periodOptions = buildFiscalQuarterOptions(fiscalYearStart);
    const canViewCost = hasPermission(user?.role, 'VIEW_COST_PRICE');

    // Reset Confirmation Modal State
    const [isResetModalOpen, setIsResetModalOpen] = useState(false);
    const [confirmText, setConfirmText] = useState('');

    const countryReport = ['group_ceo', 'country_managing_director', 'country_finance_director'].includes(user?.role || '');
    const siteReport = user?.role === 'country_operations_director' && !!activeSite?.id;
    const canRetrieveReport = countryReport || (siteReport && selectedReportType !== 'Financials');

    const handleRetrieveReport = async () => {
        if (!canRetrieveReport || isGenerating) return;
        const request = new AbortController();
        archiveRequest.current = request;
        setIsGenerating(true);
        try {
            const reportMetrics = await readSettingsArchive(activeCountry, countryReport ? null : activeSite?.id ?? null,
                periodStart, periodEnd, selectedReportType, request.signal);
            if (request.signal.aborted) return;
            const scope = countryReport ? activeCountry : activeSite?.name;
            const label = `${periodStart} to before ${periodEnd} - ${scope}`;
            generateQuarterlyReport(reportMetrics, label, selectedReportType, countryProfile.currencyCode);
            showToast(`${selectedReportType} archive report generated for ${label}.`, 'success');
        } catch (error) {
            if (request.signal.aborted) return;
            logger.error('DataSettings', 'Archive request failed', error);
            showToast('Could not retrieve the archive report.', 'error');
        } finally {
            setIsGenerating(false);
        }
    };

    const handleCreateBackup = () => {
        try {
            const backupPayload = {
                timestamp: new Date().toISOString(),
                formatVersion: 1,
                generatedBy: user?.name || 'Admin',
                country: activeCountry,
                systemConfig: settingsSnapshot(settings, activeCountry),
                stats: {
                    totalProducts: (products || []).length,
                    totalCustomers: (customers || []).length,
                    totalSites: (sites || []).length
                }
            };

            const blob = new Blob([JSON.stringify(backupPayload, null, 2)], { type: 'application/json;charset=utf-8' });
            triggerBlobDownload(blob, `siifmart_${activeCountry.toLowerCase()}_backup_${new Date().toISOString().split('T')[0]}.json`);

            showToast('Snapshot download requested', 'info');
        } catch (e) {
            showToast('Failed to generate backup file', 'error');
        }
    };

    const handleExportProductsCSV = () => {
        const countrySiteIds = new Set(
            (sites || []).filter(s => (s.country || 'ET').toUpperCase() === activeCountry).map(s => s.id)
        );
        const productList = (products || []).filter(p => {
            const scoped = p as typeof p & CountryScopedRow;
            const pCountry = (scoped.country || scoped.country_code || '').toUpperCase();
            if (pCountry) return pCountry === activeCountry;
            const sid = scoped.siteId || scoped.site_id;
            return Boolean(sid && countrySiteIds.has(sid));
        });
        if (!productList.length) {
            showToast(`No loaded products for ${activeCountry} to export.`, 'info');
            return;
        }
        const header = canViewCost
            ? 'SKU,Name,Category,Price,CostPrice,Stock,Location,Status\n'
            : 'SKU,Name,Category,Price,Stock,Location,Status\n';
        const rows = productList.map(p =>
            csvRow(
                canViewCost
                    ? [p.sku, p.name, p.category, p.price, p.costPrice, p.stock, p.location, p.status]
                    : [p.sku, p.name, p.category, p.price, p.stock, p.location, p.status]
            )
        ).join('\n');
        const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8' });
        triggerBlobDownload(blob, `products_catalog_${activeCountry.toLowerCase()}_${new Date().toISOString().split('T')[0]}.csv`);
        showToast('Products catalog exported to CSV', 'success');
    };

    const handleExportCustomersCSV = () => {
        const customerList = (customers || []).filter(c => {
            const scoped = c as typeof c & CountryScopedRow;
            const cCountry = (scoped.country || scoped.country_code || '').toUpperCase();
            return cCountry ? cCountry === activeCountry : true;
        });
        if (!customerList.length) {
            showToast(`No loaded customers for ${activeCountry} to export.`, 'info');
            return;
        }
        const csvContent = 'Name,Phone,Email,LoyaltyPoints,TotalSpent\n'
            + customerList.map(c => csvRow([c.name, c.phone, c.email, c.loyaltyPoints, c.totalSpent])).join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
        triggerBlobDownload(blob, `customers_registry_${activeCountry.toLowerCase()}_${new Date().toISOString().split('T')[0]}.csv`);
        showToast('Customers registry exported to CSV', 'success');
    };

    const handleFactoryResetConfirm = () => {
        if (confirmText !== 'RESET-SIIFMART') {
            showToast('Confirmation phrase does not match', 'warning');
            return;
        }
        setIsResetModalOpen(false);
        setConfirmText('');
        showToast('Security Override: Factory reset blocked in production environment', 'info');
    };

    return (
        <div className="w-full max-w-full space-y-6 animate-in fade-in slide-in-from-right-4">
            {/* HEADER BANNER */}
            <div className="p-4 ui-card flex items-start gap-3 shadow-xs">
                <div className="w-9 h-9 rounded-xl bg-[var(--theme-accent)]/10 text-[var(--theme-accent)] flex items-center justify-center shrink-0">
                    <Database size={18} />
                </div>
                <div className="flex-1">
                    <div className="flex items-center gap-2">
                        <h4 className="text-[var(--theme-text-primary)] font-semibold text-sm">Data Management & Archive Center</h4>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--theme-accent)]/10 text-[var(--theme-accent)]">
                            {countryProfile.name} ({activeCountry})
                        </span>
                    </div>
                    <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
                        Retrieve period reports, export loaded records, and review saved country settings.
                    </p>
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

                {/* --- REPORTS ARCHIVE --- */}
                <div className="md:col-span-2 ui-card p-6 shadow-xs space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--theme-border)]">
                        <div>
                            <h3 className="text-sm font-semibold text-[var(--theme-text-primary)] flex items-center gap-2">
                                <Archive className="text-[var(--theme-accent)]" size={18} />
                                Period reports
                            </h3>
                            <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
                                Reports query historical records within your authorized scope. The fiscal year begins at the month saved in Finance Settings.
                            </p>
                        </div>

                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
                        {/* Year Selector */}
                        <div className="space-y-1.5">
                            <label className="text-[11px] text-[var(--theme-text-secondary)] font-semibold uppercase tracking-wider block">Fiscal Year</label>
                            <div className="relative">
                                <select
                                    value={selectedYear}
                                    onChange={(e) => setSelectedYear(parseInt(e.target.value))}
                                    className="w-full min-h-11 bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] rounded-xl px-3.5 py-2 text-xs text-[var(--theme-text-primary)] font-semibold appearance-none outline-none focus:ring-2 focus:ring-[var(--theme-accent)]/20 focus:border-[var(--theme-accent)] cursor-pointer transition-colors touch-manipulation"
                                    aria-label="Select Fiscal Year"
                                >
                                    {Array.from({ length: new Date().getFullYear() - 2019 }, (_, index) => 2020 + index).map(y => (
                                        <option key={y} value={y}>{y}</option>
                                    ))}
                                </select>
                                <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--theme-text-secondary)] pointer-events-none" size={14} />
                            </div>
                        </div>

                        {/* Period Selector */}
                        <div className="space-y-1.5">
                            <label className="text-[11px] text-[var(--theme-text-secondary)] font-semibold uppercase tracking-wider block">Reporting Period</label>
                            <div className="relative">
                                <select
                                    value={selectedPeriod}
                                    onChange={(e) => setSelectedPeriod(e.target.value)}
                                    className="w-full min-h-11 bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] rounded-xl px-3.5 py-2 text-xs text-[var(--theme-text-primary)] font-semibold appearance-none outline-none focus:ring-2 focus:ring-[var(--theme-accent)]/20 focus:border-[var(--theme-accent)] cursor-pointer transition-colors touch-manipulation"
                                    aria-label="Select Period"
                                >
                                    {periodOptions.map(opt => (
                                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                                    ))}
                                </select>
                                <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--theme-text-secondary)] pointer-events-none" size={14} />
                            </div>
                        </div>

                        {/* Type Selector */}
                        <div className="space-y-1.5">
                            <label className="text-[11px] text-[var(--theme-text-secondary)] font-semibold uppercase tracking-wider block">Report Scope</label>
                            <div className="relative">
                                <select
                                    value={selectedReportType}
                                    onChange={(e) => setSelectedReportType(e.target.value as 'Operations' | 'Financials' | 'Procurement')}
                                    className="w-full min-h-11 bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] rounded-xl px-3.5 py-2 text-xs text-[var(--theme-text-primary)] font-semibold appearance-none outline-none focus:ring-2 focus:ring-[var(--theme-accent)]/20 focus:border-[var(--theme-accent)] cursor-pointer transition-colors touch-manipulation"
                                    aria-label="Select Report Type"
                                >
                                    {['Financials', 'Procurement', 'Operations'].map(t => (
                                        <option key={t} value={t}>{t}</option>
                                    ))}
                                </select>
                                <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--theme-text-secondary)] pointer-events-none" size={14} />
                            </div>
                        </div>

                        {/* Retrieve Button */}
                        <div>
                            <button
                                type="button"
                                onClick={handleRetrieveReport}
                                disabled={isGenerating || !canRetrieveReport}
                                className="w-full min-h-11 bg-[var(--theme-accent)] hover:opacity-90 active:scale-[0.98] text-[var(--theme-accent-text,var(--theme-text-primary))] font-semibold px-4 rounded-xl transition-all shadow-xs flex items-center justify-center gap-2 cursor-pointer text-xs disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]/30 touch-manipulation"
                            >
                                {isGenerating ? (
                                    <RefreshCw className="animate-spin" size={14} />
                                ) : (
                                    <Download size={14} />
                                )}
                                {isGenerating ? 'Generating...' : 'Generate Archive Report'}
                            </button>
                        </div>
                    </div>
                </div>

                {/* BACKUP & RESTORE */}
                <div className="ui-card p-6 shadow-xs space-y-4">
                    <h3 className="text-xs font-semibold text-[var(--theme-text-primary)] uppercase tracking-wider">Backup & Recovery</h3>
                    <div className="space-y-3">
                        <div className="p-4 bg-[var(--theme-bg-subtle)] rounded-xl border border-[var(--theme-border)] flex items-center justify-between">
                            <div>
                                <h5 className="font-semibold text-xs text-[var(--theme-text-primary)]">Create Backup Snapshot</h5>
                                <p className="text-[11px] text-[var(--theme-text-secondary)] mt-0.5">Download saved country overrides without credentials</p>
                            </div>
                            <button
                                type="button"
                                onClick={handleCreateBackup}
                                className="min-h-11 sm:h-8 px-3.5 bg-[var(--theme-accent)] text-[var(--theme-text-primary)] hover:opacity-90 active:scale-[0.98] rounded-xl text-xs font-semibold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer touch-manipulation"
                            >
                                <Download size={13} /> Download
                            </button>
                        </div>
                        <div className="p-4 bg-[var(--theme-bg-subtle)] rounded-xl border border-[var(--theme-border)] flex items-center justify-between">
                            <div>
                                <h5 className="font-semibold text-xs text-[var(--theme-text-primary)]">Restore unavailable</h5>
                                <p className="text-[11px] text-[var(--theme-text-secondary)] mt-0.5">Snapshots are for review only. This screen cannot restore production configuration.</p>
                            </div>
                        </div>
                    </div>
                </div>

                {/* BULK CSV EXPORTS */}
                <div className="ui-card p-6 shadow-xs space-y-4">
                    <h3 className="text-xs font-semibold text-[var(--theme-text-primary)] uppercase tracking-wider">Bulk Data Exports</h3>
                    <div className="grid grid-cols-2 gap-3">
                        <div
                            onClick={handleExportProductsCSV}
                            className="p-4 bg-[var(--theme-bg-subtle)] rounded-xl border border-[var(--theme-border)] text-center hover:border-[var(--theme-accent)]/40 transition-all cursor-pointer group shadow-xs touch-manipulation"
                        >
                            <FileText size={20} className="mx-auto text-[var(--theme-accent)] mb-2" />
                            <h5 className="font-semibold text-xs text-[var(--theme-text-primary)]">Products Catalog</h5>
                            <span className="text-[10px] text-[var(--theme-accent)] font-semibold bg-[var(--theme-accent)]/10 px-2.5 py-0.5 rounded-full inline-block mt-2">Export CSV</span>
                        </div>
                        <div
                            onClick={handleExportCustomersCSV}
                            className="p-4 bg-[var(--theme-bg-subtle)] rounded-xl border border-[var(--theme-border)] text-center hover:border-[var(--theme-accent)]/40 transition-all cursor-pointer group shadow-xs touch-manipulation"
                        >
                            <FileText size={20} className="mx-auto text-[var(--theme-accent)] mb-2" />
                            <h5 className="font-semibold text-xs text-[var(--theme-text-primary)]">Customer Registry</h5>
                            <span className="text-[10px] text-[var(--theme-accent)] font-semibold bg-[var(--theme-accent)]/10 px-2.5 py-0.5 rounded-full inline-block mt-2">Export CSV</span>
                        </div>
                    </div>
                </div>
            </div>

            {/* DANGER ZONE */}
            <div className="bg-[var(--theme-status-danger-bg)] border border-[var(--theme-status-danger-border)] rounded-2xl p-6 shadow-xs space-y-4">
                <div>
                    <h3 className="text-sm font-semibold text-[var(--theme-status-danger-text)] mb-1 flex items-center gap-2">
                        <AlertTriangle size={16} /> Danger Zone: Factory Reset
                    </h3>
                    <p className="text-xs text-[var(--theme-text-secondary)]">
                        Irreversible administrative operation. Requires explicit confirmation code.
                    </p>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-[var(--theme-status-danger-border)]">
                    <div>
                        <h5 className="font-semibold text-xs text-[var(--theme-text-primary)]">Purge System Data</h5>
                        <p className="text-[11px] text-[var(--theme-text-secondary)] mt-0.5">Restore factory baseline configuration and reset local cache.</p>
                    </div>
                    <button
                        type="button"
                        onClick={() => setIsResetModalOpen(true)}
                        className="min-h-11 bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)] border border-[var(--theme-status-danger-border)] hover:bg-[var(--theme-status-danger-border)]/20 px-4 rounded-xl text-xs font-semibold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer self-start sm:self-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-status-danger-text)]/30 touch-manipulation"
                    >
                        <Trash2 size={13} /> Reset System
                    </button>
                </div>
            </div>

            {/* FACTORY RESET CONFIRMATION MODAL */}
            {isResetModalOpen && (
                <Modal
                    isOpen={isResetModalOpen}
                    onClose={() => {
                        setIsResetModalOpen(false);
                        setConfirmText('');
                    }}
                    title="Confirm Factory Reset"
                    mobileFullScreen
                    footer={(
                        <div className="flex gap-2 justify-end">
                            <button
                                type="button"
                                onClick={() => {
                                    setIsResetModalOpen(false);
                                    setConfirmText('');
                                }}
                                className="min-h-11 px-4 bg-[var(--theme-bg-subtle)] text-[var(--theme-text-primary)] border border-[var(--theme-border)] rounded-xl text-xs font-semibold cursor-pointer hover:bg-[var(--theme-border)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]/30 touch-manipulation"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={handleFactoryResetConfirm}
                                disabled={confirmText !== 'RESET-SIIFMART'}
                                className="min-h-11 px-4 bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)] border border-[var(--theme-status-danger-border)] rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shadow-xs transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-status-danger-text)]/30 touch-manipulation"
                            >
                                Confirm System Reset
                            </button>
                        </div>
                    )}
                >
                    <div className="space-y-4">
                        <div className="p-4 bg-[var(--theme-status-danger-bg)] border border-[var(--theme-status-danger-border)] rounded-xl flex items-start gap-3">
                            <ShieldAlert className="text-[var(--theme-status-danger-text)] shrink-0 mt-0.5" size={18} />
                            <div className="text-xs text-[var(--theme-status-danger-text)] leading-relaxed">
                                <strong className="font-semibold">Warning:</strong> This action cannot be undone. To prevent accidental resets, type <code className="font-mono font-bold bg-[color-mix(in_srgb,var(--theme-bg-card)_60%,transparent)] px-1.5 py-0.5 rounded border border-[var(--theme-status-danger-border)]">RESET-SIIFMART</code> below.
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <label className="text-xs font-semibold text-[var(--theme-text-primary)] block">Confirmation Code</label>
                            <input
                                type="text"
                                value={confirmText}
                                onChange={(e) => setConfirmText(e.target.value)}
                                placeholder="Type RESET-SIIFMART"
                                className="w-full min-h-11 bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl px-3.5 py-2.5 text-xs text-[var(--theme-text-primary)] font-mono font-semibold outline-none focus:border-[var(--theme-status-danger-border)] transition-colors"
                            />
                        </div>
                    </div>
                </Modal>
            )}
        </div>
    );
}
