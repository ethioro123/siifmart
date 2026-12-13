import { ApprovalInboxNotice } from './approvals/ApprovalInboxNotice';
import { TerminalStatusNotice } from './TerminalStatusNotice';
import React, { useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import TopBar from './TopBar';
import NetworkStatusIndicator from './NetworkStatusIndicator';
import { DesktopUpdateBanner } from './DesktopUpdateBanner';
import { GhostModeBanner } from './GhostModeBanner';
import { useData } from '../contexts/DataContext';
import { useStore } from '../contexts/CentralStore';
import { getRoleDashboardRoute } from '../utils/roleDashboard';
import { native } from '../utils/native';
import { useOperationalDataDemand } from '../hooks/useOperationalDataDemand';

export default function Layout({ children }: { children?: React.ReactNode }) {
  const { activeSite } = useData();
  const { user } = useStore();
  const navigate = useNavigate();
  const location = useLocation();
  useOperationalDataDemand(!['/', '/dashboard', '/admin', '/site-command', '/group-command', '/country-command', '/regional-ops'].includes(location.pathname));
  const isFulfillment = location.pathname === '/wms-ops';
  const isStoreDashboard = location.pathname === '/dashboard' && activeSite?.type === 'Store';
  const hasMounted = useRef(false);
  const prevSiteIdRef = useRef<string | undefined>(activeSite?.id);

  useEffect(() => {
    // Initial hydration: record initial site once it resolves, do not redirect
    if (!prevSiteIdRef.current) {
      prevSiteIdRef.current = activeSite?.id;
      return;
    }

    // Only redirect when switching from an existing site to a DIFFERENT site
    if (activeSite?.id && activeSite.id !== prevSiteIdRef.current) {
      prevSiteIdRef.current = activeSite.id;
      const targetRoute = getRoleDashboardRoute(user?.role, activeSite.type);
      navigate(targetRoute);
    }
  }, [activeSite, user?.role, navigate]);


  return (
    <div className="flex h-[100dvh] min-h-[100dvh] text-[var(--theme-text-primary)] text-[var(--theme-text-muted)] font-sans overflow-hidden transition-colors duration-300" style={{ backgroundColor: 'var(--bg-app)', paddingTop: import.meta.env.MODE === 'staging' ? 'calc(1.5rem + env(safe-area-inset-top, 0px))' : undefined, '--app-top-inset': import.meta.env.MODE === 'staging' ? '1.5rem' : '0px' } as React.CSSProperties}>
      <NetworkStatusIndicator />
      <DesktopUpdateBanner />
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <GhostModeBanner />
        <TopBar />
        <main className={`flex-1 min-w-0 overflow-y-auto overscroll-contain ${isFulfillment ? 'p-2 sm:p-4 lg:p-6 pb-[max(env(safe-area-inset-bottom,0px),1rem)] md:pb-6' : isStoreDashboard ? 'p-2 sm:p-3 lg:p-4 pb-[max(env(safe-area-inset-bottom,0px),0.75rem)] md:pb-4' : 'p-3 sm:p-4 lg:p-6 pb-[max(env(safe-area-inset-bottom,0px),1rem)] md:pb-6'}`}>
          <div className="w-full min-w-0 flex flex-col gap-3 sm:gap-5">
            <TerminalStatusNotice />
            <ApprovalInboxNotice />
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
