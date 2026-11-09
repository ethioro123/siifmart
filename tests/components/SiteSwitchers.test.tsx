// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { LocationBadge } from '../../components/topbar/LocationBadge';
import { RegionBadge } from '../../components/topbar/RegionBadge';
import type { DataContextType } from '../../contexts/DataContextTypes';
import type { Site, User } from '../../types';
const { state, setSite, setRegion } = vi.hoisted(() => ({ state: { data: {} as Partial<DataContextType>, user: {} as User }, setSite: vi.fn(), setRegion: vi.fn() }));
vi.mock('../../contexts/DataContext', () => ({ useData: () => state.data }));
vi.mock('../../contexts/CentralStore', () => ({ useStore: () => ({ user: state.user }) }));
vi.mock('../../utils/permissions', () => ({ canSwitchCountry: (user: User) => user?.role === 'group_ceo' }));
afterEach(() => { cleanup(); setSite.mockReset(); setRegion.mockReset(); });
function RouteProbe() { const location = useLocation(); return <output data-testid="route">{location.pathname}{location.search}</output>; }
const sites = [
    { id: 'hq', code: 'ET-HQ', name: 'National headquarters', type: 'Administration', country: 'ET' },
    { id: 'add-hub', code: 'ADD', name: 'Addis hub', type: 'Administration', country: 'ET', region_code: 'ADD' },
    { id: 'add-store', code: 'ADD-ST-01', name: 'Addis store', type: 'Store', country: 'ET', region_code: 'ADD' },
    { id: 'ada-hub', code: 'ADA', name: 'Adama hub', type: 'Administration', country: 'ET', region_code: 'ADA' },
    { id: 'ada-store', code: 'ADA-ST-01', name: 'Adama store', type: 'Store', country: 'ET', region_code: 'ADA' },
    { id: 'ke', code: 'NRB-ST-01', name: 'Kenya store', type: 'Store', country: 'KE', region_code: 'NRB' }
] as Site[];
function setup(regional = false) {
    state.user = { id: 'actor', role: regional ? 'regional_operations_manager' : 'country_operations_director', siteId: regional ? 'add-hub' : 'hq', region_code: regional ? 'ADD' : undefined } as User;
    state.data = { sites: sites.filter(site => site.region_code === 'ADD'), countrySites: sites.filter(site => site.country === 'ET'),
        activeSite: sites[2], effectiveCountry: 'ET', activeRegionCode: 'ADD', canSwitchRegion: !regional, isRegionalUser: regional,
        setActiveSite: setSite, setActiveRegionCode: setRegion,
        regions: [{ code: 'ADD', name: 'Addis', country: 'ET', status: 'active' }, { code: 'ADA', name: 'Adama', country: 'ET', status: 'active' }] };
}
it('lets a country director select another region site using the full country directory', () => {
    setup();
    render(<MemoryRouter><LocationBadge user={state.user} sites={state.data.sites!} employees={[]} activeSite={sites[2]} setActiveSite={setSite} /><RouteProbe /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Inspect facility' }));
    fireEvent.click(screen.getByTitle('Show all facilities across all regions'));
    expect(screen.queryByText('Kenya store')).toBeNull();
    fireEvent.click(screen.getByText('Adama store'));
    expect(screen.getByTestId('route').textContent).toBe('/dashboard?inspectSite=ada-store');
    expect(setSite).not.toHaveBeenCalled();
});
it('keeps regional managers locked to their region in the top-bar picker', () => {
    setup(true);
    render(<MemoryRouter><LocationBadge user={state.user} sites={sites} employees={[]} activeSite={sites[1]} setActiveSite={setSite} /><RouteProbe /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Inspect facility' }));
    expect(screen.queryByText('Adama store')).toBeNull();
    expect(screen.queryByTitle('Show all facilities across all regions')).toBeNull();
    fireEvent.click(screen.getByText('Addis store'));
    expect(setSite).not.toHaveBeenCalled();
});
it('allows another accessible region even when the current site list is region-filtered', () => {
    setup(); render(<MemoryRouter><RegionBadge /><RouteProbe /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Regional jurisdiction lens switcher' }));
    fireEvent.click(screen.getByText('Adama'));
    expect(setRegion).not.toHaveBeenCalled();
    expect(screen.getByTestId('route').textContent).toBe('/dashboard?inspectRegion=ADA');
    expect(setSite).not.toHaveBeenCalled();
});

it('keeps the country-wide picker accessible when the selected region has one facility', () => {
    setup(); state.data.countrySites = [sites[0], sites[1], sites[3]]; state.data.activeSite = sites[1];
    render(<MemoryRouter><LocationBadge user={state.user} sites={[sites[1]]} employees={[]} activeSite={sites[1]} setActiveSite={setSite} /><RouteProbe /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Inspect facility' }));
    fireEvent.click(screen.getByTitle('Show all facilities across all regions'));
    fireEvent.click(screen.getByText('Adama hub'));
    expect(setSite).not.toHaveBeenCalled();
});
