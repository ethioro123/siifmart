// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Sidebar from '../../components/Sidebar';
const { state, setSite } = vi.hoisted(() => ({ state: { role: 'country_managing_director', mobile: false, type: 'Administration' }, setSite: vi.fn() }));
vi.mock('../../contexts/CentralStore', () => ({ useStore: () => ({ user: { id: 'director', role: state.role }, isSidebarOpen: true, toggleSidebar: vi.fn() }) }));
vi.mock('../../contexts/DataContext', () => ({ useData: () => ({ activeSite: { id: 'hq', type: state.type }, sites: [], regions: [], effectiveCountry: 'ET', isRegionalUser: false, setActiveSite: setSite }) }));
vi.mock('../../utils/native', () => ({ native: { isCleanMobileMode: () => state.mobile } }));
vi.mock('../../hooks/useSidebarDismiss', () => ({ useSidebarDismiss: vi.fn() }));
vi.mock('../../components/Logo', () => ({ default: () => <span>SIIFMART</span> }));
afterEach(() => { cleanup(); setSite.mockReset(); });
describe('Command navigation by leadership level', () => {
    it.each(['country_managing_director', 'country_finance_director', 'country_hr_director'])('shows %s Country Command on desktop and mobile at any assigned facility', role => {
        state.role = role;
        for (const mobile of [false, true]) for (const type of ['Administration', 'Store', 'Warehouse']) {
            state.mobile = mobile; state.type = type;
            render(<MemoryRouter><Sidebar /></MemoryRouter>);
            expect(screen.getByRole('link', { name: 'Country Command' }).getAttribute('href')).toBe('/country-command');
            expect(screen.queryByRole('button', { name: 'Central Operations' })).toBeNull();
            expect(setSite).not.toHaveBeenCalled(); cleanup();
        }
    });
    it('keeps CEO headquarters and selected-country workspaces available on mobile', () => {
        state.role = 'group_ceo'; state.mobile = true; state.type = 'Administration';
        render(<MemoryRouter><Sidebar /></MemoryRouter>);
        expect(screen.getByRole('button', { name: 'Central Operations' })).toBeTruthy();
        expect(screen.getByRole('link', { name: 'Country Command' })).toBeTruthy();
    });
    it('keeps Regional Command for regional managers without exposing Country Command', () => {
        state.role = 'regional_operations_manager'; state.mobile = false; state.type = 'Administration';
        render(<MemoryRouter><Sidebar /></MemoryRouter>);
        expect(screen.queryByRole('link', { name: 'Country Command' })).toBeNull();
        expect(screen.getByRole('link', { name: /Regional Command/ })).toBeTruthy();
    });
});
