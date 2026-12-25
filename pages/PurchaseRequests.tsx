import { useApprovalDestination } from '../hooks/useApprovalDestination';
import React, { useEffect, useMemo, useState } from 'react';
import { Check, ClipboardList, Lightbulb, Plus, X, Search, Package, MapPin } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { useStore } from '../contexts/CentralStore';
import { CreatePOModal } from '../components/procurement/CreatePOModal';
import { useDestinationCatalog, usePurchaseRequisitions } from '../hooks/usePurchaseRequisitionMutations';
import { useProductSuggestions } from '../hooks/useProductSuggestions';
import type { PurchaseRequisition } from '../types/purchaseRequisition';
import type { ProductSuggestion, ProductSuggestionStatus } from '../types/productSuggestion';
import type { PurchaseOrder } from '../types';
import { getProcurementScope } from '../utils/procurementScope';
import { getProcurementSiteTypeLabel, isProcurementReceivingSite } from '../utils/procurementDestination';
import { formatDateTime } from '../utils/formatting';
import { hasPermission } from '../utils/permissions';

type DraftItem = { product_id: string; product_name: string; sku: string; quantity: string };
const PAGE_SIZE = 25;
const blankItem = (): DraftItem => ({ product_id: '', product_name: '', sku: '', quantity: '1' });
const requestReviewers: readonly string[] = [
  'group_ceo', 'country_managing_director', 'country_commercial_director',
  'regional_procurement_manager', 'country_supply_chain_director',
  'country_operations_director', 'regional_operations_manager', 'buyer'
];
const suggestionReviewers: readonly string[] = [
  'group_ceo', 'country_commercial_director', 'country_supply_chain_director',
  'regional_procurement_manager', 'regional_merchandising_manager', 'buyer',
  'demand_planner', 'vendor_relations_manager', 'merchandising_specialist'
];
const suggestionDecisions: ProductSuggestionStatus[] = [
  'Under Review', 'Accepted for Sourcing', 'Duplicate', 'Declined'
];

export default function PurchaseRequests() {
  const { user, showToast } = useStore();
  const { sites, products, effectiveCountry } = useData();
  const country = effectiveCountry || user?.country_code || '';
  const cacheScope = [user?.id || 'anonymous', country, user?.regionCode || user?.region_code || '', user?.siteId || ''].join(':');

  const [view, setView] = useState<'stock' | 'suggestions'>('stock');
  useApprovalDestination(params => { const next = params.get('view'); if (next === 'stock' || next === 'suggestions') setView(next); });
  const [stockPage, setStockPage] = useState(1);
  const [suggestionsPage, setSuggestionsPage] = useState(1);
  const [destinationId, setDestinationId] = useState('');
  const [title, setTitle] = useState('');
  const [reason, setReason] = useState('');
  const [items, setItems] = useState<DraftItem[]>([blankItem()]);
  const [poDraft, setPoDraft] = useState<Partial<PurchaseOrder> | null>(null);
  const [decisionReasons, setDecisionReasons] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [suggestedName, setSuggestedName] = useState('');
  const [suggestedCategory, setSuggestedCategory] = useState('');
  const [brandOrExample, setBrandOrExample] = useState('');
  const [productDetails, setProductDetails] = useState('');
  const [demandSignal, setDemandSignal] = useState('');
  const [requestCount, setRequestCount] = useState('');
  const [suggestionNotes, setSuggestionNotes] = useState<Record<string, string>>({});

  useEffect(() => {
    setDestinationId('');
    setItems([blankItem()]);
    setStockPage(1);
    setSuggestionsPage(1);
  }, [country]);

  useEffect(() => {
    setItems([blankItem()]);
  }, [destinationId]);

  const { requests, submit, review, refresh } = usePurchaseRequisitions(country, cacheScope, {
    page: stockPage,
    pageSize: PAGE_SIZE,
    enabled: view === 'stock',
  });
  const productSuggestions = useProductSuggestions(country, cacheScope, {
    page: suggestionsPage,
    pageSize: PAGE_SIZE,
    enabled: view === 'suggestions',
  });
  const destinationCatalog = useDestinationCatalog(destinationId || undefined);

  const receivingSites = useMemo(() => {
    const scope = getProcurementScope(user, sites);
    const home = sites.find(site => site.id === user?.siteId);
    const region = scope.regionCode || home?.regionCode || home?.region_code;
    return sites.filter(site => site.country === country && isProcurementReceivingSite(site) &&
      (scope.kind === 'global' || scope.kind === 'country' ||
        (scope.kind !== 'none' && Boolean(region) && (site.regionCode || site.region_code) === region)));
  }, [sites, country, user]);

  const requestableProducts = useMemo(() => {
    if (destinationCatalog.data) return destinationCatalog.data;
    if (destinationId && destinationId === user?.siteId) {
      return products
        .filter(product => {
          const approval = product.approvalStatus || product.approval_status;
          return product.status !== 'archived' && (!approval || approval === 'approved');
        })
        .map(product => ({ id: product.id, name: product.name, sku: product.sku }));
    }
    return [];
  }, [destinationCatalog.data, destinationId, products, user?.siteId]);

  const assignedSite = sites.find(site => site.id === user?.siteId);
  const canSubmitSuggestion = Boolean(user?.id && user.siteId &&
    assignedSite && ['Store', 'Warehouse', 'Distribution Center'].includes(assignedSite.type));
  const canReviewRequests = requestReviewers.includes(user?.role || '');
  const canReviewSuggestions = suggestionReviewers.includes(user?.role || '');
  const canCreatePO = hasPermission(user?.role, 'CREATE_PO');

  const submitRequest = async (event: React.FormEvent) => {
    event.preventDefault();
    const validItems = items.map(item => ({
      product_id: item.product_id,
      product_name: item.product_name.trim(),
      sku: item.sku.trim(),
      quantity: Number(item.quantity)
    }));
    const uniqueProductIds = new Set(validItems.map(item => item.product_id).filter(Boolean));
    const hasDuplicates = uniqueProductIds.size !== validItems.length;
    if (!user?.id || !user.siteId || !country || !receivingSites.some(site => site.id === destinationId) ||
      title.trim().length < 3 || reason.trim().length < 3 || hasDuplicates ||
      validItems.some(item => !item.product_id || !item.product_name || !Number.isInteger(item.quantity) || item.quantity < 1)) {
      showToast(
        hasDuplicates
          ? 'Remove duplicate catalog items and combine their quantities.'
          : 'Complete the request details and enter whole-number item quantities.',
        'warning'
      );
      return;
    }
    try {
      await submit.mutateAsync({
        requesterEmployeeId: user.id, requesterName: user.name, requesterSiteId: user.siteId,
        destinationSiteId: destinationId, countryCode: country, title, businessReason: reason, items: validItems
      });
      setTitle(''); setReason(''); setItems([blankItem()]);
      showToast('Stock request submitted to Procurement.', 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not submit request.', 'error');
    }
  };

  const submitProductSuggestion = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user?.id || !user.siteId || suggestedName.trim().length < 2 || demandSignal.trim().length < 3 ||
      (requestCount && (!Number.isInteger(Number(requestCount)) || Number(requestCount) < 0))) {
      showToast('Describe the product and the demand you observed.', 'warning');
      return;
    }
    try {
      await productSuggestions.submit.mutateAsync({
        submitterEmployeeId: user.id,
        siteId: user.siteId,
        productName: suggestedName,
        category: suggestedCategory,
        brandOrExample,
        productDetails,
        demandSignal,
        customerRequestCount: requestCount ? Number(requestCount) : null
      });
      setSuggestedName(''); setSuggestedCategory(''); setBrandOrExample('');
      setProductDetails(''); setDemandSignal(''); setRequestCount('');
      showToast('Product suggestion sent to Procurement for review.', 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not submit product suggestion.', 'error');
    }
  };

  const decideRequest = async (request: PurchaseRequisition, decision: 'Approved' | 'Rejected') => {
    const decisionReason = decisionReasons[request.id] || '';
    if (decision === 'Rejected' && decisionReason.trim().length < 3) {
      showToast('Enter a reason before rejecting this request.', 'warning');
      return;
    }
    try {
      await review.mutateAsync({ id: request.id, decision, reason: decisionReason });
      setDecisionReasons(notes => ({ ...notes, [request.id]: '' }));
      showToast('Request ' + decision.toLowerCase() + '.', 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not review request.', 'error');
    }
  };

  const decideSuggestion = async (suggestion: ProductSuggestion, decision: ProductSuggestionStatus) => {
    const note = suggestionNotes[suggestion.id] || '';
    if (['Declined', 'Duplicate'].includes(decision) && note.trim().length < 3) {
      showToast('Add a short note before declining or marking a duplicate.', 'warning');
      return;
    }
    try {
      await productSuggestions.review.mutateAsync({ id: suggestion.id, decision, note });
      setSuggestionNotes(notes => ({ ...notes, [suggestion.id]: '' }));
      showToast(decision === 'Accepted for Sourcing'
        ? 'Suggestion accepted for sourcing review.'
        : 'Suggestion marked ' + decision.toLowerCase() + '.', 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not review product suggestion.', 'error');
    }
  };

  const openPO = (request: PurchaseRequisition) => {
    const lineItems = request.items.map((item, index) => ({
      id: request.id + '-' + index, productId: item.product_id || '', productName: item.product_name, sku: item.sku,
      quantity: item.quantity, unitCost: item.unit_cost ?? 0, totalCost: item.quantity * (item.unit_cost ?? 0)
    }));
    const initialDraft: Partial<PurchaseOrder> = {
      siteId: request.destination_site_id, countryCode: request.country_code, currency: request.currency,
      notes: 'Request ' + request.request_number + ': ' + request.business_reason,
      requestedBy: request.requester_name, purchaseRequisitionId: request.id, lineItems
    };
    setPoDraft(initialDraft);
  };

  const requestRows: PurchaseRequisition[] = Array.isArray(requests.data) ? requests.data : (requests.data?.data ?? []);
  const requestTotal = Array.isArray(requests.data) ? requests.data.length : (requests.data?.count ?? 0);
  const suggestionRows: ProductSuggestion[] = Array.isArray(productSuggestions.suggestions.data)
    ? productSuggestions.suggestions.data
    : (productSuggestions.suggestions.data?.data ?? []);
  const suggestionTotal = Array.isArray(productSuggestions.suggestions.data)
    ? productSuggestions.suggestions.data.length
    : (productSuggestions.suggestions.data?.count ?? 0);

  const query = search.trim().toLowerCase();
  const visibleRequests = requestRows.filter(request => (statusFilter === 'All' || request.status === statusFilter) &&
    [request.request_number, request.title, request.requester_name, request.business_reason].join(' ').toLowerCase().includes(query));
  const visibleSuggestions = suggestionRows.filter(suggestion => (statusFilter === 'All' || suggestion.status === statusFilter) &&
    [suggestion.product_name, suggestion.category, suggestion.demand_signal].join(' ').toLowerCase().includes(query));

  const stockTotalPages = Math.max(1, Math.ceil(requestTotal / PAGE_SIZE));
  const suggestionsTotalPages = Math.max(1, Math.ceil(suggestionTotal / PAGE_SIZE));

  return <div className="mx-auto max-w-6xl space-y-6 p-4 text-[var(--theme-text-primary)] sm:p-6">
    <header className="flex items-center gap-3">
      <ClipboardList className="h-6 w-6 text-[var(--theme-accent)]" />
      <div>
        <h1 className="text-xl font-semibold text-[var(--theme-text-primary)]">Purchase Requests</h1>
        <p className="text-sm text-[var(--theme-text-secondary)]">
          Request stock already in the range, or report unmet product demand for Procurement to investigate.
        </p>
      </div>
    </header>

    <div role="group" aria-label="Request type" className="ui-segmented inline-flex">
      {(['stock', 'suggestions'] as const).map(tab => <button key={tab} type="button" aria-pressed={view === tab}
        onClick={() => { setView(tab); setSearch(''); setStatusFilter('All'); }}
        className="ui-segment cursor-pointer">
        {tab === 'stock' ? <Package size={16} /> : <Lightbulb size={16} />}{tab === 'stock' ? 'Stock requests' : 'Product suggestions'}
      </button>)}
    </div>

    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_17rem]">
      <div className="min-w-0">
      {view === 'stock' && <form onSubmit={submitRequest} className="space-y-5 ui-card p-5 sm:p-6">
        <div>
          <h2 className="font-semibold">Request existing stock</h2>
          <p className="text-sm text-[var(--theme-text-secondary)]">Choose an active destination facility and approved catalog items. Procurement completes sourcing and price.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm">Destination facility
            <select required value={destinationId} onChange={event => setDestinationId(event.target.value)} className="ui-input w-full">
              <option value="">Choose a Store, Warehouse, or DC</option>
              {receivingSites.map(site => <option key={site.id} value={site.id}>{site.name} ({getProcurementSiteTypeLabel(site.type)})</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm">Request title
            <input required minLength={3} maxLength={160} value={title} onChange={event => setTitle(event.target.value)} className="ui-input w-full" />
          </label>
        </div>
        <label className="block space-y-1 text-sm">Business reason
          <textarea required minLength={3} maxLength={1200} value={reason} onChange={event => setReason(event.target.value)} className="ui-input w-full" />
        </label>
        {items.map((item, index) => <div key={index} className="grid items-end gap-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)] p-3 sm:grid-cols-[minmax(0,1fr)_6rem_auto]">
          <label className="space-y-1 text-sm">Existing catalog item
            <select aria-label="Existing catalog item" required disabled={!destinationId || destinationCatalog.isLoading} value={item.product_id} onChange={event => {
              const product = requestableProducts.find(candidate => candidate.id === event.target.value);
              setItems(rows => rows.map((row, i) => i === index ? {
                ...row, product_id: product?.id || '', product_name: product?.name || '', sku: product?.sku || ''
              } : row));
            }} className="ui-input w-full disabled:opacity-60">
              <option value="">{!destinationId ? 'Choose a destination facility first' : destinationCatalog.isLoading ? 'Loading destination catalog…' : 'Choose an item in the destination catalog'}</option>
              {requestableProducts.map(product => <option key={product.id} value={product.id}>{product.name} · {product.sku}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm">Quantity<input aria-label="Quantity" type="number" min="1" step="1" required value={item.quantity} onChange={e => setItems(rows => rows.map((row, i) => i === index ? { ...row, quantity: e.target.value } : row))} className="ui-input w-full" /></label>
          <button type="button" aria-label="Remove item" onClick={() => setItems(rows => rows.filter((_, i) => i !== index))} disabled={items.length === 1} className="ui-action ui-action--secondary min-w-11 px-3 cursor-pointer"><X size={16} /></button>
        </div>)}
        {!receivingSites.length && <p role="status" className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)] p-3 text-sm text-[var(--theme-text-secondary)]">No receiving Store, Warehouse, or DC is available in your assigned scope.</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setItems(rows => [...rows, blankItem()])} className="ui-action ui-action--secondary cursor-pointer"><Plus size={16} />Add item</button>
          <button disabled={submit.isPending || !receivingSites.length} className="ui-action ui-action--primary cursor-pointer">{submit.isPending ? 'Submitting…' : 'Submit stock request'}</button>
        </div>
      </form>}

      {view === 'suggestions' && canSubmitSuggestion && <form onSubmit={submitProductSuggestion} className="space-y-5 ui-card p-5 sm:p-6">
        <div className="flex items-start gap-2">
          <Lightbulb className="mt-0.5 h-5 w-5 text-[var(--theme-accent)]" />
          <div>
            <h2 className="font-semibold">Suggest a product</h2>
            <p className="text-sm text-[var(--theme-text-secondary)]">
              Report what customers or your site need. Procurement checks demand and sourcing. No supplier or price needed.
            </p>
            <p className="mt-1 text-xs text-[var(--theme-text-secondary)]">Submitted from {assignedSite?.name}</p>
          </div>
        </div>
        <label className="block space-y-1 text-sm">Product or need
          <input required minLength={2} maxLength={160} value={suggestedName} onChange={event => setSuggestedName(event.target.value)} placeholder="For example, lactose-free 1L milk" className="ui-input w-full" />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm">Category (optional)
            <input maxLength={100} value={suggestedCategory} onChange={event => setSuggestedCategory(event.target.value)} placeholder="Dairy" className="ui-input w-full" />
          </label>
          <label className="space-y-1 text-sm">Brand or example (optional)
            <input maxLength={160} value={brandOrExample} onChange={event => setBrandOrExample(event.target.value)} className="ui-input w-full" />
          </label>
        </div>
        <label className="block space-y-1 text-sm">Useful details (optional)
          <input maxLength={500} value={productDetails} onChange={event => setProductDetails(event.target.value)} placeholder="Size, pack type, or key feature" className="ui-input w-full" />
        </label>
        <label className="block space-y-1 text-sm">What did you observe?
          <textarea required minLength={3} maxLength={1000} value={demandSignal} onChange={event => setDemandSignal(event.target.value)} placeholder="Customer requests, unmet need, or repeated substitute requests" className="ui-input w-full" />
        </label>
        <label className="block space-y-1 text-sm">Approximate customer requests (optional)
          <input type="number" min="0" step="1" value={requestCount} onChange={event => setRequestCount(event.target.value)} className="ui-input w-full" />
        </label>
        <button disabled={productSuggestions.submit.isPending} className="ui-action ui-action--primary cursor-pointer">
          {productSuggestions.submit.isPending ? 'Sending…' : 'Send suggestion'}
        </button>
      </form>}
      {view === 'suggestions' && !canSubmitSuggestion && <div className="ui-card p-6 text-sm text-[var(--theme-text-secondary)]">Product suggestions are submitted by staff assigned to an operating site. You can review available suggestions below.</div>}
      </div>
      <aside className="ui-card space-y-4 p-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--theme-text-muted)]">Your workspace</p>
        <div className="flex items-start gap-2 text-sm text-[var(--theme-text-primary)]"><MapPin size={16} className="mt-0.5 shrink-0 text-[var(--theme-accent)]" /><div><p className="font-medium">{assignedSite?.name || 'No facility assigned'}</p><p className="mt-1 text-xs text-[var(--theme-text-secondary)]">{user?.regionCode || assignedSite?.regionCode || 'Assigned facility scope'}</p></div></div>
        <div className="border-t border-[var(--theme-border)] pt-4">
          <h2 className="text-sm font-semibold text-[var(--theme-text-primary)]">What happens next</h2>
          <ol className="mt-3 space-y-3 text-sm text-[var(--theme-text-secondary)]">
            <li className="flex gap-2"><span className="font-semibold text-[var(--theme-text-primary)]">1.</span> {view === 'stock' ? 'Choose stock and the required quantities.' : 'Describe the product and demand you observed.'}</li>
            <li className="flex gap-2"><span className="font-semibold text-[var(--theme-text-primary)]">2.</span> Procurement reviews your submission.</li>
            <li className="flex gap-2"><span className="font-semibold text-[var(--theme-text-primary)]">3.</span> {view === 'stock' ? 'An approved request can become a draft purchase order.' : 'Accepted suggestions move to sourcing review.'}</li>
          </ol>
        </div>
      </aside>
    </div>

    <div className="flex flex-col gap-3 ui-card p-4 sm:flex-row sm:items-center">
      <div className="relative min-w-0 flex-1"><Search size={16} className="pointer-events-none absolute left-3 top-3.5 text-[var(--theme-text-muted)]" /><input aria-label="Search request history" value={search} onChange={event => setSearch(event.target.value)} placeholder={view === 'stock' ? 'Search request number, title or requester…' : 'Search product suggestions…'} className="ui-input w-full pl-10" /></div>
      <select aria-label="Filter request status" value={statusFilter} onChange={event => setStatusFilter(event.target.value)} className="ui-input">
        {(view === 'stock' ? ['All', 'Submitted', 'Approved', 'Rejected', 'Converted'] : ['All', 'Submitted', ...suggestionDecisions]).map(status => <option key={status} value={status}>{status === 'All' ? 'All statuses' : status}</option>)}
      </select>
    </div>

    {view === 'suggestions' && <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Product suggestions visible to you</h2>
        <button type="button" onClick={() => productSuggestions.refresh()} className="ui-action ui-action--secondary">Refresh</button>
      </div>
      {productSuggestions.suggestions.isLoading ? <p>Loading suggestions…</p>
        : productSuggestions.suggestions.error ? <p role="alert">{productSuggestions.suggestions.error.message}</p>
        : !visibleSuggestions.length ? <p className="text-sm text-[var(--theme-text-secondary)]">No product suggestions match this view.</p>
        : visibleSuggestions.map(suggestion => {
          const mayReview = canReviewSuggestions && ['Submitted', 'Under Review'].includes(suggestion.status)
            && suggestion.submitter_employee_id !== user?.id;
          return <article key={suggestion.id} className="space-y-3 ui-card p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-semibold">{suggestion.product_name}</h3>
                <p className="text-sm text-[var(--theme-text-secondary)]">
                  {[suggestion.category, suggestion.brand_or_example, sites.find(site => site.id === suggestion.site_id)?.name].filter(Boolean).join(' · ')}
                </p>
                {suggestion.created_at && <p className="mt-0.5 text-xs text-[var(--theme-text-muted)]">Submitted {formatDateTime(suggestion.created_at)}{suggestion.reviewed_at ? ` · Reviewed ${formatDateTime(suggestion.reviewed_at)}` : ''}</p>}
              </div>
              <span className="rounded-full border px-3 py-1 text-sm">{suggestion.status}</span>
            </div>
            {suggestion.product_details && <p className="text-sm">{suggestion.product_details}</p>}
            <p className="text-sm">{suggestion.demand_signal}</p>
            {suggestion.customer_request_count !== null && <p className="text-xs text-[var(--theme-text-secondary)]">Approximate customer requests: {suggestion.customer_request_count}</p>}
            {suggestion.review_note && <p className="text-sm text-[var(--theme-text-secondary)]">Review note: {suggestion.review_note}</p>}
            {mayReview && <div className="space-y-2">
              <input aria-label="Product suggestion review note" placeholder="Review note (required for decline or duplicate)" value={suggestionNotes[suggestion.id] || ''} onChange={event => setSuggestionNotes(notes => ({ ...notes, [suggestion.id]: event.target.value }))} className="ui-input w-full" />
              <div className="flex flex-wrap gap-2">
                {suggestionDecisions.map(decision => <button key={decision} type="button" onClick={() => decideSuggestion(suggestion, decision)} disabled={productSuggestions.review.isPending} className="ui-action ui-action--secondary">
                  {decision === 'Under Review' ? 'Start review' : decision === 'Accepted for Sourcing' ? 'Accept for sourcing' : decision === 'Duplicate' ? 'Mark duplicate' : 'Decline'}
                </button>)}
              </div>
            </div>}
          </article>;
        })}
      {suggestionTotal > PAGE_SIZE && <div className="flex items-center justify-between pt-2 text-sm text-[var(--theme-text-secondary)]">
        <button type="button" disabled={suggestionsPage <= 1} onClick={() => setSuggestionsPage(p => Math.max(1, p - 1))} className="ui-action ui-action--secondary disabled:opacity-50">Previous</button>
        <span>Page {suggestionsPage} of {suggestionsTotalPages}</span>
        <button type="button" disabled={suggestionsPage >= suggestionsTotalPages} onClick={() => setSuggestionsPage(p => Math.min(suggestionsTotalPages, p + 1))} className="ui-action ui-action--secondary disabled:opacity-50">Next</button>
      </div>}
    </section>}

    {view === 'stock' && <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Stock requests visible to you</h2>
        <button type="button" onClick={() => refresh()} className="ui-action ui-action--secondary">Refresh</button>
      </div>
      {requests.isLoading ? <p>Loading requests…</p> : requests.error ? <p role="alert">{requests.error.message}</p> : !visibleRequests.length ? <p className="text-sm text-[var(--theme-text-secondary)]">No stock requests match this view.</p> : visibleRequests.map(request =>
        <article key={request.id} className="space-y-3 ui-card p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="font-semibold">{request.request_number} · {request.title}</h3>
              <p className="text-sm text-[var(--theme-text-secondary)]">{request.requester_name} · {sites.find(site => site.id === request.destination_site_id)?.name || 'Facility'}</p>
              {request.created_at && <p className="mt-0.5 text-xs text-[var(--theme-text-muted)]">Submitted {formatDateTime(request.created_at)}{request.reviewed_at ? ` · Reviewed ${formatDateTime(request.reviewed_at)}` : ''}</p>}
            </div>
            <span className="rounded-full border px-3 py-1 text-sm">{request.status}</span>
          </div>
          <p className="text-sm">{request.business_reason}</p>
          <ul className="list-inside list-disc text-sm">{request.items.map((item, i) => <li key={request.id + '-' + i}>{item.quantity} × {item.product_name}{item.sku ? ' (' + item.sku + ')' : ''}</li>)}</ul>
          {request.decision_reason && <p className="text-sm text-[var(--theme-text-secondary)]">Review note: {request.decision_reason}</p>}
          {canReviewRequests && request.status === 'Submitted' && request.requester_employee_id !== user?.id && <div className="flex flex-wrap gap-2">
            <input aria-label="Decision note" placeholder="Note or rejection reason" value={decisionReasons[request.id] || ''} onChange={e => setDecisionReasons(notes => ({ ...notes, [request.id]: e.target.value }))} className="min-w-48 flex-1 rounded-lg border p-2" />
            <button type="button" onClick={() => decideRequest(request, 'Approved')} disabled={review.isPending} className="ui-action ui-action--secondary cursor-pointer"><Check size={16} />Approve</button>
            <button type="button" onClick={() => decideRequest(request, 'Rejected')} disabled={review.isPending} className="ui-action ui-action--secondary cursor-pointer">Reject</button>
          </div>}
          {request.status === 'Approved' && canCreatePO && request.requester_employee_id !== user?.id && <button type="button" onClick={() => openPO(request)} className="rounded-lg bg-[var(--theme-accent)] px-3 py-2 text-[var(--theme-accent-contrast)]">Create draft PO</button>}
        </article>
      )}
      {requestTotal > PAGE_SIZE && <div className="flex items-center justify-between pt-2 text-sm text-[var(--theme-text-secondary)]">
        <button type="button" disabled={stockPage <= 1} onClick={() => setStockPage(p => Math.max(1, p - 1))} className="ui-action ui-action--secondary disabled:opacity-50">Previous</button>
        <span>Page {stockPage} of {stockTotalPages}</span>
        <button type="button" disabled={stockPage >= stockTotalPages} onClick={() => setStockPage(p => Math.min(stockTotalPages, p + 1))} className="ui-action ui-action--secondary disabled:opacity-50">Next</button>
      </div>}
    </section>}
    {poDraft && <CreatePOModal isOpen onClose={() => setPoDraft(null)} initialDraft={poDraft} onSuccess={() => { setPoDraft(null); refresh(); }} />}
  </div>;
}
