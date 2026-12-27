import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { StoreOperatingResults } from './StoreOperatingResults';

interface StoreOption { id: string; name: string }

export function StoreFinancialsDirectory({ country, userId, role }: { country: string; userId: string; role: string }) {
    const [page, setPage] = useState(0);
    const [selected, setSelected] = useState('');
    const query = useQuery({
        queryKey: ['storeFinancialDirectory', country, userId, role, page],
        queryFn: async () => {
            const { data, error } = await supabase.rpc('store_operating_results', { p_country: country, p_page: page });
            if (error) throw error;
            return (data as { stores: StoreOption[] }).stores;
        },
        retry: false,
    });
    const stores = query.data?.slice(0, 25) ?? [];
    const siteId = stores.some(store => store.id === selected) ? selected : stores[0]?.id;
    return <div className="space-y-4">
        {query.isPending && <p role="status">Loading stores…</p>}
        {query.isError && <p role="alert">Stores are unavailable.</p>}
        {query.isSuccess && !siteId && <p role="status">No stores in your assigned scope.</p>}
        {siteId && <div className="flex flex-wrap items-end gap-3">
            <label className="block text-sm font-medium">
                Store
                <select className="ui-input block min-h-11 max-w-full" value={siteId} onChange={event => setSelected(event.target.value)}>
                    {stores.map(store => <option key={store.id} value={store.id}>{store.name}</option>)}
                </select>
            </label>
            {page > 0 && <button type="button" className="ui-action ui-action--secondary min-h-11" onClick={() => setPage(page - 1)}>Previous stores</button>}
            {(query.data?.length ?? 0) > 25 && (
                <button type="button" className="ui-action ui-action--secondary min-h-11" onClick={() => setPage(page + 1)}>Next stores</button>
            )}
        </div>}
        {siteId && <StoreOperatingResults key={siteId} country={country} userId={userId} role={role} siteId={siteId} />}
    </div>;
}
