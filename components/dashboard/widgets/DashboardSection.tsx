import React from 'react';
interface DashboardSectionProps { title: string; icon: React.ElementType; children: React.ReactNode; className?: string }
export const DashboardSection = ({ title, icon: Icon, children, className = '' }: DashboardSectionProps) => <section className={`space-y-4 mb-6 ${className}`}>
    <div className="flex items-center gap-3"><Icon size={18} className="text-[var(--theme-text-secondary)]" aria-hidden="true" /><h2 className="text-lg font-semibold text-[var(--theme-text-primary)]">{title}</h2></div>
    {children}
</section>;
