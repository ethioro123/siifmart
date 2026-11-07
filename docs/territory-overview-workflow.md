# Territory overview and optional facility inspection

## Implemented behavior

Country directors now land on their country overview. Regional managers land on their assigned regional overview. This applies on desktop and clean mobile mode regardless of the type of their assigned site. Other workers retain their existing operational entry routes.

The overview loads the authorized country directory and existing server-calculated regional operating summaries. Country directors see their country's regions together; a selected facility in the global cache does not narrow those totals. Regional staff remain pinned to the region resolved from their employee assignment. URL parameters cannot expand that region.

Approvals are displayed above operating metrics using the existing authenticated approval inbox. Its scope remains the employee's authorized territory; it does not accept the inspected facility as an approval identity or scope override. Incomplete or failed regional summaries do not appear as complete country totals.

The top-bar facility control is now labeled Inspect facility for these leadership roles. It opens a separate read-only route. It does not call the operational site setter, change the active operational site, or reassign the employee. The detail view provides a direct return to the country/regional overview. Region navigation for leadership is also a view route rather than a physical-site context mutation.

Operational totals cover facilities assigned to regions, using the existing regional summary RPC. Country HQ without a regional assignment can be inspected for its metadata; missing operating summaries are stated explicitly rather than represented as zero activity. The staff KPI is labeled Regional facility staff for this reason.

The optional detailed regional workspace is retained. A country director chooses a region before entering that regional workspace, preventing an arbitrary first-region default. Functional module permissions and approval decision controls are unchanged. Non-leadership facility-grid navigation retains its previous site-context behavior.

## Verification

- 74 targeted tests passed across overview rendering, territory data scope, role entry routes, protected desktop/mobile routes, top-bar inspection and regional operations behavior.
- Routing tests cover all eight country leadership roles and ten regional manager roles across desktop/mobile and missing/admin/warehouse/store site hydration.
- Data tests cover complete country scope despite an active facility, a regional lock despite another URL region, rejection of out-of-region inspection, and unavailable partial totals.
- UI tests verify territory approvals without selecting a site, read-only inspection, return navigation, and that inspection does not invoke the active-site setter.
- TypeScript passed after fixture typing corrections.
- Live authenticated staging queries verified regional operating summaries and approval inbox responses for all eight country leadership roles plus regional operations, finance and procurement managers (11 sampled roles). These checks retained each employee's assigned site; no facility switch was required. The transaction was rolled back.
- No schema, RLS, approval policy, employee assignment or production business data changed. Existing RPCs were reused, so no migration was required.

Frontend code is in the local checkout. Hosted frontend deployment and manual browser visual inspection were not performed. The repository's required snapshot commits can include other work already present in this shared checkout.
