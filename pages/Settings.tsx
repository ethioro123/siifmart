import React, { useState } from 'react';
import { List, X } from 'lucide-react';
import { useStore } from '../contexts/CentralStore';
import { Protected } from '../components/Protected';
import { canSwitchCountry } from '../utils/permissions';

import GeneralSettings from '../components/settings/GeneralSettings';
import WMSSettings from '../components/settings/WMSSettings';
import POSSettings from '../components/settings/POSSettings';
import FinanceSettings from '../components/settings/FinanceSettings';
import InfrastructureSettings from '../components/settings/InfrastructureSettings';
import { ReleaseControlPanel } from '../components/settings/ReleaseControlPanel';
import IntegrationsSettings from '../components/settings/IntegrationsSettings';
import SecuritySettings from '../components/settings/SecuritySettings';
import NotificationSettings from '../components/settings/NotificationSettings';
import AuditSettings from '../components/settings/AuditSettings';
import DataSettings from '../components/settings/DataSettings';
import RoleSettings from '../components/settings/RoleSettings';
import GamificationSettings from '../components/settings/GamificationSettings';
import DiscountCodesSettings from '../components/settings/DiscountCodesSettings';
import LocationSettings from '../components/settings/LocationSettings';
import RegionsSettingsTab from '../components/settings/RegionsSettingsTab';
import HRSettings from '../components/settings/HRSettings';

import { useData } from '../contexts/DataContext';
import { visibleSettingsSections, resolveSettingsTab, SETTINGS_TAB_LABELS, type SettingsTab } from '../utils/settingsNavigation';
import { SettingsNavigation } from '../components/settings/SettingsNavigation';

export default function SettingsPage() {
    const { user } = useStore();
    const isRegionalStaff = user?.scopeLevel === 'REGIONAL' || (user as { scope_level?: string } | null)?.scope_level === 'REGIONAL' || ['regional_operations_manager', 'area_operations_manager', 'regional_supply_chain_manager', 'regional_procurement_manager', 'regional_merchandising_manager', 'regional_finance_manager', 'regional_hr_manager', 'regional_logistics_manager', 'regional_security_manager', 'regional_it_manager', 'regional_compliance_manager'].includes(user?.role || '');

    const getDefaultSettingsTab = (): SettingsTab => {
        if (['regional_security_manager', 'regional_compliance_manager', 'auditor', 'country_compliance_manager', 'store_operations_auditor'].includes(user?.role || '')) {
            return 'audit';
        }
        if (['regional_it_manager', 'it_support', 'country_technology_director'].includes(user?.role || '')) {
            return 'infrastructure';
        }
        return isRegionalStaff ? 'regions' : 'general';
    };

    const { effectiveCountry, activeSite } = useData();
    const enterprise = ['group_ceo', 'country_managing_director', 'country_technology_director', 'it_support', 'country_compliance_manager', 'auditor', 'regional_security_manager', 'country_operations_director'].includes(user?.role || '') || canSwitchCountry(user);
    const sections = visibleSettingsSections(user?.role, isRegionalStaff, enterprise);
    const [selected, setActiveTab] = useState<SettingsTab>();
    const activeTab = resolveSettingsTab(sections, selected, getDefaultSettingsTab());
    const [openPayments, setOpenPayments] = useState(false);
    const [isNavOpen, setIsNavOpen] = useState(false);

    if (!activeTab) return <p role="status">No settings available for this account.</p>;

    return (
        <div className="flex flex-col lg:flex-row gap-6 h-[calc(100dvh-130px)] min-h-[560px]">
            {/* Sidebar Overlay */}
            {isNavOpen && (
                <div
                    className="fixed inset-0 bg-[var(--theme-overlay)]/40 backdrop-blur-xs z-[40] animate-in fade-in duration-200"
                    onClick={() => setIsNavOpen(false)}
                />
            )}

            {/* Sidebar */}
            <nav aria-label="Settings sections" className={`
                fixed inset-y-0 left-0 w-72 z-[50]
                transition-all duration-300 ease-out transform
                ${isNavOpen ? 'translate-x-0' : '-translate-x-full'}
                lg:relative lg:translate-x-0 lg:flex-shrink-0 lg:z-0
            `}>
                <div className="ui-card p-3.5 h-full overflow-y-auto custom-scrollbar shadow-xs">
                    <div className="flex items-center justify-between mb-4 px-2">
                        <div>
                            <p className="text-base font-semibold text-[var(--theme-text-primary)]">Settings</p>
                            <p className="mt-0.5 text-xs text-[var(--theme-text-secondary)]">Configuration for your authorized scope</p>
                        </div>
                        <button type="button" onClick={() => setIsNavOpen(false)} aria-label="Close settings navigation" className="min-h-11 min-w-11 flex items-center justify-center p-2 rounded-lg text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-subtle)] cursor-pointer lg:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] touch-manipulation">
                            <X size={18} />
                        </button>
                    </div>

                    <SettingsNavigation
                        activeTab={activeTab}
                        regional={isRegionalStaff}
                        enterprise={enterprise}
                        onSelect={tab => { setOpenPayments(false); setActiveTab(tab); setIsNavOpen(false); }}
                    />
                </div>
            </nav>

            {/* Main Content */}
            <div className="flex-1 ui-card flex flex-col relative overflow-hidden h-full shadow-xs">
                {/* Toolbar */}
                <div className="p-4 border-b border-[var(--theme-border)] flex justify-between items-center bg-[var(--theme-bg-card)] z-10 sticky top-0">
                    <div className="flex items-center gap-3">
                        <button
                            onClick={() => setIsNavOpen(true)}
                            title="Open Settings sections"
                            aria-label="Open settings navigation"
                            aria-expanded={isNavOpen}
                            className="min-h-11 min-w-11 flex items-center justify-center bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] rounded-xl text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] transition-colors lg:hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] touch-manipulation"
                        >
                            <List size={18} />
                        </button>
                        <div className="text-xs text-[var(--theme-text-secondary)] font-medium">
                            Settings <span aria-hidden="true" className="mx-1">/</span><span className="text-[var(--theme-text-primary)] font-semibold">{SETTINGS_TAB_LABELS[activeTab]}</span>
                        </div>
                    </div>
                </div>

                <div key={JSON.stringify([user?.id, effectiveCountry, activeSite?.id, activeTab])} className="p-4 lg:p-8 overflow-y-auto custom-scrollbar flex-1">
                    {activeTab === 'general' && <GeneralSettings />}
                    {activeTab === 'locations' && (
                        <Protected permission="MANAGE_WAREHOUSE">
                            <LocationSettings />
                        </Protected>
                    )}
                    {activeTab === 'regions' && (
                        <Protected permission="ACCESS_REGIONAL_OPS">
                            <RegionsSettingsTab />
                        </Protected>
                    )}
                    {activeTab === 'pos' && (
                        <Protected permission="EDIT_OPERATIONAL_SETTINGS">
                            <POSSettings openPayments={openPayments} />
                        </Protected>
                    )}
                    {activeTab === 'discounts' && (
                        <Protected permission="EDIT_OPERATIONAL_SETTINGS">
                            <DiscountCodesSettings />
                        </Protected>
                    )}
                    {activeTab === 'finance' && (
                        <Protected permission="ACCESS_FINANCE">
                            <FinanceSettings />
                        </Protected>
                    )}
                    {activeTab === 'hr' && (
                        <Protected permission="EDIT_EMPLOYEE">
                            <HRSettings />
                        </Protected>
                    )}
                    {activeTab === 'roles' && (
                        <Protected permission="MANAGE_ROLES">
                            <RoleSettings />
                        </Protected>
                    )}
                    {activeTab === 'integrations' && (
                        <Protected permission="EDIT_SYSTEM_SETTINGS">
                            <IntegrationsSettings onPayments={sections.some(section => section.id === 'pos') ? () => {
                                setOpenPayments(true);
                                setActiveTab('pos');
                            } : undefined} />
                        </Protected>
                    )}
                    {activeTab === 'security' && (
                        <Protected permission="EDIT_SYSTEM_SETTINGS">
                            <SecuritySettings onAudit={sections.some(section => section.id === 'audit') ? () => setActiveTab('audit') : undefined} />
                        </Protected>
                    )}
                    {activeTab === 'audit' && (
                        <Protected permission="VIEW_AUDIT_LOGS">
                            <AuditSettings />
                        </Protected>
                    )}
                    {activeTab === 'notifications' && <NotificationSettings />}
                    {activeTab === 'inventory' && (
                        <Protected permission="MANAGE_WAREHOUSE">
                            <WMSSettings />
                        </Protected>
                    )}
                    {activeTab === 'infrastructure' && (
                        <Protected permission="EDIT_SYSTEM_SETTINGS">
                            <InfrastructureSettings />
                        </Protected>
                    )}
                    {activeTab === 'releases' && (
                        <Protected permission="EDIT_SYSTEM_SETTINGS">
                            <ReleaseControlPanel />
                        </Protected>
                    )}
                    {activeTab === 'data' && (
                        <Protected permission="EDIT_SYSTEM_SETTINGS">
                            <DataSettings />
                        </Protected>
                    )}
                    {activeTab === 'gamification' && <GamificationSettings />}
                </div>
            </div>
        </div>
    );
}
