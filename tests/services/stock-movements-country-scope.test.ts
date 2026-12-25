import { beforeEach, describe, expect, it, vi } from 'vitest';

const query = vi.hoisted(() => ({
    from: vi.fn(),
    select: vi.fn(),
    in: vi.fn(),
    eq: vi.fn(),
    or: vi.fn(),
    order: vi.fn(),
    range: vi.fn(),
}));

vi.mock('../../lib/supabase', () => ({
    supabase: {
        from: (...args: unknown[]) => query.from(...args),
    },
}));

import { stockMovementsService } from '../../services/stock-movements.service';

beforeEach(() => {
    const chain = {
        select: query.select,
        in: query.in,
        eq: query.eq,
        or: query.or,
        order: query.order,
        range: query.range,
    };
    query.from.mockReset().mockReturnValue(chain);
    query.select.mockReset().mockReturnValue(chain);
    query.in.mockReset().mockReturnValue(chain);
    query.eq.mockReset().mockReturnValue(chain);
    query.or.mockReset().mockReturnValue(chain);
    query.order.mockReset().mockReturnValue(chain);
    query.range.mockReset().mockResolvedValue({ data: [], error: null, count: 0 });
});

describe('stockMovementsService country-scoped siteIds filtering', () => {
    it('short-circuits and returns empty results when siteIds is empty', async () => {
        const result = await stockMovementsService.getAll(undefined, undefined, 20, 0, { siteIds: [] });
        expect(result).toEqual({ data: [], count: 0 });
        expect(query.from).not.toHaveBeenCalled();
    });

    it('applies explicit .in(site_id, siteIds) for country-scoped HQ views', async () => {
        await stockMovementsService.getAll(undefined, undefined, 20, 0, { siteIds: ['et-wh-1', 'et-wh-2'] });
        expect(query.in).toHaveBeenCalledWith('site_id', ['et-wh-1', 'et-wh-2']);
        expect(query.eq).not.toHaveBeenCalledWith('site_id', expect.anything());
    });
});
