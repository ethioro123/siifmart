# Country and regional site switching — 6 November 2026

Leadership now uses the [territory overview workflow](territory-overview-workflow.md): facility inspection is optional and read-only. The guard implementation below remains relevant to operational site setters; the leadership top-bar picker now opens inspection instead.

## Implemented

- A shared frontend scope predicate validates every exposed site selection against the loaded directory, authenticated identity, home country, selected country and regional/area assignment.
- Country directorate roles can select accessible facilities throughout their own country. Regional managers remain within their assigned region. Area managers retain their home site and assigned-store boundaries; ordinary branch roles retain their home-site boundary.
- The central country selector remains the prerequisite for a CEO selecting a facility in another country. A display title cannot elevate site-switching authority.
- Initialization preserves an existing valid selection rather than resetting directors to their assigned office. It restores a valid home/HQ selection when the previous selection is outside the current identity's scope.
- The top-bar picker uses the accessible country directory independently of its optional regional display filter. A region with one facility does not trap country directors inside that filter.
- The central DataContext site setter now validates scope and synchronizes the regional lens for country-wide viewers. Other entry points, including facility inspection, use that same setter.
- The region setter chooses the appropriate hub from the full accessible country directory; returning to All Regions selects national HQ where available. It refuses unavailable/unknown regions rather than leaving a region/site mismatch. Empty regional lists no longer fall back to the whole country.
- The RegionBadge delegates paired updates to the central setter. It disables regions without accessible facilities.

## Verification

- 34 targeted checks passed across role scope, initialization-plus-selection flows, country scoping and rendered top-bar switchers.
- All eight country leadership role codes and ten regional manager role codes were covered by the shared-predicate tests.
- Flow tests verify that director selections survive initialization, regional hub changes work despite a region-filtered visible list, All Regions restores HQ, and cross-country/region attempts are rejected.
- Rendered component tests cover country-wide selection, locked regional managers, full-directory region selection and the single-facility region case.
- `npx tsc --noEmit` passed.
- Existing country-scoping tests now use an authenticated CEO for country-switch behavior and isolate the region service. Query clients are cleaned up between tests to avoid work after the test environment has been removed.

No database schema or authorization policy changed, and no migration or employee reassignment was needed. Existing database RLS remains the security boundary; selecting a site does not grant functional permissions or another employee's role. The preceding investigation verified staging site reads and the database scope helper for six country leadership and three regional manager roles. Production has no active accounts in those role groups to repeat those identity checks against.

Frontend source is updated in the local checkout. Hosted frontend deployment and manual browser visual inspection were not performed.
