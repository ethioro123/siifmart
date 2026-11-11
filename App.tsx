import { LegacyDashboardRedirect } from './components/dashboard/LegacyDashboardRedirect';
import React, { Suspense, lazy } from 'react';
import { HashRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { useStore } from './contexts/CentralStore';
import './utils/clearSession'; // Make clearSession available globally

// Components
import LoginPage from './components/LoginPage';
import Layout from './components/Layout';
import ProtectedRoute from './components/ProtectedRoute';
import { ModuleErrorBoundary } from './components/shared';

// Lazy-loaded Pages
const Dashboard = lazy(() => import('./pages/Dashboard'));
const POSTerminal = lazy(() => import('./pages/POSTerminal'));
const Inventory = lazy(() => import('./pages/Inventory'));
const NetworkView = lazy(() => import('./pages/NetworkView'));
const SettingsPage = lazy(() => import('./pages/Settings'));
const Roadmap = lazy(() => import('./pages/Roadmap'));
const Procurement = lazy(() => import('./pages/Procurement'));
const Approvals = lazy(() => import('./pages/Approvals'));
const PurchaseRequests = lazy(() => import('./pages/PurchaseRequests'));
const Customers = lazy(() => import('./pages/Customers'));
const SalesHistory = lazy(() => import('./pages/SalesHistory'));
const Employees = lazy(() => import('./pages/Employees'));
const Fulfillment = lazy(() => import('./pages/Fulfillment'));
const Merchandising = lazy(() => import('./pages/Merchandising'));
const OnlineStoreManagement = lazy(() => import('./pages/OnlineStoreManagement'));
const Financials = lazy(() => import('./pages/Financials'));
const LocationSelect = lazy(() => import('./pages/LocationSelect'));
const Profile = lazy(() => import('./pages/Profile'));
const MigrationPanel = lazy(() => import('./pages/MigrationPanel'));

// Fallback loader for code splitting
function ModuleLoader() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[50vh] p-8 text-center select-none">
      <div className="relative mb-3">
        <div className="w-7 h-7 rounded-full border-2 border-[var(--theme-border-subtle)] border-t-[var(--theme-primary)] animate-spin" />
      </div>
      <p className="text-[11px] text-[var(--theme-text-muted)] font-mono uppercase tracking-[0.2em]">
        Loading Module...
      </p>
    </div>
  );
}


import { native } from './utils/native';
import { runAutoMigration } from './utils/autoMigrate';
import { useCapacitor } from './hooks/useCapacitor';
import { getRoleDashboardRoute } from './utils/roleDashboard';

import { useData } from './contexts/DataContext';
import { systemConfigService } from './services/supabase.service';
import { initializeAvatarsBucket } from './services/imageStorage.service';
import StagingEnvironmentBanner from './components/StagingEnvironmentBanner';
import Logo from './components/Logo';
import AppleBootProgress from './components/AppleBootProgress';

export default function App() {
  useCapacitor();
  const { user, loading } = useStore();
  const { activeSite, cleanupAdminProducts, isDataInitialLoading, loadError, loadingProgress, settings } = useData();

  const [bootFinished, setBootFinished] = React.useState(false);
  const [bootFading, setBootFading] = React.useState(false);

  const isDataReady = !loading && (!user || !isDataInitialLoading);

  React.useEffect(() => {
    const isStaging = import.meta.env.MODE === 'staging';
    document.documentElement.style.setProperty('--app-top-inset', isStaging ? '1.5rem' : '0px');
  }, []);

  // Sync document title and brand accent color from system configuration
  React.useEffect(() => {
    if (settings?.storeName) {
      document.title = `${settings.storeName} | Retail & Warehouse System`;
    }
    if (settings?.brandColor) {
      document.documentElement.style.setProperty('--brand-accent', settings.brandColor);
      document.documentElement.style.setProperty('--color-accent', settings.brandColor);
    }
  }, [settings?.storeName, settings?.brandColor]);

  React.useEffect(() => {
    if (native.isNative()) {
      native.toast('Welcome to SIIFMART Native App');
    }

    // Run auto-migration once
    runAutoMigration();
  }, []);

  // Keyboard shortcut: Ctrl+Shift+H (or Cmd+Shift+H on Mac) to cleanup HQ products
  React.useEffect(() => {
    const handleKeyPress = (e: KeyboardEvent) => {
      // Check for Ctrl+Shift+H or Cmd+Shift+H
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'H') {
        e.preventDefault();
        console.log('🧹 Triggering Admin products cleanup...');
        cleanupAdminProducts();
      }
    };

    window.addEventListener('keydown', handleKeyPress);
    return () => window.removeEventListener('keydown', handleKeyPress);
  }, [cleanupAdminProducts]);

  // Prevent scaling, pinch-to-zoom, and trackpad zoom on mobile/hybrid browsers
  React.useEffect(() => {
    const preventPinchZoom = (e: TouchEvent) => {
      if (e.touches.length > 1) {
        e.preventDefault();
      }
    };

    const preventWheelZoom = (e: WheelEvent) => {
      if (e.ctrlKey) {
        e.preventDefault();
      }
    };

    document.addEventListener('touchstart', preventPinchZoom, { passive: false });
    document.addEventListener('touchmove', preventPinchZoom, { passive: false });
    document.addEventListener('wheel', preventWheelZoom, { passive: false });

    return () => {
      document.removeEventListener('touchstart', preventPinchZoom);
      document.removeEventListener('touchmove', preventPinchZoom);
      document.removeEventListener('wheel', preventWheelZoom);
    };
  }, []);
  // Initial Auth/Data Startup Screen
  if (!bootFinished) {
    const progressPercent = loadingProgress?.total > 0
      ? Math.round((loadingProgress.loaded / loadingProgress.total) * 100)
      : 0;

    return (
      <div
        className={`min-h-screen bg-[var(--theme-bg-app)] text-[var(--theme-text-primary)] flex flex-col items-center justify-center p-6 select-none transition-all duration-200 ${
          bootFading ? 'opacity-0 scale-[0.99] pointer-events-none' : 'opacity-100 scale-100'
        }`}
      >
        {/* Brand Display — Pure, Simple, Elegant Presentation */}
        <div className="flex flex-col items-center text-center">
          <Logo variant="stacked" size={56} />
        </div>

        {/* Minimal Precision Progress Bar */}
        <AppleBootProgress
          isReady={isDataReady && !loadError}
          realProgress={progressPercent}
          hasError={Boolean(loadError)}
          onComplete={() => {
            setBootFading(true);
            setTimeout(() => setBootFinished(true), 220);
          }}
        />

        {/* Error Display with Retry */}
        {loadError && (
          <div className="mt-8 p-4 border border-[var(--theme-status-danger-border)] rounded-2xl max-w-sm w-full text-center bg-[var(--theme-status-danger-bg)] animate-in fade-in">
            <p className="text-xs text-[var(--theme-status-danger-text)] mb-3 leading-relaxed">{loadError}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-1.5 bg-[var(--theme-primary)] text-[var(--theme-primary-text)] text-xs font-semibold rounded-xl transition-all hover:bg-[var(--theme-primary-hover)] active:scale-95 cursor-pointer shadow-xs"
            >
              Retry
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <Router>
      <StagingEnvironmentBanner />
      {!user ? (
        <LoginPage />
      ) : (
        <Layout>
          <Suspense fallback={<ModuleLoader />}>
            <Routes>
            {/* Dashboard - Accessible by all authenticated users, content strictly scoped by role & active site */}
            <Route path="/" element={
              <ProtectedRoute>
                <Navigate to={getRoleDashboardRoute(user?.role, activeSite?.type)} replace />
              </ProtectedRoute>
            } />
            <Route path="/dashboard" element={<ProtectedRoute><ModuleErrorBoundary moduleName="Dashboard"><Dashboard /></ModuleErrorBoundary></ProtectedRoute>} />

            {/* Admin Dashboard - CEO Only */}
            <Route path="/admin" element={<LegacyDashboardRedirect />} />

            <Route path="/site-command" element={<LegacyDashboardRedirect />} />
            <Route path="/group-command" element={<LegacyDashboardRedirect />} />
            <Route path="/country-command" element={<LegacyDashboardRedirect />} />

            {/* Regional Operations Command - Regional Operations Manager & Regional Department Managers */}
            <Route path="/regional-ops" element={<LegacyDashboardRedirect />} />

            {/* POS - Cashiers, Store Managers, Shift Leads (Till checkout locked to authorized checkout roles) */}
            <Route path="/pos" element={
              <ProtectedRoute module="pos" permission="PROCESS_SALE">
                <ModuleErrorBoundary moduleName="POS">
                  <POSTerminal />
                </ModuleErrorBoundary>
              </ProtectedRoute>
            } />
            <Route path="/pos/terminal" element={<Navigate to="/pos" replace />} />

            {/* Store Operations Center - Store staff only, NOT group_ceo */}
            <Route path="/pos-dashboard" element={<LegacyDashboardRedirect />} />

            {/* Sales History - Managers, Admins, Auditors */}
            <Route path="/sales" element={
              <ProtectedRoute module="sales">
                <ModuleErrorBoundary moduleName="Sales History">
                  <SalesHistory />
                </ModuleErrorBoundary>
              </ProtectedRoute>
            } />

            {/* Inventory - WMS, Managers, Admins, Auditors */}
            <Route path="/inventory" element={
              <ProtectedRoute module="inventory">
                <ModuleErrorBoundary moduleName="Inventory">
                  <Inventory />
                </ModuleErrorBoundary>
              </ProtectedRoute>
            } />

            {/* Network Inventory - All authenticated users can view */}
            <Route path="/network-inventory" element={
              <ProtectedRoute module="inventory">
                <ModuleErrorBoundary moduleName="Network View">
                  <NetworkView />
                </ModuleErrorBoundary>
              </ProtectedRoute>
            } />

            {/* Warehouse Operations - WMS, Pickers, Drivers, Admins */}
            <Route path="/wms-ops" element={
              <ProtectedRoute module="warehouse">
                <ModuleErrorBoundary moduleName="Fulfillment">
                  <Fulfillment />
                </ModuleErrorBoundary>
              </ProtectedRoute>
            } />

            {/* Warehouse Operations */}
            <Route path="/wms-dashboard" element={<LegacyDashboardRedirect />} />

            {/* Procurement - WMS, Managers, Admins */}
            <Route path="/procurement" element={
              <ProtectedRoute module="procurement">
                <ModuleErrorBoundary moduleName="Procurement">
                  <Procurement />
                </ModuleErrorBoundary>
              </ProtectedRoute>
            } />

            <Route path="/approvals" element={<ProtectedRoute><ModuleErrorBoundary moduleName="Approvals"><Approvals /></ModuleErrorBoundary></ProtectedRoute>} />
            <Route path="/purchase-requests" element={
              <ProtectedRoute>
                <ModuleErrorBoundary moduleName="Purchase Requests">
                  <PurchaseRequests />
                </ModuleErrorBoundary>
              </ProtectedRoute>
            } />

            {/* Pricing - Managers, Admins */}
            <Route path="/pricing" element={
              <ProtectedRoute module="pricing">
                <ModuleErrorBoundary moduleName="Merchandising">
                  <Merchandising />
                </ModuleErrorBoundary>
              </ProtectedRoute>
            } />

            {/* Internal warehouse and distribution center online order desk */}
            <Route path="/online-store" element={
              <ProtectedRoute module="warehouse">
                <ModuleErrorBoundary moduleName="Online Operations">
                  <OnlineStoreManagement />
                </ModuleErrorBoundary>
              </ProtectedRoute>
            } />

            {/* Finance - HR, Admins, Auditors */}
            <Route path="/finance" element={
              <ProtectedRoute module="finance">
                <ModuleErrorBoundary moduleName="Financials">
                  <Financials />
                </ModuleErrorBoundary>
              </ProtectedRoute>
            } />

            {/* Customers - POS, Managers, Admins */}
            <Route path="/customers" element={
              <ProtectedRoute module="customers">
                <ModuleErrorBoundary moduleName="Customers">
                  <Customers />
                </ModuleErrorBoundary>
              </ProtectedRoute>
            } />


            {/* Settings - HR, Admins */}
            <Route path="/settings" element={
              <ProtectedRoute module="settings">
                <ModuleErrorBoundary moduleName="Settings">
                  <SettingsPage />
                </ModuleErrorBoundary>
              </ProtectedRoute>
            } />

            {/* Roadmap/Brainstorm Canvas - CEO ONLY */}
            <Route path="/roadmap" element={
              <ProtectedRoute module="admin">
                <ModuleErrorBoundary moduleName="Roadmap">
                  <Roadmap />
                </ModuleErrorBoundary>
              </ProtectedRoute>
            } />

            {/* Employees - HR, Managers, Admins */}
            <Route path="/employees" element={
              <ProtectedRoute module="employees">
                <ModuleErrorBoundary moduleName="Employees">
                  <Employees />
                </ModuleErrorBoundary>
              </ProtectedRoute>
            } />

            {/* My Profile - All authenticated users */}
            <Route path="/profile" element={
              <ProtectedRoute module="profile">
                <ModuleErrorBoundary moduleName="Profile">
                  <Profile />
                </ModuleErrorBoundary>
              </ProtectedRoute>
            } />

            {/* Migration Panel - CEO Only */}
            <Route path="/migration" element={
              <ProtectedRoute module="settings">
                <ModuleErrorBoundary moduleName="Migration">
                  <MigrationPanel />
                </ModuleErrorBoundary>
              </ProtectedRoute>
            } />

            {/* Location Selection - CEO Only (for Context Switching) */}
            <Route path="/location-select" element={
              <ProtectedRoute module="admin">
                <ModuleErrorBoundary moduleName="Location Select">
                  <LocationSelect />
                </ModuleErrorBoundary>
              </ProtectedRoute>
            } />

            {/* Redirect /login to dashboard if already authenticated */}
            <Route path="/login" element={<Navigate to="/" replace />} />

            <Route path="*" element={<div className="text-center pt-20 text-[var(--theme-text-muted)]">Module Access Restricted or Not Found</div>} />
          </Routes>
        </Suspense>
      </Layout>
      )}
    </Router>
  );
}
