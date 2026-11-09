# 06 · Tables, lists and analytics

[Handbook](../SIIFMART_DESIGN_STANDARD.md) · Dashboard visualization revision, 10 November 2026

## Optimize comparison, not decoration

Operational users need to compare similar records, locate exceptions and act on a specific object. Tables are often the correct design. Replacing every row with a tall card can reduce usable information, increase scrolling and hide relationships between values. Conversely, a narrow handheld task may be better as a focused record list. Choose based on the actual reading and action pattern.

A good data surface has an identifiable title, visible scope, understandable columns, a current working set and predictable actions. It should remain useful with realistic record counts, long values, mixed statuses and unavailable fields.

## Table structure

Use semantic tables for ordinary tabular data. Column headings identify the meaning and units of values; numeric columns align consistently and use tabular figures. A row's primary identity should be visible and support navigation to details. Avoid multiple ambiguous unlabeled action icons at the row end.

Start dense desktop rows around 40–48 pixels where the content permits; comfortable/touch rows often need 48–56 or more. These are SIIFMART review starting points, not rigid heights. Wrapped content, translated labels and enlarged text can require taller rows. Do not fix the height so tightly that accessibility settings clip required evidence.

Sort controls must indicate the current column and direction, with an accessible state such as `aria-sort` on the relevant heading. A sorted display needs a stable secondary order where records otherwise tie. Changing a sort should not silently reset meaningful filters or selection without explanation.

## Status and row actions

A status label should describe the object's state, not just display a colored dot. “Pending Finance clearance,” “Ready for commercial review” and “Applied” are distinct. Keep state vocabulary consistent across the row, detail view, notification and export.

Put the frequent row action in a predictable location. Use an overflow menu for less common actions, but do not hide the essential “Review” action behind a menu merely to reduce visual weight. Row navigation and row selection should be distinguishable; clicking a checkbox must not unexpectedly open the record.

Empty cells require a consistent convention. An em dash may represent unavailable noncritical data; a consequential missing cost needs a labeled unavailable state and the correct action restriction. Financial zeros should be explicitly formatted as zeros when real.

## Bounded working sets

Use server-side pagination and explicit projections. The project default is 25 initial records, adjusted for row size and workflow; historical evidence is deferred until requested. Do not preload every request, product, employee or line item simply to populate a count or a filter.

Show the loaded range and the total when an authoritative total is available. If only a continuation token is known, provide a truthful “Load more” contract without inventing a dataset total. Distinguish a truncated preview from a complete list. A pagination control should retain country, filters, sort and relevant object context.

A review queue should count actionable business decisions, not technical child rows. A proposal covering many sites is one queue item; the site details belong inside the review. Do not inflate a badge because its backing query returns many evidence records.

## Bulk selection

Make selection scope explicit: “25 selected on this page” differs from “240 matching products selected.” Before a bulk decision, summarize the included business objects, locations, proposed change and material exceptions. Provide a way to inspect the selected set, remove unintended items and detect records that changed since preview.

Do not keep an invisible selection across a country or identity change. When an operation partially succeeds by design, show precisely which business units succeeded and retain only failed units for retry. For atomic scoped price approvals, do not present a partial-site success option; the application contract is all included locations or none.

## Narrow-screen data

Choose which values define the record and which support comparison. A mobile list can place the reference and status first, then key figures and the primary action. It must retain access to every required field. Do not hide money or exception information in a row that looks complete.

For a genuinely two-dimensional table, preserve a localized horizontal scroll region and enough row/column identity to orient the user. Sticky first columns must not consume nearly the full viewport. Provide a readable detail view for a single record rather than forcing every workflow to operate inside a horizontally scrolling grid.

## Metrics and dashboards

A metric needs a name, unit, scope and time basis. A trend needs a comparison period and a clear direction. “Average margin” should reveal whether it describes the current page, a selected set or the whole authorized catalog. Do not present page-only calculations as country-wide performance.

Use a small set of decision-relevant metrics. A screen does not become more useful because it has twelve equal-weight KPI tiles. Put exceptions and actions close to the figures they explain. Missing data, delayed synchronization and empty periods must not become convincing zeros.

Chart selection should reflect the question: bars compare categories, lines show ordered change, and tables provide precise lookup. Avoid 3D charts, decorative gradients, arbitrary dual axes and unlabeled miniature sparklines used as financial evidence. Do not create a pie chart when many small categories cannot be compared.

## Futuristic dashboard visual system

Dashboards should feel modern, precise and quietly futuristic through crisp plotting, deliberate color, softly shaped panels and responsive inspection. Retain chapter 18's neutral workspace. This chart-specific specification works alongside chapters 15 and 16; it defines the target without claiming a runtime rollout.

Use distinct solid panels for independent analytical questions. Start with 24-pixel corners and 24-pixel desktop padding, reducing padding to 16 on narrow screens. Use tonal elevation and one quiet depth cue. Keep plots clear: no neon frames, glowing traces, decorative gradients, 3D extrusion, animated wallpaper or ornamental gauges.

### Chart anatomy and geometry

Read each panel in this order: title, period/scope and freshness, headline value or factual finding, plot, legend and access to underlying values. Place compact period/comparison controls beside the title, wrapping below on narrow screens. Retain existing authorized scope without new country selectors.

- Use 16–18-pixel panel titles, 28–36-pixel headline values and 12–14-pixel axis/legend labels. Preserve tabular numerals and translated labels; do not shrink text to fit.
- Start primary desktop plots at 280–320 pixels high and mobile plots at least 240. Increase height for category labels; fit plot width to its container.
- Use 2-pixel primary lines, 1.5–2-pixel secondary lines and a 1-pixel inspection guide. Active points use a 4–5-pixel radius; avoid overlapping inactive markers on dense lines.
- Prefer a few quiet horizontal grids, with no redundant outer plot box. Essential baselines and targets remain distinguishable from decoration.
- Use straight or monotone interpolation without invented overshoot. Use steps for discrete price/state changes. Missing observations break lines; zero represents measured zero.
- Bars start at zero, with consistent widths and optional 4–6-pixel rounding at the value end. Never distort lengths with a minimum visual value. Disclose nonzero line-chart baselines and preserve fair comparison scales.
- Follow domain precision rules. Merchandising values and forecasts remain whole numbers. Never combine different currencies in a total or series.

### Shared series palette

Implement these proposed chart tokens centrally with paired themes, never page-specific hex values. These are design targets until implemented and rendered. Verify essential marks at 3:1 against the plot surface and normal text at 4.5:1; labels, shapes and line styles must also distinguish series.

| Role / proposed token | Light target | Dark target | Additional encoding |
| --- | --- | --- | --- |
| Series 1 / `--chart-series-1` | `#245DC1` | `#9ABEFF` | Solid line; circle marker |
| Series 2 / `--chart-series-2` | `#0F766E` | `#5EEAD4` | Short dash; square marker |
| Series 3 / `--chart-series-3` | `#7C3AED` | `#C4B5FD` | Long dash; diamond marker |
| Series 4 / `--chart-series-4` | `#A04A00` | `#FDBA74` | Dot dash; triangle marker |
| Previous period / `--chart-comparison` | `#666666` | `#A3A3A3` | Dashed line and period label |
| Target / `--chart-target` | `#595959` | `#B8B8B8` | Thin dashed rule and target label |
| Decorative grid / `--chart-grid` | `#E5E4DF` | `#383838` | Nonessential guide only |

Use chapter 15 tokens for panel, text, focus and status. Series colors do not imply success or failure. Label signed deltas and comparison periods; increased waste cannot appear as an unexplained positive result. Keep series assignments stable across filtering and adjacent views. Start with at most four simultaneous categorical series; offer selection or small multiples for larger comparisons.

### Graph pattern library

| Question | Preferred graph | Required evidence |
| --- | --- | --- |
| How is revenue or throughput changing? | Crisp line; optional flat area for one series | Currency/unit, period, bucket size, comparison period and missing-data gaps |
| Which sites or categories contribute most? | Ranked horizontal bars | Zero baseline, readable names, exact values; label Top N and disclose remainder |
| How do actual results compare with target? | Bullet chart or actual line plus target | Actual, target, unit, window and labeled target rule |
| When does load concentrate? | Time-by-day heatmap | Timezone, bucket size, labeled color scale, missing-data state and inspectable cells |
| How does work move through stages? | Aligned stage bars or compact stage flow | Distinguish queue counts from a tracked cohort; conversion needs a common cohort |
| How is a total composed? | Stacked bar; donut only for a few clear parts | Total and labeled components; prefer bars for close-value comparisons |
| What is the short trend beside a KPI? | Compact sparkline | Adjacent period and textual change; access to detailed values |
| How uncertain is a forecast? | Dashed forecast and flat uncertainty band | Actual/forecast boundary, source time, horizon and interval meaning; no invented confidence bounds |

Area fills and uncertainty bands use a flat tint at an initial 8–14% opacity beneath a fully contrasted line. Fills never carry essential evidence alone. Prefer lines or small multiples when overlap obscures values. Sequential heatmaps use one hue with ordered lightness; diverging scales require a meaningful labeled midpoint. Avoid unrelated metrics on dual axes.

### Interaction and motion

Hover, keyboard focus and touch selection must expose the same date/category, series, exact value and unit. Tooltips use solid theme surfaces, fit the viewport and avoid covering selected evidence. Touch can pin and dismiss inspection. A synchronized guide may link charts only when timezones and buckets match.

Legend toggles are labeled keyboard controls with pressed state. Preserve one visible series or explicitly explain an empty selection. Use shape/outline alongside color for selection and focus. Zoom or brushed ranges need a labeled Reset action and equivalent date inputs; dragging is never the only route. Drill-through preserves authorized scope, period and filters with a clear return path.

Use 120 ms hover feedback and 200 ms local transitions. Optional entry can fade once over 200 ms with values immediately available; avoid delayed line-drawing and rolling counters. Reduced motion removes entry and positional animation. Realtime refresh preserves keyboard focus, inspection and scroll; avoid continuously rescaling axes or reordering ranks under the user. Show freshness from observed timestamps.

### Dashboard layout and acceptance

Start with compact identity and period controls, a small relevant KPI group, then one primary trend and nearby exceptions/actions. Supporting comparisons follow. A wide layout may use 12 columns: an 8-column trend and 4-column exception panel, followed by two 6-column comparisons. Stack in reading order on narrow screens without hiding essential values or shrinking text. These proportions are starting patterns, not mandatory empty slots.

Give one question visual priority. Avoid equal-weight chart walls and ornamental KPI rows. Country, regional, POS Command and WMS dashboards share this language while retaining their authority boundaries and workflow measures. Terminal checkout and scanner tasks keep their primary actions prominent.

Before claiming compliance, show rendered trend/comparison, ranked-bar and heatmap or target examples in Light and Dark. Verify mobile stacking, long translated labels, keyboard/touch inspection, reduced motion, loading, empty, failed and stale states. Sample data must be clearly identified and never presented as live evidence.

Shared chart primitives own theme mapping, tooltip/focus behavior, legend controls and accessible values. Reuse the installed stack when suitable; this specification does not require a dependency migration. Bound queries to the displayed scope and period, disclose aggregation/downsampling and defer detail. Measure representative rendering and interaction before claiming constrained-device performance.

## Accessible visualization

Provide a concise textual conclusion and access to underlying values for decision-critical charts. Label axes, units and time periods. Distinguish series through labels, line styles or markers as well as color. Tooltips should work through focus or another equivalent interaction, not only pointer hover.

Maintain chart meaning in both themes and when colors are overridden. Do not allow animated chart entry to delay the user's access to the actual values. Large chart libraries or exported reports should be deferred when the user has not asked for them.

## Exports and historical evidence

Exports retain authorized country/site boundaries and label currency, time range, applied filters and generation time. Displayed rows, exported rows and exported totals should have a documented relationship. Never label a current-page export as a full-country export.

Price history and audit evidence need readable chronology and clear actor attribution. Separate request, approval and applied-change events. Keep raw technical evidence available to authorized support roles without forcing ordinary workers to read it. Retention and legal holds are business/data policy; a cleaner interface must not delete required history.

## Data-surface acceptance

Verify loading, true empty, filtered no-results, partial data, failed totals, stale refresh, next/previous page, selection, sorting and a completed record disappearing from the current filter. Test long site codes, unavailable costs and all supported languages. A visually elegant table that changes scope or misstates a total fails review.
