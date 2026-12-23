// @vitest-environment jsdom
import { render, screen, fireEvent } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SiteCustodyGeofenceSection } from '../../components/settings/locations/SiteCustodyGeofenceSection';

const mocks = vi.hoisted(() => ({
    read: vi.fn(),
    save: vi.fn(),
    reset: vi.fn()
}));
vi.mock('../../contexts/LanguageContext', () => ({
    useLanguage: () => ({ language: 'en' })
}));
vi.mock('../../hooks/useSiteCustodyGeofence', () => ({
    useSiteCustodyGeofence: () => ({
        query: mocks.read(),
        save: { mutate: mocks.save, reset: mocks.reset, isPending: false, isSuccess: false, isError: false }
    })
}));

describe('facility receiving coordinate commissioning', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.read.mockReturnValue({
            data: { custody_latitude: null, custody_longitude: null, custody_geofence_tolerance_m: 150 },
            isPending: false,
            isError: false
        });
    });

    it('allows verified coordinates to be entered later and requires both values', () => {
        render(<SiteCustodyGeofenceSection siteId="store" country="ET" />);
        expect(screen.getByText(/Receiving can proceed without a facility boundary/)).toBeInTheDocument();
        const button = screen.getByRole('button', { name: 'Save receiving location settings' });
        expect(button).toBeDisabled();
        fireEvent.click(screen.getByRole('checkbox', { name: 'Check against facility coordinates' }));
        fireEvent.change(screen.getByLabelText('Latitude'), { target: { value: '0' } });
        expect(button).toBeDisabled();
        fireEvent.change(screen.getByLabelText('Longitude'), { target: { value: '38.75' } });
        expect(button).toBeEnabled();
        fireEvent.click(button);
        expect(mocks.save).toHaveBeenCalledWith({ latitude: 0, longitude: 38.75, tolerance: 150 }, expect.any(Object));
    });

    it('clears both coordinates only when the updated setting is saved', () => {
        mocks.read.mockReturnValue({
            data: { custody_latitude: 9, custody_longitude: 38, custody_geofence_tolerance_m: 150 },
            isPending: false, isError: false
        });
        render(<SiteCustodyGeofenceSection siteId="store" country="ET" />);
        fireEvent.click(screen.getByRole('checkbox', { name: 'Check against facility coordinates' }));
        expect(mocks.save).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'Save receiving location settings' }));
        expect(mocks.save).toHaveBeenCalledWith({ latitude: null, longitude: null, tolerance: null }, expect.any(Object));
    });

    it('rejects out of bounds radius and coordinates', () => {
        render(<SiteCustodyGeofenceSection siteId="warehouse" country="KE" />);
        fireEvent.click(screen.getByRole('checkbox', { name: 'Check against facility coordinates' }));
        fireEvent.change(screen.getByLabelText('Latitude'), { target: { value: '91' } });
        fireEvent.change(screen.getByLabelText('Longitude'), { target: { value: '38' } });
        expect(screen.getByRole('button', { name: 'Save receiving location settings' })).toBeDisabled();
        fireEvent.change(screen.getByLabelText('Latitude'), { target: { value: '1' } });
        fireEvent.change(screen.getByLabelText('Allowed radius (m)'), { target: { value: '1001' } });
        expect(screen.getByRole('button', { name: 'Save receiving location settings' })).toBeDisabled();
        expect(mocks.save).not.toHaveBeenCalled();
    });
});
