# Research: category limits, pace, limit currency, an expense-first Home, Indian number format

| | |
|---|---|
| **For phases** | [UX_PLAN.md](../../../UX_PLAN.md) U1 (Indian number format), U5 (Budgets), U6 (Home) |
| **Gathered** | 2026-12-21, by web research and by running `Intl.NumberFormat` in Node 24.1.0 (ICU 77.1, CLDR 47), JavaScriptCore from macOS 27.0.1 (Safari's engine) and headless Chrome 159. Pages marked *(snippet)* refused the fetcher (403); their content comes from search-engine excerpts |
| **Use** | Background for the phase agents. Re-check `Intl` output on the owner's iPhone before relying on a detail: engines ship different CLDR data |

## 1. How apps model category limits

**Findings**
- **Copilot:** one amount for all months, or one per month. Editing a month carries the new amount forward until a month that already has its own amount, which stays as it is. Rollover is optional: it has a start month, carries overspending, and isn't shown for future months ([editing by month](https://help.copilot.money/en/articles/6206293-editing-budgets-by-month), [rollovers](https://help.copilot.money/en/articles/3790828-budget-rollovers)).
- **Monarch:** budgets per category or per group (since 2023); "Apply to all future months" when setting an amount; rollover per category with a starting balance; Flex budgeting splits spending into Fixed, Flexible and Non-monthly ([group budgets](https://www.monarch.com/group-level-budgeting), [rollover](https://help.monarch.com/hc/en-us/articles/4411119762196-Rollover-Budgets) *(snippet)*).
- **YNAB:** assigned amounts reset to 0 each month and leftover money carries over; what repeats is a "Target" ([month rollover](https://support.ynab.com/en_us/when-the-month-rolls-over-a-guide-rkyyd6qC9.md)).
- **Actual (tracking budget):** nothing carries over; "Copy until year end" overwrites later months; `#template` notes fill months when run ([docs](https://actualbudget.org/docs/getting-started/tracking-budget)).
- **Cashew (open source):** one repeating budget definition, no rows per month; category limits in a child table, each with its own amount and currency ([tables.dart](https://github.com/jameskokoska/Cashew/blob/main/budget/lib/database/tables.dart)).
- *(snippets)* PocketGuard: a rollover switch per category, overspending carried as a negative amount. Goodbudget: the monthly refill either adds the budget to what's left or resets to it. Money Lover: "Repeat this budget".

**Recommendation: dated rows with Copilot's carry-forward rule.** No month-start job, no copied rows; past months keep their own limit.

`category_limits`:

| Column | Type | Notes |
|---|---|---|
| `id` | UUIDv7 | |
| `category_id` | FK | |
| `start_month` | `YYYY-MM` | |
| `amount` | integer minor units in `currency`, nullable | NULL = no limit from this month |
| `currency` | text | |
| `base_amount` | integer | converted once, when saved |
| `base_rate` | integer | same convention as `transactions.base_rate`; NULL for the base currency |
| `pacing` | `'linear'` or `'upfront'` | |
| `created_at`, `updated_at`, `deleted_at` | | |

Unique (`category_id`, `start_month`) among live rows.
- The limit for month M is the live row with the largest `start_month` ≤ M.
- **From this month:** write the row for M. **This month only:** also write M+1 with the previous values, if M+1 has no row.
- Never change a row of an earlier month: that would rewrite past months.
- Version 1: limits on top-level categories only; the total budget is the sum of the limits; an "Unbudgeted ₹X" line for categories without a limit; no income budgets and no rollover (the owner wants the limit to repeat, not the leftover).

**Pitfalls**
- Refunds reduce spent.
- Exclude transfers, investments and Value change.
- Uncategorized and Unaccounted get no limit but still count in total spent.

## 2. Pace (expected spend so far)

**Findings**
- **Copilot:** a dotted line for the "ideal spending rate to stay within the current monthly budget", a solid line for actual spending, "Free to Spend" on top. Rent early in the month spikes the line, so recurring payments expected this month are left out of the chart. Category bars: green on pace, yellow to orange heading over, red once over; outlined bars show expected recurring spend ([dashboard](https://help.copilot.money/en/articles/6045480-dashboard-tab-overview), [categories](https://help.copilot.money/en/articles/9504513-categories-tab-overview)).
- **Cashew:** the bar has a "Today" marker; the text reads "You can spend {X}/day for {N} more days", X = (limit − spent) / N, N counting today (`getAmountPerDayString` in `budgetContainer.dart`).
- **Fixed costs:** Monarch keeps Fixed and Non-monthly spending out of Flex; PocketGuard's Pace tracks fixed bills separately ([Pace](https://pocketguard.com/pace/)); a developer write-up hit the day-1 rent problem, expects the full budget at once for fixed categories and doesn't judge pace before day 5 ([article](https://levelup.gitconnected.com/3457-on-the-first-of-the-month-four-versions-of-a-spending-pace-formula-09544cffda1b) *(snippet)*); Waypoint hides pace in the first half of the month while on track ([help](https://waypointbudget.com/help/budget-pace)).

**Formula** (integer minor units, the local calendar date, R14)
- D = days in the month; d = today's day (D for a past month); L = limit; S = spent (expenses − refunds).
- Expected: linear E = round(L · d / D); upfront E = L.
- Left R = L − S. Per day = R > 0 ? floor(R / (D − d + 1)), in whole rupees : 0.
- Status: S > L → over budget; else S > E → over pace (linear rows only from day 5); else on track.
- Month total: E = Σ linear L · d / D + Σ upfront L.

**Visual:** a bar filled to S / L with a thin tick at E / L; text such as "₹2,300 left · ₹191/day for 12 days", "₹800 over pace", "₹1,200 over". Colour on the bar, always with a word; amounts in the default text colour (R22).

**Pitfall:** rent due on the 5th shows as on track until it's paid (a `due_day` could fix that later).

## 3. Limits in another currency

**Findings**
- **YNAB:** one currency per plan ([help](https://support.ynab.com/en_us/using-multiple-currencies-in-ynab-a-guide-SyBF6PHno.md)).
- **Actual:** exchange rates typed by hand ([docs](https://actualbudget.org/docs/budgeting/multi-currency)).
- **Lunch Money:** budgets can be in other currencies; release #246 (12 Dec 2025) fixed each month at the rate on its first day, after users complained that new rates changed past months ([feedback](https://feedback.lunchmoney.app/budget/p/lock-closed-month)).
- **Cashew:** converts at the latest rate every time it shows a limit, so history drifts ([currencyFunctions.dart](https://github.com/jameskokoska/Cashew/blob/main/budget/lib/struct/currencyFunctions.dart)).

**Recommendation:** convert once, on save, with `convert()`; keep `amount`, `currency`, `base_amount`, `base_rate`. This is the owner's rule and matches transactions. Show "AED 1,500 · ₹…". Offer "Re-convert at today's rate", which writes a new row from the current month. (A per-month rate like Lunch Money's could come from `month_rates` later, but the current month has no closing rate yet.)

**Pitfall:** AED is pegged to the USD, so an INR limit set in AED drifts with USD/INR. Never re-convert silently.

## 4. An expense-first Home

**Findings**
- **Copilot's dashboard, top to bottom:** spending chart with Free to Spend, **To Review** (imported transactions not yet checked), Budgets, upcoming recurring payments, net this month. Its web app (December 2025) adds bulk review and keyboard shortcuts ([web](https://help.copilot.money/en/articles/11780342-copilot-money-for-web)).
- **Monarch:** dashboard widgets can be reordered or hidden ([dashboard](https://www.monarch.com/features/dashboard)).
- **Cashew:** the home list shows "the last 7 days containing a transaction".

**Phone layout (one column)**
1. Month header: "Dec · day 21 of 31", with arrows.
2. Summary: "₹48,200 spent of ₹70,000", a bar with the pace tick, "₹21,800 left · ₹1,981/day for 11 days", "+ ₹3,100 unbudgeted".
3. An Inbox chip only when items wait: "4 SMS to review →".
4. Category rows ≥ 44 px: name, "₹8,200 / ₹10,000" in `tabular-nums`, a bar with the tick, a status line. Order: over budget, then over pace, then by spend. About 8 rows, then "All categories". A row opens the category detail (sub-categories, transactions, limit, "+ Add" with the category prefilled).
5. The last 5 transactions, with "See all".
6. An add button that's always visible.

No accounts or investments on Home.

**Desktop (≥ 1024 px):** two columns. Left: the summary and a category table editable in place. Right: the cumulative spending chart, the Inbox and recent transactions.

## 5. Indian number format

**Observed output** (`en-IN`, INR; the same in all three engines unless noted)
- 1234567.89 → "₹12,34,567.89"; −1234567.89 → "-₹12,34,567.89".
- 1234567 → "₹12,34,567.00"; with `trailingZeroDisplay: 'stripIfInteger'` → "₹12,34,567"; with `maximumFractionDigits: 0`, 1234567.89 → "₹12,34,568".
- −0 → "-₹0.00" with the default `signDisplay`; "₹0.00" with `'negative'`.
- `currencySign: 'accounting'` → "(₹1,234,567.89)", **losing Indian grouping** in all three (CLDR's en-IN accounting pattern is still "¤#,##0.00;(¤#,##0.00)" in CLDR 49).
- AED → "AED 12,34,567.89"; USD → "$12,34,567.89".
- Compact: 1000 → ₹1K, 50000 → ₹50K, 99999 → ₹1L, 125000 → ₹1.3L, 1234567 → ₹12L, 12345678 → ₹1.2Cr, 34000000 → ₹3.4Cr, 12345678901 → ₹1.2KCr. Two significant digits by default; `maximumFractionDigits: 1` gives ₹12.3L.
- `compactDisplay: 'long'` for 1234567: Node gives "1.2 million", Safari's engine and Chrome "12 lakh" (CLDR 48 added the lakh words).
- Older data: en-IN compact used "T" for thousand up to CLDR 44 ("₹50T"). Apple's ICU source tag ICU-74222.203 has "K" but formats currency with a space after ₹ ("¤ #,##,##0.00") (read from the source, not checked on a device).
- WebKit bug 246646 (compact notation ignoring `maximumFractionDigits`) was fixed in October 2022. No open en-IN grouping bug found in WebKit or Chromium.
- `trailingZeroDisplay` and `signDisplay: 'negative'` need Chrome 106 / Safari 15.4 (MDN compatibility data).

**Recommendation**
- **Default grouping `indian`** in `DEFAULT_SETTINGS`, applied to every currency (en-IN and en-US differ only from 1,00,000 up). `parseAmount` already ignores commas.
- **`formatMoney`:** keep the current options, change `signDisplay: 'auto'` to `'negative'`; add a `whole` option (`maximumFractionDigits: 0`) for budget figures and totals; keep paise in transaction lists.
- **Compact numbers:** replace `compactTick` (hard-coded `'en'` compact, ignoring the setting) with an own function; it gave identical output in Node and Safari's engine:
  ```ts
  const IN1 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });
  const UNITS = [[1e7, 'Cr'], [1e5, 'L'], [1e3, 'K']] as const;
  export function compactIndian(major: number, symbol = '₹'): string {
    const abs = Math.abs(major), sign = major < 0 ? '-' : '';
    let i = UNITS.findIndex(([u]) => abs >= u);
    if (i === -1) return `${sign}${symbol}${IN1.format(Math.round(abs))}`;
    let r = Math.round((abs / UNITS[i][0]) * 10) / 10;
    if (i > 0 && r >= UNITS[i - 1][0] / UNITS[i][0]) { i -= 1; r = Math.round((abs / UNITS[i][0]) * 10) / 10; } // 99,950 → 1L, not 100K
    return `${sign}${symbol}${IN1.format(r)}${UNITS[i][1]}`;
  }
  ```
  Sample output: 12345 → ₹12.3K, 50000 → ₹50K, 95000 → ₹95K, 99949 → ₹99.9K, 99950 → ₹1L, 150000 → ₹1.5L, 1234567 → ₹12.3L, 9995000 → ₹1Cr, 34000000 → ₹3.4Cr, −50000 → -₹50K. For international grouping: `Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })`.
  (The function above takes major units as a JS number: fine for display, never for arithmetic, R13.)
- **Axis ticks:** ₹50K (not ₹0.5L), ₹1.2L, ₹3.4Cr, at round steps.
- **Never compact in lists:** "Cr" also means credit on Indian statements.
- **Avoid** `currencySign: 'accounting'` and `compactDisplay: 'long'`.

## Not verified
- Monarch, Money Lover, PocketGuard, Goodbudget and the pace write-up were seen only through search snippets (403).
- Spendee; Copilot's exact pace maths.
- Safari on a real iPhone (only macOS 27's JavaScriptCore was run).
