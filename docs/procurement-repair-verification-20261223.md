# RMP-BUY-038 operational verification, 23 December 2026

The GitHub merge `bb1cc560` incorporates all three remote employee-access and direct-store procurement commits. Cloudflare Pages reported successful deployment of that merge, and the production version manifest reported 3.6.7.

## Production database repairs

| Production migration | Verified result |
| --- | --- |
| `20261223195616_procurement_receipt_custody_repair.sql` | Restored the blind PO line reader, added a cost-free receiving projection for Store Managers at their assigned store, and tied receipt retries and inspection details to recorded custody evidence. |
| `20261223195621_procurement_warehouse_po_reconciliation.sql` | Restored the committed warehouse PO reconciliation RPC with the job's site and country on the PO lookup. |
| `20261223195903_procurement_invoice_receipt_matching.sql` | Restored atomic invoice entry. Payment release uses custody-linked accepted units for direct stores and audited completed Putaway movements for warehouses. It rechecks the match at settlement and enforces supplier invoice reference uniqueness. |
| `20261223203239_procurement_custody_rejection_scope.sql` | Scoped rejected custody holds to their own PO and country, and constrained receiving-coordinate updates to the authorized audited configuration RPC. |

The production migration history and function availability were read back from project `zdgzpxvorwinugjufkvb`. The existing fulfillment assignment migration `20261223191152` remains recorded. The assignment SELECT policy requires the scoped database helper and a facility ID. The four files from the assignment fix match the committed repair.

## Scenario evidence

- The local PostgreSQL exercise used production column and function definitions and synthetic rows. It confirmed same-store blind PO read and capture, cross-site and cross-country denial, direct accepted stock movement, no direct-store PUTAWAY or TRANSFER job, same-session receipt retry without duplicate stock, separate-session denial, and rollback of evidence consumption for refused expired intake.
- The same exercise confirmed warehouse intake leaves stock unposted until Putaway, then reconciles placement, inventory, the PO, and payable units. It exercised partial invoice matching, duplicate supplier invoice identity rejection, cumulative invoice quantity limits, independent approval, bank settlement, and a damaged receipt that posted zero sellable stock and held the PO. It rolls back its scenario data.
- Two concurrent requests with the same receipt and custody IDs returned the same store receipt result. The isolated database recorded one movement, three received units, and three stocked units. The final SQL exercise confirmed rejection holds affect only the referenced sourcing lane, authorized geofence commissioning, audit recording, and denial of direct or cross-country changes. The isolated release snapshot passed TypeScript, 3,090 Vitest tests in 523 files, the source-size check, and the production PWA build.
- Employee-access and handover regression tests passed. Production reports an active JWT-verified `employee-access` v7, and its three source files match the merged local sources exactly. The deployed `admin-reset-password` v6 sources also match. No production accounts or passwords were issued as part of verification.

## Open operational verification

- Production had custody coordinates for 0 of 32 active stores, warehouses, and distribution centers. Authorized executives can configure latitude, longitude and receiving radius in Settings → Locations → Edit Location → Receiving location verification when coordinates become available. The custody RPC requires approved facility coordinates before accepting a capture. The staging Supabase project was inactive, so live camera/GPS commissioning and authenticated end-to-end acceptance remain open.
- The store receipt records the observed lot and expiry with the inspection and movement. Store inventory remains a pooled location balance. Different physical expiry lots at the same store location do not have independently verified sale allocation.
- Combined warehouse-to-transfer-to-sale and direct-store-to-sale acceptance, actual employee provisioning and temporary-password login, and full landed-cost/freight reconciliation require an active isolated application environment. The local database checks and automated application simulations cover parts of those routes.
