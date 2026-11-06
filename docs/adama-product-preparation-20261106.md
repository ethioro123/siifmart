# Adama staging procurement preparation — 6 November 2026

Prepared through the local staging app using Playwright and the existing Adama buyer, Birtukan Mideksa. No approvals, payments or physical stock receipts were performed. All five new items have ordinary product names and distinct server-issued SKUs. They remain proposed purchase-order lines; receiving and catalog/price approval continue through the normal workflows.

| Destination / PO | SKU | Product | Quantity | Unit cost ETB |
|---|---|---|---:|---:|
| Adama Industrial Warehouse / AAAA1104 | ETGR001 | Long Grain Rice 1kg | 60 | 180 |
| Adama Industrial Warehouse / AAAA1104 | ETGR002 | Red Split Lentils 1kg | 48 | 220 |
| Adama Industrial Warehouse / AAAA1104 | ETSA002 | Sunflower Cooking Oil 1L | 36 | 300 |
| Adama Central Distribution Center / AAAA1105 | ETBF001 | Rolled Oats 500g | 48 | 200 |
| Adama Central Distribution Center / AAAA1105 | ETTE001 | Ground Arabica Coffee 250g | 36 | 450 |

Warehouse total: ETB 32,160. DC total: ETB 25,800. Registered supplier: Oromia Grain & Oilseeds Farmers Union. Expected delivery: 8 November 2026. Net 30; ambient storage; minimum remaining shelf life 180 days. These are proposed staging quantities and costs, not supplier quotes or settlement evidence.

Both documents persisted as `Draft`, displayed as “Draft (Completed)” and “In Review” in Procurement → Orders. The independent user approver must review them; the buyer cannot self-approve.

Verification exposed an empty-detail regression: the bounded safe line reader checked the generic operational site scope, which excluded the administration buyer from the warehouse/DC even though procurement document policies allowed them. `migrations/20261106_procurement_safe_item_scope.sql` now uses the existing procurement-specific scope. Authentication, country restrictions, the 25-document bound, field redaction and receipt-completion evidence remain intact. No grants, role assignments or approval policies were changed.

Migration applied only to **SIIFMART Staging (`utykzifrblpyxlvlknsm`)**. Production was not changed.

Verification: both order detail modals displayed all five persisted lines through Playwright. `tests/sql/procurement_safe_item_scope.sql` passed in a rolled-back transaction for buyer and regional procurement reviewer visibility, buyer country/region denials, the 25-document bound, and warehouse-receiver scope/blind fields. TypeScript and whitespace checks passed. Existing security-advisor findings were reviewed; this narrow change does not resolve that separate backlog.
