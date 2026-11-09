# Global, country, regional and site management workflows

> Dashboard navigation was subsequently consolidated into one page while retaining original content. See [unified Dashboard implementation](unified-dashboard-20261110.md). Earlier route descriptions below are historical.
Implemented 10 November 2026, following the country-access audit.

## Group Command

`/group-command` is the canonical Group CEO landing page on desktop and mobile. It compares registered countries using a separate country-keyed query for each country's regions and server operating summaries. No monetary total combines countries or currencies. A country with failed regional evidence shows an unavailable summary rather than partial totals; a country without configured regions is stated explicitly.

The page includes daily/monthly sales, regional coverage, purchase orders requiring country review, pending receiving and low-stock exceptions. Figures cover region-assigned facilities; headquarters without a region are excluded. The existing top-bar country switch is the only country selection control. Links open the selected country's Country Command, executive dashboard or approval inbox. Group Command is restricted to the canonical Group CEO; C-suite departmental permissions are unchanged.

The existing regional-summary RPC incorrectly required a home facility even for the CEO. The new migration allows an active canonical Group CEO to read an explicitly specified country/region without a home facility. Other employees still require an assigned workplace and their existing country/site restrictions. No mutation authority was added.

## Country Command

The country workspace now includes server-calculated regional procurement budgets and direct payroll review, alongside its operating summaries, region comparison, approvals and department links. Budget panels are restricted to roles already authorized by the budget RPC. They expose committed spend, monthly cap, regional PO limit and observed budget status; links open the selected region's controls.

The country payroll queue queries 25 pending review runs at a time across the current country. The reviewer explicitly chooses a workplace run, sees its period, employee count, financial totals and signatories, and enters review evidence before HR or Finance sign-off. Run IDs are passed to existing authenticated commands. Preparer self-review and using the same HR/Finance signatory are blocked in the UI and retain server enforcement. This queue does not record payment or disbursement.

Country employee management uses the full country directory and defaults to country scope even when an old active region or employee-assigned region is present. Explicit page-level regional filters remain available. Regional managers remain pinned to their assigned region. Country-level employee pages no longer certify an arbitrarily selected active-facility payroll run; they use the country queue.

## Regional command and escalation

Existing regional controls are retained. Regional procurement copy now distinguishes country Finance clearance, country leadership approval and Group Executive sign-off above country authority. The central dashboard's PO review indicator uses configured region limits (including zero) and explicit escalation flags rather than the old fixed 150,000 threshold. It does not infer limits from another country's region or invent a missing configuration.

The retained legacy selected-country executive dashboard still calculates other analytics from its loaded operational data. The new Group/Country Command operating summaries use server aggregates; this change does not certify every older analytics widget or every departmental workflow as complete.

## Site Command — fourth management level

`/site-command` is the default for canonical store/warehouse managers and site supervisory roles. It resolves the employee's assigned workplace from the country directory; a different active site or URL site ID does not expand its scope. Its operating metrics use the existing scoped summary RPC and select the assigned facility only. Missing/inaccessible evidence is shown explicitly.

Store managers get links into POS Command, terminal and site sales; warehouse managers get warehouse dashboard, fulfillment and inventory links. Permitted site team management is available on desktop and mobile. Existing module/action guards and server scope apply. Cashiers and floor workers keep their task-specific entry routes. Higher leadership retains its own management level and existing read-only facility inspection.

Site managers' employee governance scope is also limited to their own facility even when the full country directory is available.

## Migration

- Saved: `migrations/20261110_group_operating_summary_without_home_site.sql`.
- Matching CLI file: `supabase/migrations/20261109143635_group_operating_summary_without_home_site.sql`.
- Applied to staging `utykzifrblpyxlvlknsm` and production `zdgzpxvorwinugjufkvb`.
- No employees, reporting assignments, business records, approval limits or currencies were changed.

## Verification

134 focused regression checks passed across 16 suites; TypeScript and the production build passed.

- Focused tests also cover the four distinct entry levels, assigned-site-only summaries, store/warehouse workspaces and frontline task routing.
- Focused tests cover management scopes, configured PO escalation, role navigation, separate country query/cache keys and currencies, partial-fetch failures, payroll run selection/notes/separate signatories, budget controls, and existing country/regional access regressions.
- TypeScript and production build checked.
- Live staging verified CEO summaries for both ET and KE without a home facility.
- `tests/sql/group_command_scope.sql` passed 12 actor/region cases on staging and 10 on production, plus unrecognized-employee denial in both. These checks run authenticated queries and roll back; no business record is modified. Production has no active Country MD accounts, so production cases exercise the existing Group CEO accounts; staging also verifies Country MD cross-country denial.
- Hosted frontend deployment and manual authenticated browser visual QA were not performed. Existing Supabase security-advisor findings from the country-access audit remain separate work.
