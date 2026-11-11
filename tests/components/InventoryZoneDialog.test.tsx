// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { WorkspaceModalDesignProvider } from '../../components/Modal';
import { ZoneCreateModal } from '../../components/inventory/components/ZoneCreateModal';

vi.mock('../../contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (key: string) => key }) }));
vi.mock('../../components/inventory/components/ZoneCategoryAssignments', () => ({ ZoneCategoryAssignments: () => null }));
vi.mock('../../components/inventory/components/ZoneSpecializationFields', () => ({ ZoneSpecializationFields: () => null }));

afterEach(cleanup);

describe('Inventory zone dialog', () => {
    it('uses the shared shell and submits the zone form', async () => {
        const onSubmit = vi.fn().mockResolvedValue(undefined);
        render(
            <WorkspaceModalDesignProvider value={true}>
                <ZoneCreateModal isOpen onClose={vi.fn()} onSubmit={onSubmit} isLoading={false} />
            </WorkspaceModalDesignProvider>
        );

        const dialog = screen.getByRole('dialog');
        expect(dialog.className).toContain('workspace-modal');
        fireEvent.change(screen.getByLabelText('Zone Name'), { target: { value: 'Fresh Produce' } });
        fireEvent.click(screen.getByRole('button', { name: 'inventory.createZone' }));

        await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ name: 'Fresh Produce', type: 'Dry' })));
    });
});
