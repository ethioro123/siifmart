// @vitest-environment jsdom
import React from 'react';
import { act, renderHook, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDriverIncident } from '../../hooks/useDriverIncident';

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('../../lib/supabase', () => ({ supabase: { rpc } }));
const incident = { requestId: '70000000-0000-4000-8000-000000000010', type: 'Vehicle Issue', description: 'Vehicle stopped' };
const setup = () => renderHook(() => useDriverIncident(), {
    wrapper: ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
});
beforeEach(() => rpc.mockReset());
afterEach(cleanup);

describe('driver incident save confirmation', () => {
    it('does not confirm a missing receipt', async () => {
        rpc.mockResolvedValue({ data: null, error: null });
        const { result } = setup();
        await act(async () => { await expect(result.current.mutateAsync(incident)).rejects.toThrow(); });
    });

    it('confirms an incident in the facility queue without an assignee', async () => {
        const saved = { id: incident.requestId, routed: false };
        rpc.mockResolvedValue({ data: saved, error: null });
        const { result } = setup();
        await act(async () => { await expect(result.current.mutateAsync(incident)).resolves.toEqual(saved); });
        expect(rpc).toHaveBeenCalledExactlyOnceWith('submit_driver_incident', {
            p_request: incident.requestId, p_job: null, p_type: incident.type, p_description: incident.description
        });
    });
});
