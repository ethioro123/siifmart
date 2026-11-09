// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { LegacyDashboardRedirect } from '../../components/dashboard/LegacyDashboardRedirect';
afterEach(cleanup);
function Destination(){const location=useLocation();return <output>{location.pathname}{location.search}</output>;}
it.each([
 ['/pos-dashboard?view=store','/dashboard'],
 ['/regional-ops?regionCode=ADA&desk=procurement','/dashboard?inspectRegion=ADA'],
 ['/country-command?siteId=own&view=site','/dashboard?inspectSite=own']
])('keeps the old entry %s usable without a second dashboard', (oldUrl,destination)=>{
 render(<MemoryRouter initialEntries={[oldUrl]}><Routes><Route path="/dashboard" element={<Destination/>}/><Route path="*" element={<LegacyDashboardRedirect/>}/></Routes></MemoryRouter>);
 expect(screen.getByRole('status').textContent).toBe(destination);
});
