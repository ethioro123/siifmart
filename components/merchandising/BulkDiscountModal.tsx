import React from 'react';
import { Loader2, ShieldAlert } from 'lucide-react';
import Modal from '../Modal';

interface BulkDiscountModalProps {
   isOpen: boolean;
   onClose: () => void;
   selectedIdsCount: number;
   bulkDiscountValue: string;
   setBulkDiscountValue: (val: string) => void;
   handleApplyBulkDiscount: () => void;
   isSubmitting: boolean;
}

export const BulkDiscountModal: React.FC<BulkDiscountModalProps> = ({
   isOpen,
   onClose,
   selectedIdsCount,
   bulkDiscountValue,
   setBulkDiscountValue,
   handleApplyBulkDiscount,
   isSubmitting,
}) => {
   const trimmed = bulkDiscountValue.trim();
   const parsedPct = Number(trimmed);
   const isValid = /^\d+$/.test(trimmed) && Number.isInteger(parsedPct) && parsedPct >= 1 && parsedPct <= 99;

   const onReview = () => {
      if (!isValid || isSubmitting) return;
      handleApplyBulkDiscount();
   };

   return (
      <Modal
         isOpen={isOpen}
         onClose={onClose}
         title="Apply Bulk Discount"
         mobileFullScreen
      >
         <div className="space-y-4">
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[var(--theme-status-warning-bg)] border border-[var(--theme-status-warning-border)] text-[var(--theme-status-warning-text)] text-[11px] font-medium">
               <ShieldAlert size={14} className="shrink-0 text-[var(--theme-status-warning-text)]" />
               <span>Proposals need regional Operations, Supply Chain and Merchandising approval. Prices below the 15% margin floor also need independent Finance signoff. Selling prices round to whole numbers.</span>
            </div>

            <p className="text-xs text-[var(--theme-text-secondary)]">
               Enter the discount percentage to apply to <span className="font-semibold text-[var(--theme-text-primary)] font-mono">{selectedIdsCount}</span> selected product{selectedIdsCount !== 1 ? 's' : ''}.
            </p>
            <div>
               <label className="text-xs font-medium text-[var(--theme-text-secondary)] mb-1 block">Discount Percentage (1–99%)</label>
               <input
                  type="number"
                  min="1"
                  max="99"
                  step="1"
                  inputMode="numeric"
                  className="w-full h-11 bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] rounded-xl px-3.5 text-xs text-[var(--theme-text-primary)] font-mono font-medium tabular-nums focus:outline-none focus:ring-1 focus:ring-[var(--theme-accent)] transition-colors"
                  placeholder="e.g. 20 for 20% off"
                  value={bulkDiscountValue}
                  onChange={(e) => {
                     const cleaned = e.target.value.replace(/[^\d]/g, '');
                     setBulkDiscountValue(cleaned);
                  }}
                  onKeyDown={(e) => {
                     if (e.key === 'Enter') onReview();
                  }}
                  autoFocus
                  aria-label="Bulk Discount Percentage"
               />
               {trimmed !== '' && !isValid && (
                  <p className="text-[11px] text-[var(--theme-status-danger-text)] mt-1">
                     Enter a whole percentage between 1 and 99.
                  </p>
               )}
            </div>
            <button
               type="button"
               onClick={onReview}
               disabled={!isValid || isSubmitting}
               className="w-full min-h-11 py-2.5 rounded-xl bg-[var(--theme-accent)] text-[var(--theme-accent-contrast)] hover:opacity-90 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer shadow-sm transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
            >
               {isSubmitting ? (
                  <>
                     <Loader2 size={16} className="animate-spin" />
                     <span>Preparing preview…</span>
                  </>
               ) : `Review ${isValid ? `${parsedPct}%` : ''} discount`}
            </button>
         </div>
      </Modal>
   );
};
