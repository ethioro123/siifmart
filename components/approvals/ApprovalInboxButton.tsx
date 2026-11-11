import React from 'react';
import { Link } from 'react-router-dom';
import { ClipboardCheck, AlertCircle } from 'lucide-react';
import { useApprovalInbox } from '../../hooks/useApprovalInbox';
import { useLanguage } from '../../contexts/LanguageContext';
export function ApprovalInboxButton() {
  const { t } = useLanguage();
  const query = useApprovalInbox(true);
  if (!query.enabled) return null;
  const label = query.isError ? t('pos.approvals.unavailable') : query.data
    ? t('pos.approvals.pending', { count: query.data.total }) + (query.data.unavailable ? ' · ' + t('pos.approvals.partial') : '') : t('pos.approvals.checking');
  return <Link to="/approvals" aria-label={label} title={label}
    className="ui-action ui-action--secondary min-w-11 px-3">
    {query.isError ? <AlertCircle size={18} aria-hidden="true" /> : <ClipboardCheck size={18} aria-hidden="true" />}
    <span className="hidden lg:inline text-xs font-semibold">{t('pos.approvals.title')}</span>
    <span aria-live="polite" className="ui-count">
      {query.isError ? '!' : query.data ? `${query.data.total}${query.data.unavailable ? '+' : ''}` : '…'}
    </span>
  </Link>;
}
