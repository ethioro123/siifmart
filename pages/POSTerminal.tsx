import React, { useEffect } from 'react';
import '../styles/pos-terminal.css';
import '../styles/workspace-modals.css';
import { useLocation, useNavigate } from 'react-router-dom';
import { useData } from '../contexts/DataContext';
import { useLanguage } from '../contexts/LanguageContext';
import { POSProvider, usePOS } from '../components/pos/POSContext';
import { POSProductGrid } from '../components/pos/POSProductGrid';
import { POSCartPanel } from '../components/pos/POSCartPanel';
import { POSModals } from '../components/pos/POSModals';
import { Store } from 'lucide-react';
import Logo from '../components/Logo';
import { WorkspaceModalDesignProvider } from '../components/Modal';
import { pos } from '../utils/translations/pos';
import { registerTranslationNamespace } from '../utils/translations/registry';

registerTranslationNamespace('pos', pos as Record<string, unknown>);

const POSTerminalContent: React.FC = () => {
  const { needsStoreSelection, setReturnSearchId, setIsReturnModalOpen } = usePOS();
  const { sites, setActiveSite } = useData();
  const { t } = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const returnReference = new URLSearchParams(location.search).get('return');
    if (!returnReference) return;
    setReturnSearchId(returnReference);
    setIsReturnModalOpen(true);
    const nextParams = new URLSearchParams(location.search);
    nextParams.delete('return');
    const query = nextParams.toString();
    navigate({ pathname: location.pathname, search: query ? `?${query}` : '' }, { replace: true });
  }, [location.pathname, location.search, navigate, setIsReturnModalOpen, setReturnSearchId]);

  // STORE SELECTION REQUIRED FOR ADMIN USERS
  if (needsStoreSelection) {
    return (
      <div className="h-full flex items-center justify-center p-4 bg-[var(--theme-bg-app)] text-[var(--theme-text-primary)]">
        <div className="ui-panel text-center p-8 max-w-md">
          <Logo variant="emblem" size={32} className="mx-auto mb-4 flex justify-center" />
          <h2 className="text-xl font-bold text-[var(--theme-text-primary)] mb-2">{t('pos.selectStore')}</h2>
          <p className="text-sm text-[var(--theme-text-secondary)] mb-6">
            {t('pos.selectStorePrompt')}
          </p>
          <div className="flex flex-wrap justify-center gap-2.5">
            {sites.filter(s => s.type === 'Store' && s.status === 'Active').map(site => (
              <button
                key={site.id}
                type="button"
                onClick={() => setActiveSite(site.id)}
                className="ui-action ui-action--secondary gap-2"
              >
                <Store size={15} />
                <span>{site.name}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <section data-pos-terminal aria-label="POS Terminal" className="relative w-full h-full min-h-[calc(100dvh-128px)] bg-[var(--theme-bg-app)] text-[var(--theme-text-primary)]">
      <div className="relative z-10 h-[calc(100dvh-128px)] min-h-0 lg:min-h-[560px] flex flex-col lg:flex-row gap-4 lg:gap-5 p-3 sm:p-4 lg:p-5 animate-in fade-in duration-300 motion-reduce:animate-none">
        <POSProductGrid />
        <POSCartPanel />
      </div>

      <POSModals />
    </section>
  );
};

export default function POSTerminal() {
  return (
    <POSProvider>
      <WorkspaceModalDesignProvider value={true}>
        <POSTerminalContent />
      </WorkspaceModalDesignProvider>
    </POSProvider>
  );
}
