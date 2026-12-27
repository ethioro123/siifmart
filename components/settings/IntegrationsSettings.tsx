import React, { useState } from 'react';
import {
    Globe, Key, Webhook, CheckCircle2,
    ExternalLink, Shield, Database, ShoppingCart, CreditCard,
    MessageSquare, Smartphone, Zap, LucideIcon
} from 'lucide-react';
import { countrySettings, mobileChannels } from '../../utils/posSettings';
import { useData } from '../../contexts/DataContext';
import { Country, getCountryProfile } from '../../utils/localization';
import { WebhookSubscriptionsPanel } from './WebhookSubscriptionsPanel';

// --- SUB-COMPONENTS ---
const SectionHeader: React.FC<{ title: string; desc: string }> = ({ title, desc }) => (
    <div className="mb-6 pb-4 border-b border-[var(--theme-border)]">
        <h3 className="text-base font-semibold text-[var(--theme-text-primary)]">{title}</h3>
        <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">{desc}</p>
    </div>
);

interface IntegrationCardProps {
    name: string;
    desc: string;
    icon: LucideIcon;
    connected: boolean;
    category: string;
    badge?: string;
    onAction?: () => void;
}

const IntegrationCard: React.FC<IntegrationCardProps> = ({
    name, desc, icon: Icon, connected, category, badge, onAction
}) => (
    <div className="bg-[var(--theme-bg-subtle)] border-[var(--theme-border)] rounded-2xl p-4 flex flex-col justify-between hover:border-[var(--theme-accent)]/30 transition-all shadow-xs relative">
        {connected && (
            <div className="absolute top-3 right-3 px-2 py-0.5 bg-[var(--theme-status-success-bg)] text-[var(--theme-status-success-text)] border-[var(--theme-status-success-border)] text-[10px] font-semibold rounded-full flex items-center gap-1">
                <CheckCircle2 size={11} /> Enabled
            </div>
        )}
        <div>
            <div className="flex items-start gap-3 mb-3">
                <div className={`w-10 h-10 rounded-xl border flex items-center justify-center flex-shrink-0 ${
                    connected
                        ? 'bg-[var(--theme-status-success-bg)] text-[var(--theme-status-success-text)] border-[var(--theme-status-success-border)]'
                        : 'bg-[var(--theme-bg-card)] text-[var(--theme-text-secondary)] border-[var(--theme-border)]'
                }`}>
                    <Icon size={18} />
                </div>
                <div className="pr-12">
                    <div className="flex items-center gap-2">
                        <h4 className="font-semibold text-[var(--theme-text-primary)] text-xs">{name}</h4>
                        {badge && (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-[var(--theme-accent)]/10 text-[var(--theme-accent)] dark:text-[var(--theme-accent)]">
                                {badge}
                            </span>
                        )}
                    </div>
                    <div className="text-[10px] uppercase tracking-wider text-[var(--theme-text-secondary)] font-medium mt-0.5">
                        {category}
                    </div>
                </div>
            </div>
            <p className="text-xs text-[var(--theme-text-secondary)] leading-relaxed mb-4">{desc}</p>
        </div>

        <button
            type="button"
            disabled={!onAction} onClick={onAction}
            className={`w-full h-8 rounded-xl text-xs font-semibold transition-all cursor-pointer shadow-xs flex items-center justify-center ${
                connected
                    ? 'bg-[var(--theme-bg-card)] text-[var(--theme-text-primary)] border-[var(--theme-border)] hover:bg-[var(--theme-bg-subtle)]'
                    : 'bg-[var(--theme-accent)] dark:bg-[var(--theme-accent)] text-[var(--theme-text-primary)] hover:opacity-90 active:scale-[0.98]'
            }`}
        >
            {onAction ? 'Payment settings' : 'Unavailable here'}
        </button>
    </div>
);

type TabType = 'marketplace' | 'api' | 'webhooks' | 'docs';

export default function IntegrationsSettings({ onPayments }: { onPayments?: () => void }) {
    const { settings, effectiveCountry } = useData();
    const [activeTab, setActiveTab] = useState<TabType>('marketplace');

    const activeCountry: Country = (effectiveCountry || settings?.country || 'ET') as Country;
    const countryProfile = getCountryProfile(activeCountry);

    const config = countrySettings(settings, activeCountry);
    const channels = mobileChannels(config, activeCountry === 'KE');
    return (
        <div className="w-full max-w-full space-y-6 animate-in fade-in slide-in-from-right-4">

            {/* HEADER BANNER */}
            <div className="p-4 bg-[var(--theme-bg-card)] border-[var(--theme-border)] rounded-2xl flex items-start gap-3 shadow-xs">
                <div className="w-9 h-9 rounded-xl bg-[var(--theme-accent)]/10 dark:bg-[var(--theme-accent)]/10 text-[var(--theme-accent)] dark:text-[var(--theme-accent)] flex items-center justify-center shrink-0">
                    <Globe size={18} />
                </div>
                <div className="flex-1">
                    <div className="flex items-center gap-2">
                        <h4 className="text-[var(--theme-text-primary)] font-semibold text-sm">Enterprise Integration Hub</h4>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--theme-accent)]/10 text-[var(--theme-accent)] dark:text-[var(--theme-accent)]">
                            {countryProfile.name} ({activeCountry})
                        </span>
                    </div>
                    <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
                        Review integration availability and configure payment methods.
                    </p>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">

                {/* SIDEBAR TABS */}
                <div className="lg:col-span-1 space-y-1">
                    {[
                        { id: 'marketplace' as const, label: 'App Marketplace', icon: ShoppingCart },
                        { id: 'api' as const, label: 'API Credentials', icon: Key },
                        { id: 'webhooks' as const, label: 'Event Webhooks', icon: Webhook },
                    ].map(tab => {
                        const Icon = tab.icon;
                        const isActive = activeTab === tab.id;
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setActiveTab(tab.id)}
                                className={`w-full text-left px-3.5 py-2.5 rounded-xl flex items-center gap-2.5 transition-all cursor-pointer text-xs font-medium ${
                                    isActive
                                        ? 'bg-[var(--theme-accent)] dark:bg-[var(--theme-accent)] text-[var(--theme-text-primary)] shadow-xs font-semibold'
                                        : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-subtle)]'
                                }`}
                            >
                                <Icon size={16} className={isActive ? 'text-[var(--theme-text-primary)]' : 'text-[var(--theme-text-secondary)]'} />
                                <span>{tab.label}</span>
                            </button>
                        );
                    })}

                    <div className="mt-4 p-4 bg-[var(--theme-bg-subtle)] border-[var(--theme-border)] rounded-2xl space-y-2">
                        <h5 className="text-[var(--theme-text-primary)] font-semibold text-xs flex items-center gap-1.5">
                            <Database size={13} className="text-[var(--theme-accent)] dark:text-[var(--theme-accent)]" />
                            Developer Docs
                        </h5>
                        <p className="text-[11px] text-[var(--theme-text-secondary)] leading-relaxed">
                            Review available integrations and payment setup.
                        </p>
                        <button
                            type="button"
                            onClick={() => setActiveTab('docs')}
                            className="text-xs font-semibold text-[var(--theme-text-primary)] bg-[var(--theme-bg-card)] hover:bg-[var(--theme-border)] px-3 py-1.5 rounded-xl flex items-center gap-1.5 transition-colors w-full justify-center border-[var(--theme-border)] cursor-pointer mt-1"
                        >
                            <span>View Documentation</span>
                            <ExternalLink size={12} className="text-[var(--theme-text-secondary)]" />
                        </button>
                    </div>
                </div>

                {/* MAIN CONTENT */}
                <div className="lg:col-span-3 bg-[var(--theme-bg-card)] border-[var(--theme-border)] rounded-2xl p-6 shadow-xs">

                    {/* MARKETPLACE */}
                    {activeTab === 'marketplace' && (
                        <div className="animate-in fade-in space-y-4">
                            <SectionHeader
                                title="App Marketplace"
                                desc={`Extend SIIFMART with sovereign payment gateways and enterprise ERP connectors for ${countryProfile.name}.`}
                            />
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {activeCountry === 'ET' ? (
                                    <>
                                        <IntegrationCard
                                            name="Telebirr SuperApp"
                                            category="Sovereign Mobile Money"
                                            badge="ET Official"
                                            desc="Manual mobile payment entry and transaction reference checks at checkout."
                                            icon={Smartphone}
                                            connected={channels.includes('TELEBIRR')}
                                            onAction={onPayments}
                                        />
                                        <IntegrationCard
                                            name="CBE Birr API"
                                            category="Direct Bank Rail"
                                            badge="ET Official"
                                            desc="Manual mobile payment entry and transaction reference checks at checkout."
                                            icon={CreditCard}
                                            connected={channels.includes('CBE_BIRR')}
                                            onAction={onPayments}
                                        />
                                        <IntegrationCard
                                            name="SAP S/4HANA"
                                            category="Enterprise ERP"
                                            desc="Bi-directional ledger synchronization, general ledger journal entries, and automated PO matching."
                                            icon={Database}
                                            connected={false}
                                        />
                                        <IntegrationCard
                                            name="Chapa Checkout"
                                            category="Card & Payment Orchestration"
                                            desc="Accept Ethiopian debit cards, international Visa/Mastercard, and mobile wallets."
                                            icon={Zap}
                                            connected={false}
                                        />
                                    </>
                                ) : activeCountry === 'KE' && (
                                    <>
                                        <IntegrationCard
                                            name="M-Pesa Daraja 2.0"
                                            category="Sovereign Mobile Money"
                                            badge="KE Official"
                                            desc="Manual mobile payment entry and transaction reference checks at checkout."
                                            icon={Smartphone}
                                            connected={channels.some(channel => channel.startsWith('MPESA'))}
                                            onAction={onPayments}
                                        />
                                        <IntegrationCard
                                            name="Pesapal Gateway"
                                            category="Payment Orchestration"
                                            badge="KE Official"
                                            desc="Kenyan multi-bank debit card processing, mobile money fallback, and merchant settlement."
                                            icon={CreditCard}
                                            connected={false}
                                        />
                                        <IntegrationCard
                                            name="SAP S/4HANA"
                                            category="Enterprise ERP"
                                            desc="Bi-directional ledger synchronization, general ledger journal entries, and automated PO matching."
                                            icon={Database}
                                            connected={false}
                                        />
                                        <IntegrationCard
                                            name="Stripe Connect"
                                            category="Global Card Gateway"
                                            desc="Accept international credit cards, Apple Pay, and digital wallet checkouts."
                                            icon={Zap}
                                            connected={false}
                                        />
                                    </>
                                )}

                                <IntegrationCard
                                    name="Salesforce CRM"
                                    category="Omnichannel CRM"
                                    desc="Synchronize B2B customer accounts, credit balances, and loyalty tier history."
                                    icon={Shield}
                                    connected={false}
                                />
                                <IntegrationCard
                                    name="Slack & Teams Alerts"
                                    category="Operational Notifications"
                                    desc="Receive real-time security alerts, shift variances, and low-stock escalation notices."
                                    icon={MessageSquare}
                                    connected={false}
                                />
                            </div>
                        </div>
                    )}

                    {activeTab === 'docs' && (
                        <section className="space-y-3 text-sm">
                            <SectionHeader title="Integration setup" desc="Available configuration in SIIFMART" />
                            <p>Open POS &amp; Retail Station, then Tender &amp; Connectivity. Enable mobile money and save the payment settings. Choose the payment channels for this market and save the gateway settings separately.</p>
                            <p>Cashiers record the provider reference and confirm payment manually. Enabling a channel does not connect a provider account.</p>
                            <p>API credentials and webhook subscriptions require a server integration. This console cannot issue tokens or register webhook endpoints.</p>
                        </section>
                    )}
                    {activeTab === 'api' && <SectionHeader title="API Credentials" desc="Server-side key management is unavailable in this console. Previously generated browser-only keys cannot authenticate requests." />}
                    {activeTab === 'webhooks' && <WebhookSubscriptionsPanel activeCountry={activeCountry} />}
                </div>
            </div>
        </div>
    );
}
