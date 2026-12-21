# Research: Stats, drill-down, explaining net worth, month close, setup pages

| | |
|---|---|
| **For phases** | [UX_PLAN.md](../../../UX_PLAN.md) U11 (net worth explained), U13 (Stats), U14 (Month close), U15 (Categories, Settings, Backup & export, System status) |
| **Gathered** | 2026-12-21, by web research and by reading the Recharts 3.11.3 type files (the version in `apps/web/package.json`). Pages marked *(snippet)* refused the fetcher |
| **Use** | Background for the phase agents. Recharts changes often: check its docs and release notes for the version installed before relying on an API |

## 1. Analytics screens

**Findings**
- **Monarch:** reports were web-only in Feb 2025, when saved reports, relative ranges ("Last 2 quarters") and y-axis scaling for outliers came ([blog](https://www.monarch.com/blog/saved-reports-and-more)); reports reached mobile on 16 Jun 2026, "including the fan-favorite Sankey cash flow view" ([blog](https://www.monarch.com/blog/june-product-update)); Aug 2026 added a treemap: "click any block to zoom from group to category, then down to merchant and the transactions behind it" ([blog](https://www.monarch.com/blog/august-product-update)).
- **Copilot Cash Flow:** ranges YTD, MTD, 12M, 3M, 4W, the switcher at the bottom on the iPhone and at the top on the Mac; a dotted line compares with the previous period of the same length (MTD with the same days of last month); a tap shows the value and comparison, a double tap opens details ([help](https://help.copilot.money/en/articles/9682232-cash-flow-tab-overview)).
- **YNAB** keeps mobile reports small (Income vs Spending as a 6-month snapshot); the detailed reports are web-only ([help](https://support.ynab.com/en_us/reflect-in-ynab-B1GJsrWkj)).
- **Actual:** reports on a dashboard of widgets; filters above the chart, editable and removable; the Sankey groups small items into "Other"; on mobile "tap an item to see its total and select View transactions" ([docs](https://actualbudget.org/docs/reports/sankey-report)).
- **Others:** Lunch Money's trend tooltips show % change from the previous period ([request](https://feedback.lunchmoney.app/net-worth-stats-trends/p/show-percentage-change-in-trends)); Firefly III puts the report scope in the URL ([docs](https://docs.firefly-iii.org/how-to/firefly-iii/finances/reports/)); Monzo replaced its monthly "Summary" with "Trends" by category or merchant on 21 Dec 2025 ([help](https://monzo.com/help/budgeting-overdrafts-savings/web-the-differences-between-Summary-and-Trends)).
- **Filter chips** scroll sideways rather than wrapping past two rows ([Material](https://m2.material.io/components/chips)).
- **Useful vs decorative** (inference, no user study found): vendors keep investing in flows that drill down to transactions, trends with a comparison line, and per-period detail. Mostly decorative: stacked areas of eight categories, donuts with many slices, Sankeys with many nodes.

**Recommendation**
- **Page order:** a KPI strip (income, spending, saved, savings rate, net worth change, each against the previous period and the 12-month average); "Where it went" (category bars or a treemap); "Trend" (income vs spending with a comparison line); "Net worth" (a line plus the monthly drivers).
- **Period:** a segmented control (1M, 3M, YTD, 12M, All, Custom), at the bottom on the phone and at the top on the desktop.
- **Filters:** active filters as removable chips; "+ Filter" opens a sheet.
- **Layout:** on the phone one chart per card with a fixed readout of the selected point; on the desktop two columns plus a side panel.

**Pitfall:** imported 2020–2025 months have totals only: shade them (ReferenceArea), say "Totals only" in the readout, never link them to an empty transaction list.

## 2. Chart types with Recharts 3

**API facts** (docs and the 3.11.3 type files)
- **Selection:** `activeIndex` was removed in 3.0. Use Tooltip props: `defaultIndex` (first selection, e.g. the latest month), `active`, `trigger="click"` (keeps the tooltip active after a click), `content={() => null}` and `cursor={false}` to hide it; pair with Bar `activeBar` ([guide](https://recharts.github.io/guide/activeIndex)). Tooltip also has `portal` and `position` ([API](https://recharts.github.io/en-US/api/Tooltip)).
- **Click handlers:** the chart's `onClick(nextState: MouseHandlerDataParam, event)` gives `activeLabel` and `activeTooltipIndex` ([types](https://unpkg.com/recharts@3.11.3/types/synchronisation/types.d.ts)), so a tap anywhere in a month's column selects it (helps with thin bars and line points); not for Treemap or Sankey. Bar has `onClick(data: BarRectangleItem, index, event)` with `payload` and `originalDataIndex` ([types](https://unpkg.com/recharts@3.11.3/types/cartesian/Bar.d.ts)).
- **Hooks:** `useActiveTooltipLabel`, `useActiveTooltipDataPoints` (3.1+), `useIsTooltipActive` (3.7+), only inside a chart ([API](https://recharts.github.io/api/useActiveTooltipLabel)).
- **Touch fixes** ([releases](https://github.com/recharts/recharts/releases)): 3.11.0 "keep touch tooltips working after a throttled touch misses an item"; 3.11.3 "keep the axis tooltip visible after a touch tap".
- **Accessibility:** `accessibilityLayer` is on by default in 3.x: the svg gets `tabIndex=0` and `role="application"`, arrow keys move the selection; `title` and `desc` pass through ([source](https://unpkg.com/recharts@3.11.3/es6/container/RootSurface.js)). 3.11 added patterns and Themes.
- **Other:** the `responsive` prop (3.3+) replaces ResponsiveContainer ([guide](https://recharts.github.io/guide/sizes)); Brush defaults travellerWidth 5, height 40 ([API](https://recharts.github.io/api/Brush)); ReferenceArea `ifOverflow` defaults to "discard", `alwaysShow` and `isFront` were removed in 3.0 ([migration](https://github.com/recharts/recharts/wiki/3.0-migration-guide)); BarChart has `stackOffset="sign"`, `syncId`, `syncMethod` ([API](https://recharts.github.io/api/BarChart)).

**Each chart**
- **Sankey:** `{ nodes, links }`, links refer to nodes by index; `onClick(item, 'node'|'link', e)`; Tooltip works ([API](https://recharts.github.io/api/Sankey)). Shape: Income → spending groups / Invested / Saved, the top 6 plus "Other" on the phone. 3.11.0 drops links that point back along the current path: keep the graph free of loops (leave transfers out). A Sankey can't show negative amounts (Actual's docs): in months where spending exceeds income, add a "From savings" source.
- **Waterfall:** the official example uses `<Bar dataKey="waterfallRange">` with `[low, high]` values and a custom `shape` for colours ([example](https://recharts.github.io/examples/Waterfall)).
- **Calendar heatmap:** no Recharts component; a custom SVG or CSS grid, one hue in a few steps, rent-sized days capped so they don't wash out the rest; a tap opens the day's transactions.
- **Cumulative spending:** a LineChart of running totals, this month (to today) vs last month vs the 12-month average, with a ReferenceLine for the budget. Copilot: a solid line for actual spending, a dotted line for the ideal pace, coloured by pace ([help](https://help.copilot.money/en/articles/6045480-dashboard-tab-overview)).
- **Small multiples:** one tiny LineChart per category sharing a `syncId`; `accessibilityLayer={false}` on these sparklines, with a text summary per row instead.
- **Day and time patterns:** a punch card like the BubbleChart example (7 ScatterCharts sized through ZAxis, [example](https://recharts.github.io/examples/BubbleChart)); on the phone a 7-bar day-of-week chart reads better.

**Pitfalls**
- A finger covers floating tooltips: show the selection in a fixed readout.
- Brush handles are far below 44 px: use period chips instead.
- Keep the table views as the screen-reader path.
- Only SMS-captured transactions have a time of day: label that sample on time-of-day charts.

## 3. Drill-down

**Findings**
- **Precedents:** Actual: tap → total → View transactions. Monarch: group → category → merchant → transactions. Copilot: tap → key metrics + transactions.
- **Breadcrumbs:** Treemap `type="nest"` draws its own breadcrumb ([API](https://recharts.github.io/en-US/api/Treemap/)).
- **Cross-filtering:** in Power BI, selecting a point filters the other visuals by default ([docs](https://learn.microsoft.com/en-us/power-bi/create-reports/service-reports-visual-interactions)).
- **Bottom sheets** ([NN/g](https://www.nngroup.com/articles/bottom-sheet/)): give them a close button, let Back dismiss them, never stack them, use them only for short tasks.
- **URL state** ([article](https://alfy.blog/2025/10/31/your-url-is-your-state.html)): filters, ranges and selected items belong in the URL; push a history entry for steps the user may want to undo, replace it for refinements; leave defaults out of the URL.
- **Vaul**, behind shadcn's original Drawer, is marked "unmaintained" ([GitHub](https://github.com/emilkowalski/vaul)).

**Recommendation**
- **A tap selects, never navigates:** the chart's onClick calls `setSearchParams`.
- **The selection opens a sheet** (bottom sheet on the phone, side panel from 1024 px): the figures, the change vs the previous period and the average, the top 3 drivers, and View transactions (a prefiltered URL), Open month, Explain change.
- **Drill path** as removable breadcrumb chips: Stats › Aug 2026 › Food › Swiggy.
- **URL**, e.g. `/stats?range=12m&month=2026-08&cat=<id>`: push a history entry on drill or filter, replace it on range or view toggles; Back closes the sheet because the selection lives in the URL ([useSearchParams](https://reactrouter.com/api/hooks/useSearchParams)).

**Pitfalls**
- Copilot's double tap for details is hard to discover.
- Mixing cross-filtering and cross-highlighting confuses: use explicit filter chips.
- Keep amounts out of URLs.

## 4. Explaining a change in net worth

**Findings**
- **National accounts** split a change in net worth into saving, other volume changes, and holding gains or losses (revaluation) ([2025 SNA ch. 13](https://unstats.un.org/unsd/nationalaccount/SNAUpdate/2025/2025SNA_CH13_V5.pdf)).
- **Sharesight** splits returns into capital gain, dividends and currency gain ([help](https://help.sharesight.com/performance_report/)).
- **Finary** listed "contribution vs. performance breakdowns" as planned in Feb 2026; not confirmed as shipped ([letter](https://finary.com/en/product-updates/shareholder-letter-2026)).
- **Plain wording:** "market volatility temporarily overwhelmed the contribution" ([Origin](https://useorigin.com/resources/blog/why-does-my-net-worth-go-down-even-when-im-saving-money)).
- **Waterfall rules:** anchor the start and end bars; three colours, connectors between bars, few bars; zoom in when the changes are small next to the totals; a vertical layout for long labels; don't rely on red/green alone ([Datawrapper, Jul 2026](https://www.datawrapper.de/blog/waterfall-charts-guide), [Morningstar](https://design.morningstar.com/systems/data-visualization/common-charts/waterfall)).

**Recommendation**
- **The identity:** Net worth change = Saved (income − spending) + Market gain + Currency effect − Unaccounted; check it against DESIGN.md's definitions. Net invested moves cash into assets and nets to zero: show it only in the Cash vs Assets split, not as a driver.
- **Presentation:** one sentence first ("Net worth fell ₹42k: you saved ₹65k, investments lost ₹98k, currency −₹9k"); then a 4–6-bar waterfall with signed labels, start and end shown as text (or a non-zero baseline); a tap on a bar shows its parts (categories, instruments, foreign accounts, adjustments).
- **Over time:** diverging stacked bars of the drivers (`stackOffset="sign"`) plus a net-change line; a tap on a month opens its waterfall.

**Pitfalls**
- The parts must add up exactly: unit-test the identity in core.
- Imported months lack some drivers: show "not available", not zero.

## 5. Month close and the monthly review

**Findings**
- **YNAB** asks one question: does the bank balance match? "Looks Good" or "Let's Fix It" → enter the balance → "Create Adjustment & Finish"; reconciled items are locked ([guide](https://support.ynab.com/en_us/reconciling-accounts-a-guide-BJFE3fHys)).
- **QuickBooks:** the target is Difference = 0; accepting a difference creates an adjusting entry, and Intuit advises asking an accountant first ([help](https://quickbooks.intuit.com/learn-support/en-us/help-article/statement-reconciliation/fix-issues-end-reconciliation-quickbooks-online/L3mZimyAb_US_en_US)).
- **Xero:** one "OK" per suggested match; users have asked for a bulk OK for years ([ideas](https://productideas.xero.com/forums/939198/suggestions/44988634)).
- **Actual:** shows the exact difference; for investment accounts you enter the value and it reports the gain ([docs](https://actualbudget.org/docs/accounts/reconciliation)).
- **NN/g on wizards:** "not gracefully interruptible"; label the steps, mark the current one, allow save and resume ([article](https://www.nngroup.com/articles/wizards/)).
- **Monthly reviews:** Monarch's monthly report covers cash flow, plan progress, top income and expense categories, and net worth with assets, liabilities and 4-month trends ([help](https://help.monarch.com/hc/en-us/articles/4402543752468-Monthly-Progress-Report) *(snippet)*); Copilot's Month in Review covers spending, income, investments and trends as shareable slides ([help](https://help.copilot.money/en/articles/10310024-month-and-year-in-review)); after a complaint in Mar 2026, Monzo conceded the automatically generated wording in its year-end recap was "inappropriate" ([City AM](https://www.cityam.com/monzo-slammed-for-shaming-end-of-year-reviews/)).

**Recommendation**
- **A hub, not a strict wizard:** a progress header (Balances 7/9 · Rates 2/2 · Prices 12/14 · Gaps 1); sections in any order, saved as you go.
- **Account row:** the expected balance, an input for the actual, the difference updating as you type; a one-tap "Matches", plus "All remaining match".
- **Gaps:** the main action "Find it" (add the forgotten transaction); the secondary "Record as unaccounted", with a reason.
- **Price rows:** show the implied market gain as values are entered.
- **Lock** only when every row is resolved.
- **After locking, the page becomes the review:** a headline sentence; KPI tiles vs last month and the 12-month average; the net worth waterfall; the top 3 category movers; unusual items (the largest transactions, categories over 1.5× their average); tracking quality (unaccounted as a % of spending, accounts matched first time).

**Pitfalls**
- If "Record as unaccounted" is as easy as "Matches", errors go unfound.
- Don't show step states by colour alone.
- Avoid judgemental wording.

## 6. Setup pages

**Findings**
- **Apple HIG lists** ([lists and tables](https://developer.apple.com/design/human-interface-guidelines/lists-and-tables)): grouped lists use headers, footers and spacing; a chevron (disclosure indicator) to drill in, not an info button; succinct rows; reordering through an edit mode.
- **Categories:** YNAB recommends hiding over deleting once a category has history; deleting forces reassigning its transactions, which is how YNAB merges; drag to reorder on the web, a Reorder mode on mobile ([guide](https://support.ynab.com/en_us/adding-removing-and-customizing-categories-a-guide-HJFO5j909)). Monarch gives each category an emoji, and disabling one prompts moving its transactions *(snippet)*. Lunch Money's "Merge and delete" moves transactions, rules and recurring items; archiving keeps history ([help](https://support.lunchmoney.app/setup/categories/editing-categories)).
- **Backup and export:** iOS shows the last backup time under "Back Up Now" ([support](https://support.apple.com/en-au/108366)); YNAB says what an export leaves out ("does not include targets or category notes", [help](https://support.ynab.com/en_us/how-to-export-plan-data-Sy_CouWA9)).
- **Status:** Healthchecks sets New, Up, Late, Down or Paused from an expected period plus a grace time ([docs](https://healthchecks.io/docs/)); Carbon: never colour alone, a group takes its most urgent status, too many indicators overwhelm ([pattern](https://www.carbondesignsystem.com/patterns/status-indicator-pattern)); Dynatrace: negative statuses first ([design](https://developer.dynatrace.com/design/status-and-health)).

**Recommendation**
- **Shared list components:** GroupedList and Row in Tailwind (icon tile, title, detail, trailing value, chevron); Konsta UI's iOS list only as a visual reference ([Konsta](https://konstaui.com/react/list)).
- **Categories:** colour and icon; the group → sub-category tree, with a sparkline and transaction count per row; a Reorder mode with handles; Archive as the default; "Merge into…" with a preview of how many items move.
- **Backup & export:** a status card (last backup, its age, size, how it was made; a warning when stale); one row per export stating contents, format and exclusions; restore steps.
- **System status:** the overall status shows the worst job; each job a labelled status pill with an icon, its last run (relative and absolute), how often it should run, its last error; "Run now" only where the browser can do it, otherwise the command to run.

**Pitfalls**
- Drag-only reordering fails on touch and keyboard: add move up/down.
- Hard deletes break history.
- A job that has never reported says "No runs yet", not green.

## Not verified
- Monarch's monthly report and category behaviour (search snippets only); whether Copilot's review shows savings rate or top merchants.
- Whether React Router 8's `setSearchParams` accepts `{ replace, preventScrollReset }` (documented for v6 and v7; the v8 page doesn't say).
- Whether `activeDot` accepts `onClick` in 3.11 (types inconclusive); the chart-level onClick is confirmed.
- The useful-vs-decorative split in §1 is an inference.
