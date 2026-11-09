# Country Command and Country Managing Director access

> Dashboard navigation was subsequently consolidated into one page while retaining original content. See [unified Dashboard implementation](unified-dashboard-20261110.md). Earlier route descriptions below are historical.
Implemented 10 November 2026.

## Workspaces

- Group CEO keeps Central Operations (`/admin`) and the central country switch. Country Command is available for the selected country, including through mobile navigation.
- All eight country leadership roles default to `/country-command`, regardless of assigned facility or device. Their module and action permissions remain distinct.
- Regional managers retain `/regional-ops` and their assigned-region boundaries.
- Country Command displays country-scoped approval totals, regional facility operating totals, a regional comparison table and links into permitted people, finance, procurement, commercial and settings workspaces.
- Region links open that region's existing workspace. They do not change the employee's assigned workplace or the operational site.
- Facility inspection is optional, read-only, searchable and paginated at 25 visible entries. Country summaries are independent of facility selection and stale URL region/site parameters.
- Country headquarters without regional assignments are excluded from regional facility totals. Labels explicitly identify that coverage. Failed regional summaries never become complete country totals.
- Department links reuse existing management workflows; this page does not replace their forms or grant permissions that those workflows lack.
- Country leaders can access their permitted modules on mobile and are no longer blocked by an unrelated active store/warehouse context. Fine-grained action checks still apply (including checkout permissions).

## Access corrections

- Country switching now requires canonical `group_ceo`; a CEO-like title grants no country or regional elevation.
- The database site-scope helper requires an active employee and an assigned same-country workplace for non-group roles. Missing country assignment cannot inherit the target site's country.
- Country MD has PO approval eligibility through the country tier. Per-order approval still requires an open order, own-country authority, a different creator/requester, a structured reason and unchanged financial terms.
- Above the regional limit, finance clearance must be independent and match the order amount, supplier, currency and payment terms. Country MD cannot sign off above the configured country limit. Regional monthly budgets remain enforced.
- Role/amount eligibility helpers are not a final approval decision: the per-order UI policy and authenticated database boundary enforce the full decision.
- Staging and production had different deployed approval functions. The migration preserves each deployed workflow and adds Country MD to the missing allowlists, with a dedicated decision guard. It does not replace production's entire procurement workflow with staging's version.

## Persistent migrations and application

Applied to staging `utykzifrblpyxlvlknsm` and production `zdgzpxvorwinugjufkvb`:

1. `migrations/20261110_country_md_access_boundaries.sql`: fail-closed site scope, missing Country MD PO allowlists and decision guard.
2. `migrations/20261110_country_md_decision_variable_fix.sql`: unambiguous PL/pgSQL variable naming, correcting a runtime issue caught by decision tests.
3. `migrations/20261110_country_md_regional_budget_authority.sql`: same-country Country MD authority through the regional budget guard; budget enforcement remains intact.

4. `migrations/20261110_country_md_decision_metadata_guard.sql`: prevents ordinary workflow transitions from altering approval attribution.

Matching CLI-created files are saved in `supabase/migrations/`. No production employee assignment or business order was changed.

## Verification

180 focused regression checks passed across 13 suites; TypeScript and the production build were also checked.

- Unit/component checks cover country entry routes, mobile/desktop navigation, stale physical-site contexts, regional access denial to Country Command, country aggregation despite stale URL lenses, department links, approvals and read-only inspection.
- Staging `tests/sql/country_md_access.sql` uses a real authenticated Country MD identity with temporary PO tables and the deployed decision triggers. It verifies own-country access, foreign/unknown denial, RPC actor acceptance, valid approvals, self-approval denial, country mismatch, missing/stale/same-actor finance clearance, country cap, financial-term tampering and regional budget behavior. All fixtures roll back.
- Financial decision fixtures run the Country MD, procurement decision and approval-policy guards together. Budget behavior is exercised separately because the staging region's configured monthly budget is below its autonomous PO threshold. A finance-cleared order can still be refused by the real monthly budget.
- The country-cap fixture temporarily widens numeric precision in its temporary table; the live PO amount column cannot represent amounts above the default 100M country limit. No production column was widened.
- `tests/sql/country_md_missing_home_scope.sql` temporarily removes one staging Country MD's workplace inside a rollback transaction and verifies denial to both ET and KE targets.
- Production verification confirms all four migrations, Country MD allowlists, private trigger execute restrictions and closed country-scope behavior. Production currently has zero active Country MD accounts, so a real-account production acceptance test was unavailable.
- Existing security-advisor findings remain outside this change, including definer views and leaked-password protection configuration. The new trigger function is private with client execute revoked.

Frontend changes are local until deployed. No hosted frontend deployment or authenticated manual browser visual review is claimed.
