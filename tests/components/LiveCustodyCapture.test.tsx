// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveCustodyCapture } from '../../components/fulfillment/custody/LiveCustodyCapture';
import { custody } from '../../utils/translations/warehouse/custody';

const { begin, finish } = vi.hoisted(() => ({ begin: vi.fn(), finish: vi.fn() }));
vi.mock('../../hooks/useCustodyEvidence', () => ({
    useCustodyEvidence: () => ({ begin: { mutateAsync: begin }, finish: { mutateAsync: finish } }),
}));
vi.mock('../../utils/logger', () => ({ logger: { error: vi.fn() } }));
const t = (key: string) => custody[key.replace('warehouse.', '') as keyof typeof custody].en;
const stop = vi.fn();
const getUserMedia = vi.fn();
const onCaptured = vi.fn();

beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('navigator', {
        mediaDevices: { getUserMedia },
        geolocation: { getCurrentPosition: (done: (position: { coords: { latitude: number; longitude: number; accuracy: number } }) => void) => done({
            coords: { latitude: 9, longitude: 38, accuracy: 10 },
        }) },
    });
    getUserMedia.mockResolvedValue({ getTracks: () => [{ stop }] });
    begin.mockResolvedValue({ challengeId: 'challenge', objectPath: 'evidence/photo.webp' });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(1280);
    vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(720);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({ drawImage: vi.fn() }) as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) => callback(new Blob(['photo'])));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function show() {
    return render(<LiveCustodyCapture stage="warehouse_receiving" referenceId="po-id" t={t} onCaptured={onCaptured} />);
}

describe('frontline delivery photo', () => {
    it('starts with one action, hides optional notes, and advances only when the photo is saved', async () => {
        const { container } = show();
        expect(screen.getAllByRole('button')).toHaveLength(1);
        expect(screen.queryByRole('radio')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Open camera' }));
        const takePhoto = await screen.findByRole('button', { name: 'Take photo' });
        await waitFor(() => expect(takePhoto).toBeEnabled());
        expect(container.querySelector('details')?.open).toBe(false);
        expect(screen.getByRole('radio', { name: 'Accept delivery' })).toBeChecked();
        expect(screen.queryByRole('combobox')).toBeNull();
        finish.mockResolvedValue({ evidenceId: 'evidence', outcome: 'accepted', distanceM: null });
        fireEvent.click(takePhoto);
        await screen.findByText('Delivery photo saved');
        expect(screen.getByText('Select Save receipt to finish.')).toBeVisible();
        expect(onCaptured).toHaveBeenLastCalledWith('evidence', 'accepted');
        expect(stop).toHaveBeenCalledOnce();
    });

    it('requires a reason for a rejection and confirms only the recorded rejection', async () => {
        show();
        fireEvent.click(screen.getByRole('button', { name: 'Open camera' }));
        const reject = await screen.findByRole('radio', { name: 'Reject delivery' });
        await waitFor(() => expect(reject).toBeEnabled());
        fireEvent.click(reject);
        const takePhoto = screen.getByRole('button', { name: 'Take photo and save rejection' });
        expect(takePhoto).toBeDisabled();
        fireEvent.change(screen.getByRole('combobox', { name: 'Rejection reason' }), { target: { value: 'seal_broken' } });
        finish.mockResolvedValue({ evidenceId: 'rejection', outcome: 'rejected', distanceM: 0 });
        fireEvent.click(takePhoto);
        await screen.findByText('Rejection saved');
        expect(finish).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'rejected', rejectionReason: 'seal_broken' }));
        expect(onCaptured).toHaveBeenLastCalledWith('rejection', 'rejected');
        expect(screen.queryByText('Select Save receipt to finish.')).toBeNull();
    });

    it('offers a retry when capture cannot start and avoids blaming camera permissions for a server error', async () => {
        begin.mockRejectedValueOnce(new Error('Server unavailable'));
        show();
        fireEvent.click(screen.getByRole('button', { name: 'Open camera' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('Could not start the delivery photo.');
        expect(screen.getByRole('button', { name: 'Try camera again' })).toBeEnabled();
        expect(getUserMedia).not.toHaveBeenCalled();
    });
});
