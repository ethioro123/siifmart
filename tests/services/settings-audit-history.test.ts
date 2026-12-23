import { describe, expect, it, vi } from 'vitest';
import { systemLogsService } from '../../services/system-logs.service';

const from = vi.hoisted(() => vi.fn());
vi.mock('../../lib/supabase', () => ({ supabase: { from } }));

describe('bounded audit history', () => {
    it('queries the selected country, site and page with stable sorting', async () => {
        const result = { data: [{ id: 'log', action: 'SAVED' }], count: 40, error: null };
        const query = {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            order: vi.fn().mockReturnThis(),
            range: vi.fn().mockReturnThis(),
            ilike: vi.fn().mockReturnThis(),
            or: vi.fn().mockReturnThis(),
            abortSignal: vi.fn().mockResolvedValue(result),
        };
        from.mockReturnValue(query);
        const signal = new AbortController().signal;
        await expect(systemLogsService.getHistoryPage({
            country: 'KE', siteId: 'site', page: 2, pageSize: 25, module: 'POS', search: 'SAVED',
        }, signal)).resolves.toEqual({ rows: result.data, total: 40 });
        expect(query.eq).toHaveBeenCalledWith('country_code', 'KE');
        expect(query.eq).toHaveBeenCalledWith('site_id', 'site');
        expect(query.order).toHaveBeenCalledWith('id', { ascending: false });
        expect(query.range).toHaveBeenCalledWith(25, 49);
        expect(query.ilike).toHaveBeenCalledWith('module', 'POS');
        expect(query.or).toHaveBeenCalledWith('action.ilike."%SAVED%",user_name.ilike."%SAVED%"');
    });
});
