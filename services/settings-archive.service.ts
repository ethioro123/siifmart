import { supabase } from '../lib/supabase';

export type ArchiveReportType = 'Operations' | 'Financials' | 'Procurement';

function reportDate(year: number, month: number) {
    const offset = month - 1;
    return `${year + Math.floor(offset / 12)}-${String(offset % 12 + 1).padStart(2, '0')}-01`;
}

export function archiveReportPeriod(year: number, period: string, fiscalYearStart?: string) {
    const quarter = /^Q([1-4])/.exec(period);
    const configuredMonth = /^\d{4}-(0[1-9]|1[0-2])$/.exec(fiscalYearStart || '');
    const firstMonth = configuredMonth ? Number(configuredMonth[1]) : 1;
    const month = firstMonth + (quarter ? (Number(quarter[1]) - 1) * 3 : 0);
    return {
        start: reportDate(year, month),
        end: reportDate(year, month + (quarter ? 3 : 12)),
    };
}

export async function readSettingsArchive(
    country: string, siteId: string | null, start: string, end: string,
    type: ArchiveReportType, signal: AbortSignal,
) {
    const { data, error } = await supabase.rpc('get_settings_archive_report', {
        p_country: country, p_site: siteId, p_start: start, p_end: end, p_report: type,
    }).abortSignal(signal);
    if (error) throw new Error(error.message);
    if (!data || typeof data !== 'object' || Array.isArray(data) ||
        Object.values(data).some(value => typeof value !== 'number' || !Number.isFinite(value))) {
        throw new Error('The archive report did not return confirmed totals.');
    }
    return data as Record<string, number>;
}
