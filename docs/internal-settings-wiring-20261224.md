# Internal Settings wiring verification

Scope: country-scoped SIIFMART settings and their existing internal consumers. External provider integrations are deferred.

## Section-by-section progress

| Section | Implemented or confirmed | Outstanding |
| --- | --- | --- |
| General & Slogan | Country-specific issuer identity, address, VAT registration and support contacts on both purchase-order print paths. | Rendered physical print acceptance. |
| Locations & Sites | Existing site-save tests pass. | Complete interactive walkthrough of facilities and zoning. |
| Regional Administration | Existing scoped directory, editor and budget service tests pass. | Full authenticated walkthrough. |
| WMS & Inbound Rules | Manual putaway suppresses live routing suggestions while retaining scan checks. Production cycle counts use the country strategy; the nonrandom option is described as priority Zone A. | QC sampling/failure gating, qualified expiry rules, trusted lot rotation and alternative pick methods are unavailable in Settings. |
| POS & Retail Station | Removed unsupported country terminal identifier and kiosk setting; stock and shift safeguards are not configurable bypasses. Payment references remain manual. | Dedicated kiosk workflow and terminal-specific designation, if needed. |
| Discounts & Promo Codes | Existing discount and checkout regressions pass. | Live transaction walkthrough. |
| HR & Workforce Policy | Scoped role access, configured leave allowance reference in profile and dormant-account threshold in the access review. | Leave balance and entitlement enforcement, carry-over, attendance and geofencing, multi-stage workforce approval enforcement. |
| Warehouse Gamification | Separate validated country bonus saves, confirmed cache updates, draft preservation, country-scoped POS point inputs. | Production lacks the completed-warehouse-job award RPC and its independent floor discrepancy review dependencies. Payout frequency is planning data. |
| Finance & Tax Policy | Archive fiscal-year selection and country-scoped finance drafts/expense approval threshold. | Accounting basis, inclusive tax, withholding, petty cash and credit limits, automated compound and exemption policies are read-only references until their trusted workflows consume them. FX rates remain manually configured benchmarks. |
| Infrastructure & Devices | Native installed-printer list and selected printer passed to desktop receipt print; removed fabricated spooler status. | Physical print test; serial scanner and network scale drivers remain unavailable. |
| Releases & Terminals | Restored missing production activation authorization, preserved mandatory integrity safeguards, supported zero sync-error threshold. | Positive terminal activation test requires an eligible terminal fixture. |
| API & Integrations | Manual payment configuration only. | External integrations deferred. |
| Data Management | Country/site-authorized aggregate period reports, fiscal boundaries, cancellation and redacted configuration exports. | Full customer/product export, production restores and factory reset are outside the implemented screen. |
| Roles & Zero-Trust | Country-scoped policy synchronization and honest MFA warning labels. | Trusted MFA enforcement, network/hour restrictions, password complexity and backend dynamic role authorization. |
| Loss Prevention & PIN | Removed nonpersistent shared PIN editor and routed security export to real audit history. | Secure configurable barcode thresholds and approval credentials; draft security and retention settings remain explicitly local. |
| System Audit Log | On-demand database query, bounded pages, stable ordering, event/staff search, scoped page CSV and error/retry states. | Detailed event payload and full-history export. |
| Alert Notifications | Existing device-local template preview tests pass. | Delivery provider deferred. |

## Production migrations

Linked project: `zdgzpxvorwinugjufkvb`.

- `20261224_wms_cycle_count_strategy.sql`
- `20261224_gamification_country_settings.sql`
- `20261113_release_activation_authorization.sql`
- `20261224_settings_archive_reports.sql`
- `20261224_hr_leave_allowance_read.sql`
- `20261224_hr_access_review_threshold.sql`
- `20261224_wms_count_rpc_boundary.sql`

Rollback-only database assertions exercise country bonus save confirmation and unexpected-field rejection, archive aggregate results, rejection of unknown terminal activation, allowance and dormant-account lookup, and anonymous execution denial. Production has no eligible count or release fixture for positive operational testing. No test changes were retained.

The implementation is a partial wiring pass. It does not establish that every control or entire workflow is complete.
