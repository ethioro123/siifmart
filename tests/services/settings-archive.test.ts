import { describe, expect, it, vi } from 'vitest';
import { archiveReportPeriod, readSettingsArchive } from '../../services/settings-archive.service';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('../../lib/supabase', () => ({ supabase: { rpc } }));

describe('Settings archive', () => {
    it('uses the saved fiscal start, including quarters crossing calendar years', () => {
        expect(archiveReportPeriod(2026, 'Full Year', '2025-07')).toEqual({
            start: '2026-07-01', end: '2027-07-01',
        });
        expect(archiveReportPeriod(2026, 'Q3', '2025-07')).toEqual({
            start: '2027-01-01', end: '2027-04-01',
        });
    });
    it('requests an authorized aggregate with inclusive start and exclusive end', async () => {
        const signal = new AbortController().signal;
        const abortSignal = vi.fn().mockResolvedValue({ data: { orderCount: 0 }, error: null });
        rpc.mockReturnValue({ abortSignal });
        await expect(readSettingsArchive('ET', 'site', '2026-01-01', '2026-04-01', 'Procurement', signal))
            .resolves.toEqual({ orderCount: 0 });
        expect(rpc).toHaveBeenCalledWith('get_settings_archive_report', {
            p_country: 'ET', p_site: 'site', p_start: '2026-01-01',
            p_end: '2026-04-01', p_report: 'Procurement',
        });
        expect(abortSignal).toHaveBeenCalledWith(signal);
    });
});
