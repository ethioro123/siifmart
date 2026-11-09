const COUNTRY_LEADERS = new Set(['country_managing_director','country_operations_director','country_finance_director','country_commercial_director','country_supply_chain_director','country_hr_director','country_technology_director','country_compliance_manager']);
const REGIONAL_LEADERS = new Set(['regional_operations_manager','regional_supply_chain_manager','regional_procurement_manager','regional_finance_manager','regional_merchandising_manager','regional_hr_manager','regional_logistics_manager','regional_security_manager','regional_it_manager','regional_compliance_manager']);
export const isCountryOverviewRole = (role?: string) => COUNTRY_LEADERS.has(role || '');
export const isTerritoryOverviewRole = (role?: string) => isCountryOverviewRole(role) || REGIONAL_LEADERS.has(role || '');
export const facilityInspectionRoute = (siteId: string) => `/dashboard?inspectSite=${encodeURIComponent(siteId)}`;
