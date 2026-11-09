# Unified Dashboard implementation — 10 November 2026

This implementation supersedes the separate dashboard routes described in `management-level-workflows-20261110.md`. It is a factual feature record, not a design-rule revision.

## One page with preserved capabilities

`/dashboard` is the single dashboard destination and navigation entry. It has one page heading and no dashboard tabs or scope-view switchers. Old dashboard URLs redirect to it; old facility/region inspection parameters become read-only inspection parameters. Role and authorized assignment determine content automatically.

The original components remain in the repository and render inline through `components/dashboard/shared/ExistingDashboardContent.tsx`:

- Executive: Central Operations reporting, financial, inventory, network, team, regional and catalog panels; original filters and actions. Audit activity loads on demand.
- Regional: original inventory, facility performance, transfers, procurement, workforce and loss-prevention controls. Shortcut buttons scroll to the corresponding inline section. Area managers retain their assigned-store operations.
- Store: original KPIs, hourly charts, transaction views, cash/audit/reconciliation, roster, bonus and operational actions.
- Warehouse: original flow, storage, team, roster, selectors and operational actions.

Embedded rendering removes duplicate page headings and dashboard navigation controls, not operational capabilities. Original store/warehouse controls render only when the active site matches the employee's authorized assigned workplace. Operational task pages such as POS and fulfilment remain available separately.

## Graphics and scope

Shared softly rounded panels use semantic light/dark tokens. Wide charts offer bar, horizontal, line, area, donut and radar styles, metric selection and underlying data tables. Motion respects the device's reduced-motion preference. Missing measurements and all-zero datasets have explicit explanations; no historical series is invented from category comparisons.

Group comparisons keep each country's queries and currencies separate. The central country switch remains authoritative. Country and regional summaries retain existing access checks; assigned-site summaries select only the employee's workplace from server-authorized results. No database schema, migration or approval authority changed in this consolidation.

Existing placeholder infrastructure readings and synthetic performance dimensions are now described as unmeasured/unavailable. Recorded points, measured accuracy and worker/team rankings remain visible.

## Verification

Targeted tests cover single navigation, role-selected original content, six chart modes, underlying values, legacy access/fallback routing, site/region inspection, assigned-site isolation and original POS/WMS translations. All 155 targeted tests across 18 suites passed. `npx tsc --noEmit`, the production frontend build and the source file-size check passed. Legacy-link coverage was then added as three of those checks; all changed files remain at most 500 lines.

The local staging frontend was observed rendering the original store controls and the original regional inventory, transfers, procurement, workforce and loss-prevention controls under a single Dashboard heading. This does not certify every role, viewport or theme; no hosted frontend deployment is included.
