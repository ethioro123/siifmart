import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Building2, Users, Wallet, ShoppingBag, Settings, Tags } from 'lucide-react';
import { canAccessModule } from '../../utils/permissions';
import type { UserRole } from '../../types';
import type { useTerritoryOverview } from '../../hooks/useTerritoryOverview';
import { summarizeOperatingRows } from '../../utils/dashboardAnalytics';

const linkStyle =
    'min-h-11 flex items-center justify-between gap-3 rounded-xl px-3 py-3 hover:bg-[var(--theme-bg-card-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]';

const workspaces = [
    { to: '/employees', module: 'employees', label: 'People & leadership', detail: 'Employees, reporting lines and hiring', icon: Users },
    { to: '/finance', module: 'finance', label: 'Finance', detail: 'Budgets, expenses and financial reviews', icon: Wallet },
    { to: '/procurement', module: 'procurement', label: 'Procurement', detail: 'Purchase orders and supplier management', icon: ShoppingBag },
    { to: '/pricing', module: 'pricing', label: 'Commercial', detail: 'Products, prices and merchandising reviews', icon: Tags },
    { to: '/settings', module: 'settings', label: 'Country settings', detail: 'Locations, sites and regional administration', icon: Settings },
];

export function CountryManagementLinks({ role }: { role?: UserRole }) {
    return (
        <section aria-label="Country management" className="rounded-3xl bg-[var(--theme-bg-subtle)] p-5 sm:p-6">
            <h2 className="text-lg font-semibold">Manage your country</h2>
            <p className="mt-1 text-sm text-[var(--theme-text-secondary)]">
                Open a department workspace. Its existing permissions and approval checks apply.
            </p>
            <nav aria-label="Country departments" className="mt-3 grid gap-x-6 sm:grid-cols-2">
                {workspaces
                    .filter(item => canAccessModule(role, item.module))
                    .map(({ to, label, detail, icon: Icon }) => (
                        <Link key={to} to={to} className={linkStyle}>
                            <Icon size={20} aria-hidden="true" className="shrink-0 text-[var(--theme-text-secondary)]" />
                            <span className="flex-1">
                                <span className="block font-medium">{label}</span>
                                <span className="block text-sm text-[var(--theme-text-secondary)]">{detail}</span>
                            </span>
                            <ArrowRight size={16} aria-hidden="true" />
                        </Link>
                    ))}
            </nav>
        </section>
    );
}

export function CountryRegionComparison({
    data,
    currency,
}: {
    data: ReturnType<typeof useTerritoryOverview>;
    currency: string;
}) {
    return (
        <section aria-label="Regional performance" className="space-y-3">
            <h2 className="text-lg font-semibold">Regional performance</h2>
            <p className="text-sm text-[var(--theme-text-secondary)]">
                Regional facility totals. Country headquarters without a regional assignment are excluded.
            </p>
            <div className="overflow-x-auto rounded-3xl bg-[var(--theme-bg-subtle)] p-2 sm:p-4">
                <table className="w-full text-left text-sm">
                    <caption className="sr-only">Compare all regions in this country</caption>
                    <thead className="text-[var(--theme-text-secondary)]">
                        <tr>
                            {[
                                'Region',
                                `Today sales (${currency})`,
                                `Month sales (${currency})`,
                                'Active facility staff',
                                'Stock health',
                                'Pending receiving',
                                'Low-stock items',
                                'Escalated POs',
                                'Variances',
                                'Workspace',
                            ].map(label => (
                                <th key={label} scope="col" className="px-3 py-3 font-medium whitespace-nowrap">
                                    {label}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {data.regionalSummaries.map(({ region, rows }) => {
                            const rollup = summarizeOperatingRows(rows, [region]);
                            return (
                                <tr key={region.code} className="border-t border-[var(--theme-border)]">
                                    <th scope="row" className="px-3 py-3 font-medium">
                                        <span className="block">{region.name}</span>
                                        <span className="text-xs font-normal text-[var(--theme-text-secondary)]">
                                            {region.code} · {region.status}
                                        </span>
                                    </th>
                                    <td className="px-3 py-3 font-mono tabular-nums">{rollup.todaySales.toLocaleString()}</td>
                                    <td className="px-3 py-3 font-mono tabular-nums">{rollup.monthlySales.toLocaleString()}</td>
                                    <td className="px-3 py-3 font-mono tabular-nums">{rollup.staffCount.toLocaleString()}</td>
                                    <td className="px-3 py-3 font-mono tabular-nums">
                                        {rollup.stockHealthPct !== null ? `${rollup.stockHealthPct}%` : '—'}
                                    </td>
                                    <td className="px-3 py-3 font-mono tabular-nums">{rollup.pendingReceives.toLocaleString()}</td>
                                    <td className="px-3 py-3 font-mono tabular-nums">{rollup.lowStock.toLocaleString()}</td>
                                    <td className="px-3 py-3 font-mono tabular-nums">{rollup.escalatedPoCount.toLocaleString()}</td>
                                    <td className="px-3 py-3 font-mono tabular-nums">{rollup.varianceShiftCount.toLocaleString()}</td>
                                    <td className="px-3 py-2">
                                        <Link
                                            className={linkStyle}
                                            to={`/regional-ops?regionCode=${encodeURIComponent(region.code)}`}
                                            aria-label={`Open ${region.name} Regional Dashboard`}
                                        >
                                            <Building2 size={16} aria-hidden="true" />
                                            Open
                                            <ArrowRight size={16} aria-hidden="true" />
                                        </Link>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </section>
    );
}
