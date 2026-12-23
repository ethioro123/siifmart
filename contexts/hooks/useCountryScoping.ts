import { canSelectSite } from '../../utils/siteSwitching';
import {setGlobalTimezone,setGlobalDateFormat} from '../../utils/formatting';
import {resolveCountryGeneralSettings} from '../../utils/generalSettings';
import { useMemo, useEffect, useRef, useCallback, useState } from 'react';
import {
  Site, PurchaseOrder, SaleRecord, Employee,
  StockMovement, ShiftRecord, ExpenseRecord, Product, Supplier, Customer,
  DiscountCode, Region
} from '../../types';
import { canSwitchCountry, getUserCountry, canSwitchRegion, getUserRegion } from '../../utils/permissions';
import { Country, getCountryProfile, COUNTRY_LEGAL_DEFAULTS } from '../../utils/localization';
import { logger } from '../../utils/logger';
import { findCountryAdminSite } from '../../utils/countryAdmin';
import { setCurrencySymbol } from '../../constants/categories';
import { regionsService } from '../../services/regions.service';
import { useQuery } from '@tanstack/react-query';

function getSiteCountry(s: Site): Country {
  if (s.country) return s.country;
  if (s.currency === 'KES' || s.currency === 'KSh') return 'KE';
  if (s.currency === 'UGX' || s.currency === 'USh') return 'UG';
  if (s.currency === 'RWF') return 'RW';
  if (s.currency === 'TZS' || s.currency === 'TSh') return 'TZ';
  return 'ET';
}

interface UseCountryScopingProps {
  country?: Country;
  settings?: any;
  user?: any;
  sites: Site[];
  activeSiteId: string;
  setActiveSiteId: (id: string) => void;
  allOrders: PurchaseOrder[];
  allSales: SaleRecord[];
  employees: Employee[];
  movements: StockMovement[];
  shifts: ShiftRecord[];
  expenses: ExpenseRecord[];
  allProducts: Product[];
  products?: Product[];
  suppliers: Supplier[];
  customers?: Customer[];
  discountCodes?: DiscountCode[];
}

export function useCountryScoping({
  country = 'ET',
  settings,
  user,
  sites,
  activeSiteId,
  setActiveSiteId,
  allOrders,
  allSales,
  employees,
  movements,
  shifts,
  expenses,
  allProducts,
  products = [],
  suppliers,
  customers = [],
  discountCodes = []
}: UseCountryScopingProps) {
  // 0. Role-based Country Authority:
  // Only the group_ceo role can check both countries.
  // Regular employees from another country CANNOT access a different country.
  // Their country is strictly pinned to their assigned site.
  const isCeo = canSwitchCountry(user);
  const canSwitchRegionUser = useMemo(() => {
    return canSwitchRegion(user, sites, employees);
  }, [user, sites, employees]);

  const effectiveCountry: Country = useMemo(() => {
    // If no user context exists or the user is group_ceo, respect the active country setting
    if (!user || isCeo) {
      return (country || 'ET') as Country;
    }
    // Regular employees from another country CANNOT access a different country. Locked to branch.
    return getUserCountry(user, sites, employees);
  }, [isCeo, country, user, sites, employees]);

  // Regional Authority & Lens State
  const userRegionCode = useMemo(() => {
    return getUserRegion(user, sites, employees);
  }, [user, sites, employees]);

  const isRegionalUser = Boolean(!canSwitchRegionUser && userRegionCode);

  const [activeRegionCode, setActiveRegionCodeState] = useState<string | null>(() => {
    if (isRegionalUser && userRegionCode) return userRegionCode;
    return null;
  });

  // Cache country-specific region data across route/provider remounts.
  const { data: regions = [] } = useQuery<Region[]>({
    queryKey: ['regions', effectiveCountry],
    queryFn: () => regionsService.getRegions(effectiveCountry),
    enabled: Boolean(user),
    staleTime: 10 * 60 * 1000
  });

  // Sync regional lock for regional users or reset on country change for HQ
  useEffect(() => {
    if (isRegionalUser && userRegionCode) {
      setActiveRegionCodeState(userRegionCode);
    } else if (canSwitchRegionUser) {
      setActiveRegionCodeState(null);
    }
  }, [effectiveCountry, isRegionalUser, userRegionCode, canSwitchRegionUser]);

  // 1. Site Country Lookup Map (all existing/unassigned sites default to Ethiopia ET)
  const siteCountryMap = useMemo(() => {
    const map = new Map<string, Country>();
    sites.forEach(s => {
      map.set(s.id, getSiteCountry(s));
      if (s.code) {
        map.set(s.code, getSiteCountry(s));
      }
    });
    return map;
  }, [sites]);

  // 2. Scoped Sites: facilities in effective country matching activeRegionCode (if selected)
  const countrySites = useMemo(() => {
    return sites.filter(s => getSiteCountry(s) === effectiveCountry);
  }, [sites, effectiveCountry]);

  const scopedSites = useMemo(() => {
    if (!activeRegionCode) return countrySites;
    const regionalSites = countrySites.filter(s => s.regionCode === activeRegionCode || s.region_code === activeRegionCode);
    return regionalSites;
  }, [countrySites, activeRegionCode]);

  const setActiveSite = useCallback((id: string) => {
    const target = sites.find(site => site.id === id || site.code === id);
    if (!target || !canSelectSite(user, target, sites, employees, effectiveCountry)) {
      logger.warn('useCountryScoping', 'Site selection is outside the current user scope');
      return;
    }
    setActiveSiteId(target.id);
    if (canSwitchRegionUser) setActiveRegionCodeState(target.region_code || target.regionCode || null);
  }, [user, sites, employees, effectiveCountry, canSwitchRegionUser, setActiveSiteId]);

  const setActiveRegionCode = useCallback((code: string | null) => {
    if (!canSwitchRegionUser) return;
    if (code && !regions.some(region => region.code === code && region.country === effectiveCountry)) return;
    const allowed = countrySites.filter(site => canSelectSite(user, site, sites, employees, effectiveCountry));
    const candidates = code ? allowed.filter(site => (site.region_code || site.regionCode) === code) : allowed;
    const current = candidates.find(site => site.id === activeSiteId);
    const hubId = code ? regions.find(region => region.code === code)?.admin_hub_site_id : undefined;
    const hub = code ? candidates.find(site => site.id === hubId)
      || candidates.find(site => ['Administration', 'Administrative'].includes(site.type))
      : findCountryAdminSite(candidates, effectiveCountry);
    const target = code ? current || hub || candidates[0] : hub || current || candidates[0];
    if (!target) return;
    setActiveSiteId(target.id);
    setActiveRegionCodeState(code);
  }, [canSwitchRegionUser, regions, effectiveCountry, countrySites, user, sites, employees, activeSiteId, setActiveSiteId]);

  // 3. Auto-switch active site when effective country changes
  const prevCountryRef = useRef<Country>(effectiveCountry);
  useEffect(() => {
    if (sites.length === 0) return;
    const currentSite = sites.find(s => s.id === activeSiteId);
    const currentSiteCountry = currentSite ? getSiteCountry(currentSite) : undefined;

    // If active site doesn't match the effective country, switch to that country's Administration HQ first
    if (!currentSite || currentSiteCountry !== effectiveCountry || !canSelectSite(user, currentSite, sites, employees, effectiveCountry)) {
      const countrySites = sites.filter(s => getSiteCountry(s) === effectiveCountry && canSelectSite(user, s, sites, employees, effectiveCountry));
      // For non-CEO staff, prioritize their assigned branch if located within sovereign country
      let targetSite = null;
      if (!isCeo && user?.siteId) {
        targetSite = countrySites.find(s => s.id === user.siteId || (s as any).code === user.siteId);
      }
      if (!targetSite) {
        const adminSite = findCountryAdminSite(countrySites, effectiveCountry);
        targetSite = adminSite || countrySites[0];
      }
      if (targetSite) {
        logger.info('useCountryScoping', `Switching active site to ${targetSite.name} (${targetSite.id}) for country ${effectiveCountry}`);
        setActiveSiteId(targetSite.id);
      }
    }
    prevCountryRef.current = effectiveCountry;
  }, [effectiveCountry, sites, activeSiteId, setActiveSiteId, isCeo, user, employees]);

  // 4. Scoped Purchase Orders (Procurement History)
  const scopedAllOrders = useMemo(() => {
    return allOrders.filter(po => {
      if (!po.siteId) return effectiveCountry === 'ET'; // fallback legacy unassigned to ET
      const poCountry = siteCountryMap.get(po.siteId) || 'ET';
      if (poCountry !== effectiveCountry) return false;
      if (!activeRegionCode) return true;
      const poSite = sites.find(s => s.id === po.siteId || s.code === po.siteId);
      if (!poSite) return true;
      return poSite.regionCode === activeRegionCode || poSite.region_code === activeRegionCode;
    });
  }, [allOrders, siteCountryMap, effectiveCountry, activeRegionCode, sites]);

  // Helper: check if a site belongs to the currently active region (if any)
  const isSiteInActiveRegion = useCallback((siteId?: string): boolean => {
    if (!activeRegionCode) return true;
    if (!siteId) return false;
    const site = sites.find(s => s.id === siteId || (s as any).code === siteId);
    if (!site) return false;
    return site.regionCode === activeRegionCode || (site as any).region_code === activeRegionCode;
  }, [activeRegionCode, sites]);

  // 5. Scoped Sales History
  const scopedAllSales = useMemo(() => {
    return allSales.filter(sale => {
      if (!sale.siteId) return effectiveCountry === 'ET';
      const saleCountry = siteCountryMap.get(sale.siteId) || 'ET';
      if (saleCountry !== effectiveCountry) return false;
      return isSiteInActiveRegion(sale.siteId);
    });
  }, [allSales, siteCountryMap, effectiveCountry, isSiteInActiveRegion]);

  // 6. Scoped Employees (All existing employees default to Ethiopia ET)
  const scopedEmployees = useMemo(() => {
    return employees.filter(emp => {
      let empCountry = (emp as any).country;
      if (!empCountry && emp.siteId) {
        empCountry = siteCountryMap.get(emp.siteId);
      }
      const finalCountry = empCountry || 'ET';
      if (finalCountry !== effectiveCountry) return false;
      if (!activeRegionCode) return true;
      const empRegion = emp.regionCode || (emp as any).region_code;
      if (empRegion) return empRegion === activeRegionCode;
      return isSiteInActiveRegion(emp.siteId);
    });
  }, [employees, siteCountryMap, effectiveCountry, activeRegionCode, isSiteInActiveRegion]);

  // 7. Scoped Goods / Stock Movements
  const scopedMovements = useMemo(() => {
    return movements.filter(m => {
      const siteId = m.siteId || (m as any).site_id;
      if (!siteId) return effectiveCountry === 'ET';
      const mCountry = siteCountryMap.get(siteId) || 'ET';
      if (mCountry !== effectiveCountry) return false;
      return isSiteInActiveRegion(siteId);
    });
  }, [movements, siteCountryMap, effectiveCountry, isSiteInActiveRegion]);

  // 8. Scoped Shifts (POS Cash Drawer & Reconciliations)
  const scopedShifts = useMemo(() => {
    return shifts.filter(sh => {
      if (!sh.siteId) return effectiveCountry === 'ET';
      const shCountry = siteCountryMap.get(sh.siteId) || 'ET';
      if (shCountry !== effectiveCountry) return false;
      return isSiteInActiveRegion(sh.siteId);
    });
  }, [shifts, siteCountryMap, effectiveCountry, isSiteInActiveRegion]);

  // 9. Scoped Expenses
  const scopedExpenses = useMemo(() => {
    return expenses.filter(exp => {
      if (!exp.siteId) return effectiveCountry === 'ET';
      const expCountry = siteCountryMap.get(exp.siteId) || 'ET';
      if (expCountry !== effectiveCountry) return false;
      return isSiteInActiveRegion(exp.siteId);
    });
  }, [expenses, siteCountryMap, effectiveCountry, isSiteInActiveRegion]);

  // 10. Scoped Products (Multi-site catalog inventory & POS)
  const isProductInCountry = useCallback((p: Product): boolean => {
    // 1. Check explicit country or country_code on product
    const explicitCountry = (p as any).country || (p as any).country_code;
    if (explicitCountry) return explicitCountry === effectiveCountry;

    // 2. Check national SKU prefix (ET-, KE-, UG-, RW-, TZ- or unhyphenated KECN..., ETCN...)
    if (p.sku?.startsWith('KE-') || /^[kK][eE][A-Za-z]{2,4}\d+/.test(p.sku || '')) return effectiveCountry === 'KE';
    if (p.sku?.startsWith('ET-') || /^[eE][tT][A-Za-z]{2,4}\d+/.test(p.sku || '')) return effectiveCountry === 'ET';
    if (p.sku?.startsWith('UG-') || /^[uU][gG][A-Za-z]{2,4}\d+/.test(p.sku || '')) return effectiveCountry === 'UG';
    if (p.sku?.startsWith('RW-') || /^[rR][wW][A-Za-z]{2,4}\d+/.test(p.sku || '')) return effectiveCountry === 'RW';
    if (p.sku?.startsWith('TZ-') || /^[tT][zZ][A-Za-z]{2,4}\d+/.test(p.sku || '')) return effectiveCountry === 'TZ';

    // 3. Check site mapping if assigned
    if (p.siteId) {
      const prodCountry = siteCountryMap.get(p.siteId) || 'ET';
      return prodCountry === effectiveCountry;
    }

    // 4. Default unassigned catalog items to Ethiopia (HQ baseline)
    return effectiveCountry === 'ET';
  }, [effectiveCountry, siteCountryMap]);

  const scopedAllProducts = useMemo(() => {
    return allProducts.filter(isProductInCountry);
  }, [allProducts, isProductInCountry]);

  const scopedProducts = useMemo(() => {
    return (products || []).filter(isProductInCountry);
  }, [products, isProductInCountry]);

  // 11. Scoped Customers
  const scopedCustomers = useMemo(() => {
    return customers.filter(c => {
      const explicitCountry = (c as any).country;
      let custCountry = explicitCountry;
      if (!custCountry) {
        const isKeCustomer = c.phone?.startsWith('+254') || c.phone?.startsWith('07') || c.phone?.startsWith('01');
        const isUgCustomer = c.phone?.startsWith('+256');
        custCountry = isKeCustomer ? 'KE' : isUgCustomer ? 'UG' : 'ET';
      }
      if (custCountry !== effectiveCountry) return false;
      if (activeRegionCode) {
        const custRegion = (c as any).regionCode || (c as any).region_code;
        if (custRegion && custRegion !== activeRegionCode) return false;
      }
      return true;
    });
  }, [customers, effectiveCountry, activeRegionCode]);

  // 12. Scoped Suppliers
  const scopedSuppliers = useMemo(() => {
    return suppliers.filter(s => {
      const explicitCountry = (s as any).country;
      let suppCountry = explicitCountry;
      if (!suppCountry) {
        const isKeSupplier = s.phone?.startsWith('+254') || s.phone?.startsWith('07') || s.phone?.startsWith('01') || (s.location && /kenya|nairobi|mombasa|kisumu|eldoret|nakuru/i.test(s.location));
        const isUgSupplier = s.phone?.startsWith('+256') || (s.location && /uganda|kampala|entebbe|jinja/i.test(s.location));
        suppCountry = isKeSupplier ? 'KE' : isUgSupplier ? 'UG' : 'ET';
      }
      if (suppCountry !== effectiveCountry) return false;
      if (activeRegionCode) {
        const suppRegion = (s as any).regionCode || (s as any).region_code;
        if (suppRegion && suppRegion !== activeRegionCode) return false;
      }
      return true;
    });
  }, [suppliers, effectiveCountry, activeRegionCode]);

  // 13. Scoped Discount Codes (Multi-Country Voucher Isolation)
  const scopedDiscountCodes = useMemo(() => {
    return discountCodes.filter(dc => {
      const codeCountry = dc.country || dc.country_code || 'ET';
      return codeCountry === effectiveCountry;
    });
  }, [discountCodes, effectiveCountry]);

  // 14. Scoped Settings: If non-CEO staff is locked to effectiveCountry (e.g. 'ET'),
  // their system settings MUST reflect their country even if global settings were set to another country.
  const scopedSettings = useMemo(() => {
    if (!settings) return settings;
    const partition = settings.countryConfigs?.[effectiveCountry] || {};
    const sameCountry = settings.country === effectiveCountry;
    const marketSettings = {
      rolePolicies: partition.rolePolicies ?? (sameCountry ? settings.rolePolicies : undefined),
      rolePermissions: partition.rolePermissions ?? (sameCountry ? settings.rolePermissions : undefined),
      expenseApprovalLimit: partition.expenseApprovalLimit ?? (sameCountry ? settings.expenseApprovalLimit : undefined),
      bonusEnabled: partition.bonusEnabled ?? (sameCountry ? settings.bonusEnabled : undefined),
      bonusTiers: partition.bonusTiers ?? (sameCountry ? settings.bonusTiers : undefined),
      bonusPayoutFrequency: partition.bonusPayoutFrequency ?? (sameCountry ? settings.bonusPayoutFrequency : undefined),
      warehousePointsEligibleRoles: partition.warehousePointsEligibleRoles ?? (sameCountry ? settings.warehousePointsEligibleRoles : undefined),
      warehousePointRules: partition.warehousePointRules ?? (sameCountry ? settings.warehousePointRules : undefined),
      posBonusEnabled: partition.posBonusEnabled ?? (sameCountry ? settings.posBonusEnabled : undefined),
      posBonusTiers: partition.posBonusTiers ?? (sameCountry ? settings.posBonusTiers : undefined),
      posBonusPayoutFrequency: partition.posBonusPayoutFrequency ?? (sameCountry ? settings.posBonusPayoutFrequency : undefined),
      posRoleDistribution: partition.posRoleDistribution ?? (sameCountry ? settings.posRoleDistribution : undefined),
      posPointRules: partition.posPointRules ?? (sameCountry ? settings.posPointRules : undefined),
    };
    if (isCeo || sameCountry) return { ...settings, ...marketSettings };

    const profile = getCountryProfile(effectiveCountry);
    const isKe = effectiveCountry === 'KE';

    return {
      ...settings,
      ...resolveCountryGeneralSettings(settings,effectiveCountry),
      country: effectiveCountry,
      taxRate: partition.taxRate ?? profile.taxRate,
      defaultVatRate: partition.taxRate ?? profile.taxRate,
      taxAuthority: partition.taxAuthority || profile.taxAuthority,
      complianceStandard: partition.complianceStandard || profile.complianceStandard,
      eTimsEnabled: isKe,
      storeName: partition.storeName || settings.storeName,
      ...Object.fromEntries(Object.keys(settings)
        .filter(key => /^(pos[A-Z]|payment_|mpesa|airtel|telebirr|cbeBirr|scaleIpAddress|scannerComPort|defaultPrinter|scaleUnit|requireShiftClosure|taxOnSelling|taxOnPurchasing|taxInclusive|withholdingTax|taxJurisdictions|taxExemptions|compoundTax|fiscalYearStart|accountingMethod|exchangeRates|maxPettyCash|defaultCreditLimit)/.test(key))
        .map(key => [key, partition[key as keyof typeof partition]])),
      ...marketSettings,
    };
  }, [settings, isCeo, effectiveCountry]);

  useEffect(()=>{
    const general=resolveCountryGeneralSettings(settings,effectiveCountry);
    setGlobalTimezone(general.timezone);setGlobalDateFormat(general.dateFormat);
  },[effectiveCountry,settings?.timezone,settings?.dateFormat,settings?.countryConfigs]);

  // Synchronize category CURRENCY_SYMBOL to the active sovereign country
  useEffect(() => {
    const profile = getCountryProfile(effectiveCountry);
    const partition = settings?.countryConfigs?.[effectiveCountry];
    const resolvedSymbol = partition?.currency || profile.currencySymbol || (effectiveCountry === 'KE' ? 'KSh' : effectiveCountry === 'UG' ? 'USh' : 'ETB');
    setCurrencySymbol(resolvedSymbol);
  }, [effectiveCountry, settings?.countryConfigs]);

  return {
    countrySites,
    scopedSites,
    scopedAllOrders,
    scopedAllSales,
    scopedEmployees,
    scopedMovements,
    scopedShifts,
    scopedExpenses,
    scopedAllProducts,
    scopedProducts,
    scopedCustomers,
    scopedSuppliers,
    scopedDiscountCodes,
    scopedSettings,
    siteCountryMap,
    effectiveCountry,
    isCeo,
    regions,
    activeRegionCode,
    setActiveRegionCode, setActiveSite,
    canSwitchRegion: canSwitchRegionUser,
    isRegionalUser
  };
}
