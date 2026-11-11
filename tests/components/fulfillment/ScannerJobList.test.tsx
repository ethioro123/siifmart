// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScannerJobList } from '../../../components/fulfillment/components/ScannerJobList';
import type { WMSJob, Site } from '../../../types';

afterEach(cleanup);

describe('scanner job selection', () => {
    it('exposes a keyboard-selectable job with a named source site', () => {
        const job = { id: 'job-1', type: 'PICK', sourceSiteId: 'site-1', lineItems: [{ sku: 'ETBB002' }], priority: 'Normal' } as WMSJob;
        const sites = [{ id: 'site-1', name: 'Adama Warehouse' }] as Site[];
        const setSelectedJob = vi.fn();
        const setScannerStep = vi.fn();
        const translations: Record<string, string> = {
            'warehouse.selectJob': 'Select job',
            'warehouse.dismiss': 'Dismiss',
            'warehouse.scannerUnassigned': 'Unassigned',
            'warehouse.scannerItemsCount': '{count} items',
            'warehouse.scannerFrom': 'From {site}',
        };
        render(<ScannerJobList myScannerJobs={[job]} sites={sites} formatJobId={() => 'PICK-1'} setSelectedJob={setSelectedJob} setScannerStep={setScannerStep} setIsScannerMode={vi.fn()} t={key => translations[key] || key} />);
        const action = screen.getByRole('button', { name: /PICK-1/ });
        expect(action.textContent).toContain('From Adama Warehouse');
        fireEvent.click(action);
        expect(setSelectedJob).toHaveBeenCalledWith(job);
        expect(setScannerStep).toHaveBeenCalledWith('NAV');
    });
});
