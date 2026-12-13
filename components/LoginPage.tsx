import { APP_VERSION } from '../lib/app-version';
import { StagingDevicePairing } from './login/StagingDevicePairing';
import { ThemeSelector } from './ThemeSelector';
import React, { Suspense, lazy, useState } from 'react';
import { Lock, Mail, AlertCircle, Loader, Eye, EyeOff, ArrowLeft, CheckCircle, Crown } from 'lucide-react';
import { useStore } from '../contexts/CentralStore';
import { useData } from '../contexts/DataContext';
import { authService } from '../services/auth.service';
import { logger } from '../utils/logger';
import Logo from './Logo';
import { useStagingAccounts, useStagingQuickLogin } from '../hooks/useStagingQuickLogin';
import { isStagingQuickLoginAvailable } from '../utils/stagingQuickLogin';

const KenyanQuickLogin = lazy(() =>
  import('./login/KenyanQuickLogin').then(m => ({ default: m.KenyanQuickLogin }))
);
const CountryQuickLoginPanel = lazy(() =>
  import('./login/CountryQuickLoginPanel').then(m => ({ default: m.CountryQuickLoginPanel }))
);

type Mode = 'login' | 'forgot';

export default function LoginPage() {
  const { login } = useStore();
  const { settings } = useData();
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const quickLogin = useStagingQuickLogin();
  const { data: stagingAccounts = [] } = useStagingAccounts();
  const stagingExecutive = stagingAccounts.find(account => account.country === 'GLOBAL');
  const stagingKeRegionalMgr = stagingAccounts.find(
    account => account.country === 'KE' && account.roleId === 'regional_operations_manager'
  );
  const stagingEtRegionalMgr = stagingAccounts.find(
    account => account.country === 'ET' && account.roleId === 'regional_operations_manager'
  );
  const stagingKeRegionalFinMgr = stagingAccounts.find(
    account => account.country === 'KE' && account.roleId === 'regional_finance_manager'
  );
  const stagingEtRegionalFinMgr = stagingAccounts.find(
    account => account.country === 'ET' && account.roleId === 'regional_finance_manager'
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);

    try {
      if (mode === 'login') {
        const success = await login(email, password);
        if (success) {
          window.location.hash = '#/';
        } else {
          setError('Invalid credentials. Please check your email/username and password.');
        }
      } else if (mode === 'forgot') {
        await authService.resetPassword(email);
        setSuccess('Password reset email sent! Check your inbox.');
      }
    } catch (err: any) {
      logger.error('LoginPage', 'Auth error:', err);
      setError(err.message || 'Authentication failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setError('');
    setSuccess('');
    setPassword('');
  };

  const handleQuickLogin = async (quickEmail: string) => {
    setEmail(quickEmail);
    setPassword('');
    setError('');
    setSuccess('');
    setLoading(true);

    try {
      await quickLogin.mutateAsync(quickEmail);
      window.location.hash = '#/';
    } catch (err: any) {
      logger.error('LoginPage', 'Quick login error:', err);
      setError(err.message || 'Authentication failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const stagingAvailable = isStagingQuickLoginAvailable();

  return (
    <div
      className="fixed inset-0 h-[100dvh] w-full overflow-y-auto overscroll-contain bg-[var(--theme-bg-app)] transition-colors duration-300"
    >

      {/* Theme Switcher Icon */}
      <div className="fixed right-3 sm:right-6 z-20" style={{ top: 'max(env(safe-area-inset-top, 0px), 0.75rem)' }}>
        <ThemeSelector variant="icon" />
      </div>

      {/* Main 3-Column Layout: Left (Ethiopia) | Center (Login) | Right (Kenya) */}
      <div
        className="min-h-full w-full max-w-[1380px] mx-auto flex flex-col lg:flex-row items-center justify-center gap-4 xl:gap-6 relative z-10 px-4"
        style={{
          paddingTop: 'max(env(safe-area-inset-top, 0px), 0.75rem)',
          paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 0.75rem)'
        }}
      >

        {/* Left: Ethiopian Quick Logins (Desktop, Staging only) */}
        {mode === 'login' && stagingAvailable && (
          <div className="hidden lg:block shrink-0">
            <Suspense fallback={null}>
              <CountryQuickLoginPanel
                country="ET"
                title="Ethiopia Staging Roles"
                onSelectAccount={handleQuickLogin}
                disabled={loading}
              />
            </Suspense>
          </div>
        )}

        {/* Center: Main Login Card */}
        <div className="max-w-[420px] w-full shrink-0 ui-panel p-5 sm:p-9 relative z-10 shadow-xl sm:shadow-2xl transition-colors duration-300">

          {/* Header Branding section */}
          <div className="flex flex-col items-center justify-center mb-4 sm:mb-6">
            <div className="mb-1.5 sm:mb-2 select-none flex flex-col items-center">
              <Logo variant="stacked" size={34} className="justify-center" />
            </div>
            <p className="text-[10px] text-[var(--theme-text-secondary)] uppercase tracking-[0.25em] font-bold mt-1 select-none text-center px-4">
              {mode === 'login' ? (settings?.slogan || 'Operations Access Portal') : 'Security Recovery'}
            </p>
          </div>

          {/* Quick Login for Staging Key Leadership (CEO & Regional Managers) on localhost */}
          {mode === 'login' && stagingAvailable && (
            <div className="mb-4 space-y-1.5">
              {stagingExecutive && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleQuickLogin(stagingExecutive.email)}
                  className="w-full py-2 px-3 rounded-xl bg-[var(--theme-status-warning-bg)] border border-[var(--theme-status-warning-border)] text-[var(--theme-status-warning-text)] text-xs font-semibold flex items-center justify-between transition-all active:scale-[0.99] cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <Crown size={14} className="text-[var(--theme-status-warning-text)] shrink-0" />
                    <div className="text-left">
                      <span className="font-bold text-[var(--theme-text-primary)] block leading-tight">{stagingExecutive.name || 'Dr. Shukri Idriss'}</span>
                      <span className="text-[10px] text-[var(--theme-status-warning-text)] font-semibold block">Group Chief Executive Officer • Rank L1</span>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono opacity-70 shrink-0">Global HQ</span>
                </button>
              )}

              {(stagingKeRegionalMgr || stagingEtRegionalMgr) && (
                <div className="grid grid-cols-2 gap-1.5">
                  {stagingKeRegionalMgr && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => handleQuickLogin(stagingKeRegionalMgr.email)}
                      className="py-1.5 px-2.5 rounded-xl bg-[var(--theme-status-info-bg)] border border-[var(--theme-status-info-border)] text-[var(--theme-status-info-text)] text-[11px] font-semibold flex items-center justify-between transition-all active:scale-[0.99] cursor-pointer"
                      title={`Quick Login: ${stagingKeRegionalMgr.name} (${stagingKeRegionalMgr.role})`}
                    >
                      <div className="flex flex-col items-start min-w-0 pr-1 text-left">
                        <div className="flex items-center gap-1">
                          <span className="text-xs">🇰🇪</span>
                          <span className="font-bold truncate text-[var(--theme-text-primary)]">{stagingKeRegionalMgr.name || 'Kamau Ndenga'}</span>
                        </div>
                        <span className="text-[9.5px] text-[var(--theme-text-secondary)] truncate">Regional Ops Manager • L4</span>
                      </div>
                      <span className="text-[9px] font-mono opacity-70 shrink-0">Nairobi</span>
                    </button>
                  )}
                  {stagingEtRegionalMgr && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => handleQuickLogin(stagingEtRegionalMgr.email)}
                      className="py-1.5 px-2.5 rounded-xl bg-[var(--theme-status-info-bg)] border border-[var(--theme-status-info-border)] text-[var(--theme-status-info-text)] text-[11px] font-semibold flex items-center justify-between transition-all active:scale-[0.99] cursor-pointer"
                      title={`Quick Login: ${stagingEtRegionalMgr.name} (${stagingEtRegionalMgr.role})`}
                    >
                      <div className="flex flex-col items-start min-w-0 pr-1 text-left">
                        <div className="flex items-center gap-1">
                          <span className="text-xs">🇪🇹</span>
                          <span className="font-bold truncate text-[var(--theme-text-primary)]">{stagingEtRegionalMgr.name || 'Henok Tadesse'}</span>
                        </div>
                        <span className="text-[9.5px] text-[var(--theme-text-secondary)] truncate">Regional Ops Manager • L4</span>
                      </div>
                      <span className="text-[9px] font-mono opacity-70 shrink-0">Addis</span>
                    </button>
                  )}
                </div>
              )}

              {(stagingKeRegionalFinMgr || stagingEtRegionalFinMgr) && (
                <div className="grid grid-cols-2 gap-1.5">
                  {stagingKeRegionalFinMgr && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => handleQuickLogin(stagingKeRegionalFinMgr.email)}
                      className="py-1.5 px-2.5 rounded-xl bg-[var(--theme-status-success-bg)] border border-[var(--theme-status-success-border)] text-[var(--theme-status-success-text)] text-[11px] font-semibold flex items-center justify-between transition-all active:scale-[0.99] cursor-pointer"
                      title={`Quick Login: ${stagingKeRegionalFinMgr.name} (${stagingKeRegionalFinMgr.role})`}
                    >
                      <div className="flex flex-col items-start min-w-0 pr-1 text-left">
                        <div className="flex items-center gap-1">
                          <span className="text-xs">🇰🇪</span>
                          <span className="font-bold truncate text-[var(--theme-text-primary)]">{stagingKeRegionalFinMgr.name || 'Timothy Cheruiyot'}</span>
                        </div>
                        <span className="text-[9.5px] text-[var(--theme-text-secondary)] truncate">Regional Finance Mgr • L5</span>
                      </div>
                      <span className="text-[9px] font-mono opacity-70 shrink-0">{stagingKeRegionalFinMgr.regionCode || 'Nairobi'}</span>
                    </button>
                  )}
                  {stagingEtRegionalFinMgr && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => handleQuickLogin(stagingEtRegionalFinMgr.email)}
                      className="py-1.5 px-2.5 rounded-xl bg-[var(--theme-status-success-bg)] border border-[var(--theme-status-success-border)] text-[var(--theme-status-success-text)] text-[11px] font-semibold flex items-center justify-between transition-all active:scale-[0.99] cursor-pointer"
                      title={`Quick Login: ${stagingEtRegionalFinMgr.name} (${stagingEtRegionalFinMgr.role})`}
                    >
                      <div className="flex flex-col items-start min-w-0 pr-1 text-left">
                        <div className="flex items-center gap-1">
                          <span className="text-xs">🇪🇹</span>
                          <span className="font-bold truncate text-[var(--theme-text-primary)]">{stagingEtRegionalFinMgr.name || 'Almaz Ayana'}</span>
                        </div>
                        <span className="text-[9.5px] text-[var(--theme-text-secondary)] truncate">Regional Finance Mgr • L5</span>
                      </div>
                      <span className="text-[9px] font-mono opacity-70 shrink-0">{stagingEtRegionalFinMgr.regionCode || 'Addis'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="mb-4 p-3 sm:p-4 bg-[var(--theme-status-danger-bg)] border border-[var(--theme-status-danger-border)] rounded-2xl flex items-start gap-3 text-[var(--theme-status-danger-text)] text-xs leading-relaxed animate-fade-in">
              <AlertCircle size={16} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="mb-4 p-3 sm:p-4 bg-[var(--theme-status-success-bg)] border border-[var(--theme-status-success-border)] rounded-2xl flex items-start gap-3 text-[var(--theme-status-success-text)] text-xs leading-relaxed animate-fade-in">
              <CheckCircle size={16} className="shrink-0 mt-0.5" />
              <span>{success}</span>
            </div>
          )}

          {mode === 'login' && <StagingDevicePairing />}
          <form onSubmit={handleSubmit} className="space-y-3.5 sm:space-y-5">
            <div>
              <label className="block text-xs font-semibold text-[var(--theme-text-secondary)] uppercase tracking-wider mb-1.5 sm:mb-2 select-none">
                Email Address
              </label>
              <div className="relative">
                <input
                  type="email"
                  inputMode="email"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] hover:border-[var(--theme-border-focus)] rounded-2xl px-4 py-3 sm:py-3.5 pl-11 text-[var(--theme-text-primary)] placeholder:text-[var(--theme-text-muted)] focus:border-[var(--theme-border-focus)] focus:ring-2 focus:ring-[var(--theme-border-focus)]/20 focus:outline-none transition-colors duration-200 text-sm min-h-12"
                  placeholder="name@company.com"
                  required
                />
                <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--theme-text-muted)] pointer-events-none" size={16} />
              </div>
            </div>

            {mode !== 'forgot' && (
              <div>
                <div className="flex justify-between items-center mb-1.5 sm:mb-2 select-none">
                  <label className="block text-xs font-semibold text-[var(--theme-text-secondary)] uppercase tracking-wider">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => { setMode('forgot'); resetForm(); }}
                    className="text-xs font-semibold text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] transition-colors cursor-pointer"
                  >
                    Forgot?
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] hover:border-[var(--theme-border-focus)] rounded-2xl px-4 py-3 sm:py-3.5 pl-11 pr-12 text-[var(--theme-text-primary)] placeholder:text-[var(--theme-text-muted)] focus:border-[var(--theme-border-focus)] focus:ring-2 focus:ring-[var(--theme-border-focus)]/20 focus:outline-none transition-colors duration-200 text-sm min-h-12"
                    placeholder="••••••••"
                    required
                  />
                  <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--theme-text-muted)] pointer-events-none" size={16} />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-center rounded-xl text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] transition-colors cursor-pointer touch-manipulation"
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-[var(--theme-primary)] hover:bg-[var(--theme-primary-hover)] active:scale-[0.98] text-[var(--theme-primary-text)] font-semibold min-h-12 py-3 rounded-2xl transition-colors duration-200 flex items-center justify-center gap-2 mt-4 sm:mt-6 shadow-sm hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed select-none cursor-pointer touch-manipulation"
            >
              {loading ? (
                <>
                  <Loader className="animate-spin" size={18} />
                  <span>{mode === 'forgot' ? 'Sending...' : 'Signing In...'}</span>
                </>
              ) : (
                <span>{mode === 'login' ? 'Sign In' : 'Send Reset Link'}</span>
              )}
            </button>

            {/* Mode switching links */}
            <div className="flex flex-col gap-3 mt-3 sm:mt-5 text-center select-none">
              {mode === 'login' && (
                <div className="text-xs text-[var(--theme-text-secondary)] leading-normal">
                  Need access? Contact your systems manager.
                </div>
              )}
              {mode === 'forgot' && (
                <button
                  type="button"
                  onClick={() => { setMode('login'); resetForm(); }}
                  className="text-xs font-semibold text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft size={14} />
                  Back to Sign In
                </button>
              )}
            </div>
          </form>

          {/* Mobile-only collapsible quick login panel (Staging only) */}
          {mode === 'login' && stagingAvailable && (
            <div className="lg:hidden mt-4">
              <Suspense fallback={null}>
                <KenyanQuickLogin
                  onSelectAccount={handleQuickLogin}
                  disabled={loading}
                />
              </Suspense>
            </div>
          )}

          <div className="mt-4 pt-3 sm:mt-7 sm:pt-5 border-t border-[var(--theme-border-subtle)] text-center select-none">
            <p className="text-[10px] text-[var(--theme-text-secondary)] font-bold tracking-[0.16em] uppercase">SIIFMART Operations v{APP_VERSION}</p>
          </div>
        </div>

        {/* Right: Kenyan Quick Logins (Desktop, Staging only) */}
        {mode === 'login' && stagingAvailable && (
          <div className="hidden lg:block shrink-0">
            <Suspense fallback={null}>
              <CountryQuickLoginPanel
                country="KE"
                title="Kenya Staging Roles"
                onSelectAccount={handleQuickLogin}
                disabled={loading}
              />
            </Suspense>
          </div>
        )}
      </div>
    </div>
  );
}
