// @vitest-environment jsdom
import React, { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { POSupplierLogistics } from '../../components/procurement/POSupplierLogistics';
import type { Site } from '../../types';

const warehouse = {
    id: 'warehouse-one', code: 'ET-ADD-WH-01', name: 'Central warehouse',
    type: 'Warehouse', status: 'Active', country: 'ET', address: 'Addis Ababa'
} as Site;

function LogisticsHarness() {
    const [poDelivery, setPoDelivery] = useState<{ tempReq: 'Ambient' | 'Chilled' | 'Frozen'; shelfLife: string; dockSlot: string }>({ tempReq: 'Ambient', shelfLife: '', dockSlot: '' });
    const [destinationSiteIds, setDestinationSiteIds] = useState<string[]>([]);
    const [isSiteDropdownOpen, setIsSiteDropdownOpen] = useState(false);
    const [quantityDistribution, setQuantityDistribution] = useState('per-store');
    const [expectedDate, setExpectedDate] = useState('');
    const [poPriority, setPoPriority] = useState<'Normal' | 'High' | 'Urgent' | 'Low'>('Normal');
    return <POSupplierLogistics
        poDelivery={poDelivery} setPoDelivery={setPoDelivery}
        isManualVendor={true} setIsManualVendor={() => {}}
        newPOSupplier="" setNewPOSupplier={() => {}}
        manualVendorName="" setManualVendorName={() => {}}
        allSuppliers={[]}
        destinationSiteIds={destinationSiteIds} setDestinationSiteIds={setDestinationSiteIds}
        isSiteDropdownOpen={isSiteDropdownOpen} setIsSiteDropdownOpen={setIsSiteDropdownOpen}
        sites={[warehouse]}
        quantityDistribution={quantityDistribution} setQuantityDistribution={setQuantityDistribution}
        expectedDate={expectedDate} setExpectedDate={setExpectedDate}
        poPriority={poPriority} setPoPriority={setPoPriority}
    />;
}

afterEach(cleanup);

describe('PO receiving facility selection', () => {
    it('selects a facility with a checkbox and removes it with a named button', () => {
        render(<LogisticsHarness />);
        fireEvent.click(screen.getByRole('button', { name: 'Receiving facility' }));
        const facility = screen.getByRole('checkbox', { name: /Central warehouse/ }) as HTMLInputElement;
        fireEvent.click(facility);
        expect(facility.checked).toBe(true);
        fireEvent.click(screen.getByRole('button', { name: 'Remove Central warehouse' }));
        expect(facility.checked).toBe(false);
    });
});
