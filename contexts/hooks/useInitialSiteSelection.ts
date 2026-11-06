import { useEffect } from 'react';
import type { Site, User } from '../../types';
import { canSelectSite, getSiteSwitchCountry } from '../../utils/siteSwitching';
import { findCountryAdminSite } from '../../utils/countryAdmin';
import type { Country } from '../../utils/localization';
export function useInitialSiteSelection(user: User | undefined, sites: Site[], activeSiteId: string, setActiveSiteId: (id: string) => void, country?: string) {
    useEffect(() => {
        if (!user || !sites.length) return;
        const selectedCountry = getSiteSwitchCountry(user, sites, [], country);
        const allowed = sites.filter(site => canSelectSite(user, site, sites, [], selectedCountry || undefined));
        const current = allowed.find(site => site.id === activeSiteId || site.code === activeSiteId);
        if (current) return;
        const home = user.siteId ? allowed.find(site => site.id === user.siteId || site.code === user.siteId) : undefined;
        const fallback = home || (selectedCountry ? findCountryAdminSite(allowed, selectedCountry as Country) : undefined) || allowed[0];
        if (fallback) setActiveSiteId(fallback.id);
        else if (activeSiteId) setActiveSiteId('');
    }, [user, sites, activeSiteId, setActiveSiteId, country]);
}
