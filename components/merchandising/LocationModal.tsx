import React from 'react';
import { Package, Truck, TrendingUp, TrendingDown } from 'lucide-react';
import Modal from '../Modal';
import { useStore } from '../../contexts/CentralStore';
import { canViewCostPrice } from '../../utils/roles';
import type { Product, Site, PurchaseOrder } from '../../types';

interface LocationModalProps {
   isOpen: boolean;
   onClose: () => void;
   selectedLocationProduct: Product | null;
   products: Product[];
   sites: Site[];
   allOrders: PurchaseOrder[];
   currencySymbol: string;
   activeCountry?: string;
}

export const LocationModal: React.FC<LocationModalProps> = ({
   isOpen,
   onClose,
   selectedLocationProduct,
   products,
   sites,
   allOrders,
   currencySymbol,
   activeCountry,
}) => {
   const { user } = useStore();
   const showCost = canViewCostPrice(user?.role);

   const normalizedCountry = activeCountry?.trim().toUpperCase();
   const scopedSites = normalizedCountry
      ? sites.filter(s => String(s.country || '').toUpperCase() === normalizedCountry)
      : sites;
   const scopedSiteIds = new Set(scopedSites.map(s => s.id));

   const matchingProducts = selectedLocationProduct
      ? products.filter(p => {
         if (p.sku !== selectedLocationProduct.sku) return false;
         if (!normalizedCountry) return true;
         const productSiteId = p.siteId || p.site_id;
         return Boolean(productSiteId) && scopedSiteIds.has(productSiteId as string);
      })
      : [];

   const scopedOrders = normalizedCountry
      ? allOrders.filter(o => {
         const orderSiteId = o.siteId || (o as PurchaseOrder & { site_id?: string }).site_id;
         return Boolean(orderSiteId) && scopedSiteIds.has(orderSiteId as string);
      })
      : allOrders;

   return (
      <Modal
         isOpen={isOpen}
         onClose={onClose}
         title="Network Stock Matrix"
         size="lg"
         mobileFullScreen
      >
         {selectedLocationProduct && (
            <div className="space-y-4 sm:space-y-5">
               <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] p-3.5 sm:p-4 rounded-2xl">
                  <div className="w-14 h-14 rounded-xl bg-[var(--theme-bg-card)] border border-[var(--theme-border)] flex items-center justify-center shrink-0 overflow-hidden">
                     {selectedLocationProduct.image && !selectedLocationProduct.image.includes('placeholder.com') ? (
                        <img
                           src={selectedLocationProduct.image}
                           className="w-full h-full object-cover"
                           alt=""
                           onError={(e) => {
                              e.currentTarget.style.display = 'none';
                           }}
                        />
                     ) : (
                        <Package size={22} className="text-[var(--theme-text-secondary)]" />
                     )}
                  </div>
                  <div>
                     <h3 className="text-base font-semibold text-[var(--theme-text-primary)] leading-tight">{selectedLocationProduct.name}</h3>
                     <p className="text-[var(--theme-text-secondary)] font-mono text-xs mt-0.5">{selectedLocationProduct.sku}</p>
                  </div>
                  <div className="ml-auto text-right">
                     <p className="text-[11px] text-[var(--theme-text-secondary)] uppercase font-semibold tracking-wider">Total Network Asset</p>
                     <p className="text-xl font-bold text-[var(--theme-text-primary)] font-mono tabular-nums">
                        {matchingProducts.reduce((sum, p) => sum + p.stock, 0)} Units
                     </p>
                  </div>
               </div>

               <div className="overflow-hidden ui-card">
                  <table className="w-full text-left">
                     <thead className="bg-[var(--theme-bg-subtle)] border-b border-[var(--theme-border)] text-[var(--theme-text-secondary)] text-[11px] uppercase font-semibold tracking-wider">
                        <tr>
                           <th className="p-3.5">Location</th>
                           <th className="p-3.5">Type</th>
                           <th className="p-3.5 text-center">Stock Level</th>
                           <th className="p-3.5 text-right">Aisle / Shelf</th>
                        </tr>
                     </thead>
                     <tbody className="divide-y divide-[var(--theme-border-subtle)]">
                        {matchingProducts.map(p => {
                           const site = scopedSites.find(s => s.id === p.siteId || s.id === p.site_id);
                           const openPOs = scopedOrders
                              .filter(o => o.status === 'Pending' || o.status === 'Approved')
                              .flatMap(o => o.lineItems || [])
                              .filter(item => item.productId === p.id);

                           const totalOnOrder = openPOs.reduce((sum, item) => sum + item.quantity, 0);
                           const latestPO = openPOs[openPOs.length - 1];
                           const incomingCost = latestPO ? Math.round(Number(latestPO.unitCost) || 0) : 0;
                           const currentCost = Math.round(Number(p.costPrice) || 0);

                           return (
                              <tr key={p.id} className="hover:bg-[var(--theme-bg-subtle)] transition-colors">
                                 <td className="p-3.5 font-semibold text-xs text-[var(--theme-text-primary)]">
                                    {site ? site.name : 'Unknown Site'}
                                 </td>
                                 <td className="p-3.5 text-xs text-[var(--theme-text-secondary)]">
                                    {site ? site.type : '-'}
                                    <div className="flex flex-col gap-1 mt-1">
                                       {totalOnOrder > 0 && (
                                          <div className="text-[10px] text-[var(--theme-accent)] font-medium flex items-center gap-1 font-mono">
                                             <Truck size={11} />
                                             On Order: {totalOnOrder}
                                          </div>
                                       )}
                                       {showCost && incomingCost > 0 && incomingCost !== currentCost && (
                                          <div className={`text-[10px] font-mono tabular-nums flex items-center gap-1 ${incomingCost > currentCost ? 'text-[var(--theme-status-danger-text)]' : 'text-[var(--theme-status-success-text)]'}`}>
                                             {incomingCost > currentCost ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
                                             New Cost: {currencySymbol} {incomingCost.toLocaleString()}
                                          </div>
                                       )}
                                    </div>
                                 </td>
                                 <td className="p-3.5 align-top text-center">
                                    <span className={`px-2 py-0.5 rounded-lg text-xs font-mono font-medium tabular-nums border ${p.stock < 20 ? 'bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)] border-[var(--theme-status-danger-border)]' : 'bg-[var(--theme-status-success-bg)] text-[var(--theme-status-success-text)] border-[var(--theme-status-success-border)]'}`}>
                                       {p.stock} Units
                                    </span>
                                 </td>
                                 <td className="p-3.5 text-right font-mono text-xs text-[var(--theme-text-primary)]">
                                    {p.shelfPosition || <span className="text-[var(--theme-text-tertiary)] italic">Unassigned</span>}
                                 </td>
                              </tr>
                           );
                        })}
                     </tbody>
                  </table>
               </div>
            </div>
         )}
      </Modal>
   );
};
