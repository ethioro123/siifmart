import { describe, expect, it } from 'vitest';
import { getProcurementSiteTypeLabel, isProcurementReceivingSite } from '../../utils/procurementDestination';

describe('procurement receiving destinations', () => {
    it.each(['Store', 'Warehouse', 'Distribution Center'])('allows active %s destinations', type => {
        expect(isProcurementReceivingSite({ type, status: 'Active' })).toBe(true);
    });

    it('blocks closed and non-operational destinations', () => {
        expect(isProcurementReceivingSite({ type: 'Store', status: 'Closed' })).toBe(false);
        expect(isProcurementReceivingSite({ type: 'Administration', status: 'Active' })).toBe(false);
        expect(isProcurementReceivingSite({ type: 'Dark Store', status: 'Active' })).toBe(false);
    });

    it('uses clear destination labels', () => {
        expect(getProcurementSiteTypeLabel('Store')).toBe('Store');
        expect(getProcurementSiteTypeLabel('Warehouse')).toBe('Warehouse');
        expect(getProcurementSiteTypeLabel('Distribution Center')).toBe('DC');
    });
});
