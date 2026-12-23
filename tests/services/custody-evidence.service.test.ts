import { expect, it, vi } from 'vitest';
import { custodyEvidenceService } from '../../services/custody-evidence.service';

const { rpc, upload } = vi.hoisted(() => ({ rpc: vi.fn(), upload: vi.fn() }));
vi.mock('../../lib/supabase', () => ({ supabase: { rpc, storage: { from: () => ({ upload }) } } }));

it('records custody evidence without an invented distance when a site has no configured boundary', async () => {
    const id = '10000000-0000-4000-8000-000000000001';
    const time = '2026-12-24T12:00:00Z';
    const challenge = { challengeId: id, objectPath: 'ET/site/custody/test.webp', expiresAt: time, serverTime: time };
    rpc.mockResolvedValueOnce({ data: challenge, error: null }).mockResolvedValueOnce({
        data: { evidenceId: id, capturedAt: time, distanceM: null, outcome: 'accepted' }, error: null,
    });
    upload.mockResolvedValue({ error: null });

    await expect(custodyEvidenceService.begin('warehouse_receiving', id)).resolves.toEqual(challenge);
    await expect(custodyEvidenceService.finish({
        challenge, image: new Blob(['photo'], { type: 'image/webp' }),
        latitude: 0, longitude: 38.75, accuracyM: 9.6, outcome: 'accepted',
    })).resolves.toMatchObject({ evidenceId: id, distanceM: null });
    expect(rpc).toHaveBeenNthCalledWith(1, 'begin_optional_location_custody_capture', { p_stage: 'warehouse_receiving', p_reference: id });
    expect(rpc).toHaveBeenNthCalledWith(2, 'complete_optional_location_custody_capture', expect.objectContaining({
        p_challenge: id, p_latitude: 0, p_longitude: 38.75, p_accuracy_m: 10,
    }));
});
