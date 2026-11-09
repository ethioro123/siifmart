# Feature history archive — October 2026

Older operational and mobile feature entries retained from `.agent/FEATURE_REGISTRY.md`.

### Procurement & Appearance Refinements (2026-10-23)
- Facility selection defaults to signed-in employee's receiving hub; assignment boundaries guarded in DB (`20261023_enforce_procurement_assignment_boundaries.sql`).
- Device appearance follows system theme with labeled Device/Light/Dark controls in user profile and header.
- Purchase request workspace with stock suggestions, assigned-workspace context, and searchable status-filtered history.
- Header adapts to measured available width with overflow controls.
### Mobile Scanner & Location Clearance Normalization (2026-11-06)
- Standardized all scanners across Fulfillment (`PickScanner`, `PutawayScanner`, `PackScanner`, `DriverScanner`, `ScannerInterface`, `ReceiveHeader`) and POS (`POSHeader`, `POSTerminal`, `UnknownBarcodeModal`) with pinned facility/bay locations, zero virtual-keyboard occlusion, and scroll margins.
- 2026-11-06: WMS Fulfillment & Scanner Flow Mobile Ergonomics: Aligned WMS mobile scanning views (Receiving, Putaway, Pick/Pack, MobileScannerToolbar, DiscrepancyResolutionModal, BlindReceiptReview) with `docs/SIIFMART_DESIGN_STANDARD.md`. Upgraded all scanner thumb steppers, view selectors, and confirmation buttons to minimum 44px touch targets (`min-h-11 sm:min-h-9 touch-manipulation`), replaced legacy tokens (`text-primary`, `woody-btn-secondary`, `woody-input`) with canonical semantic theme tokens (`var(--theme-accent)`, `var(--theme-status-success-*)`), added `mobileFullScreen` to modals, and synchronized multilingual translation for discrepancy reporting (`t('warehouse.picking.physicalDiscrepancyReconciliation')`). Passed `npm run lint:size` (1844/1844 files $\le 500$ lines), 0 `tsc` errors, and 136/136 test suites.
### PO attribute consistency and pricing handoff (2026-10-23)
- Procurement validation & mobile PO (2026-10-23): Mobile PO editor with safe-area footers; validation lists specific missing fields and links to them; country-scoped PO Finance Approvals queue with audited clearance; outside click sidebar dismissal. Migration: `migrations/20261023_po_item_delivery_and_pricing_integrity.sql`.
### PO receiving manifest handoff (2026-10-23)
- Receiving loads authoritative PO item details on request instead of treating summary-only orders as empty (with retry). PO inspection names receiving facility and workflow, with navigation scoped to destination staff.
- Fulfillment: zone forwarding, unique facility product matching, 1-1000 print bounds, blind counts, zero duplicate receipts, and 44px mobile controls. Assignment reads use paginated active-job IDs without WMS join; the assignment panel clarifies team-member count, per-person capacity, job selection, and workload time zone in English, Amharic, and Oromo.
- Receiving modals use one bottom progression/save action per step, readable step labels, valid counts for every retained split, and unsaved review wording. Receiving printing separates counted quantity from copy count, preserves lot/expiry/condition, marks draft labels unsaved, respects price-tag policy, and renders actual generated label HTML with fixed thermal page sizes.
