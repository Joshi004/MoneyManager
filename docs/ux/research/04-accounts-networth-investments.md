# Research: institution logos, account cards, net worth, investments

| | |
|---|---|
| **For phases** | [UX_PLAN.md](../../../UX_PLAN.md) U3 (institution registry and logos), U10 (Accounts), U11 (Net worth), U12 (Investments) |
| **Gathered** | 2026-12-21, by web research. Simple Icons coverage was checked by requesting public jsDelivr URLs (brand names only); Wikimedia licences through the Commons API |
| **Use** | Background for the phase agents. Licence statements change: check each logo's file page again before bundling it. Nothing here is legal advice |

## 1. Institution logos

**Findings**
- **Clearbit's free Logo API** shut down after 8 Dec 2025 ([changelog](https://clearbit.com/changelog/2025-11-24)).
- **logo.dev free plan:** 500K requests a month; attribution needed only for commercial projects, not for an individual's project that earns nothing ([attribution](https://www.logo.dev/docs/platform/attribution)). The docs say "Every plan can self-host the images that the Logo.dev API returns", downloaded with `GET /v2/brands/logo` and the secret key, not from the CDN ([self-hosting](https://www.logo.dev/docs/platform/self-hosting)); search-indexed copies of the same docs said only Pro and Enterprise could self-host, so confirm first. SVG is Enterprise-only ([images](https://logo.dev/docs/logo-images/introduction)).
- **Brandfetch:** free with no attribution, but logos must be hotlinked, not stored; offline use needs Enterprise ([guidelines](https://docs.brandfetch.com/logo-api/guidelines)).
- **Favicon services** (Google `s2/favicons`, DuckDuckGo `ip3/{domain}.ico`) are undocumented; Google's `sz` is only a hint and falls back to 16 px or a globe with a 404 ([write-up](https://dev.to/derlin/get-favicons-from-any-website-using-a-hidden-google-api-3p1e)); DuckDuckGo serves 16–32 px ICO files ([vendor doc](https://www.logo.dev/docs/duckduckgo-favicon-api)).
- **Simple Icons:** the project is CC0, but trademarks stay with their owners, who can ask for removal ([disclaimer](https://github.com/simple-icons/simple-icons/blob/develop/DISCLAIMER.md)). v16.41.0 has HDFC Bank #004B8D, Axis #971A4D, ICICI #AE282E, Paytm #20336B, Zerodha #387ED1. Amazon Pay was removed in 15.0.0 ([release](https://github.com/simple-icons/simple-icons/releases/tag/15.0.0)), yet jsDelivr's `@latest` URL still served an old copy.
- **Wikimedia Commons:** most of these logos are marked public domain ("PD-textlogo") with a "Trademarked" tag. Kotak and IPPB exist only as non-free fair-use files.
- **Official press kits:** none found, except Amazon Pay's merchant kit ([kit](https://pay.amazon.com/marketingkit)).
- **Bank domains:** the RBI required banks to move to `.bank.in` by 31 Oct 2025 ([RBI](https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=12837)). Wikidata lists hdfc.bank.in, sbi.bank.in, icici.bank.in, axis.bank.in, kotak.bank.in, pnb.bank.in, idfcfirst.bank.in, ippbonline.bank.in.
- **Trademark law:** infringement in India needs use "in the course of trade" (Trade Marks Act s.29, [text](https://www.indiacode.nic.in/bitstream/123456789/1993/1/a199947.pdf)). A private app that identifies the owner's own accounts is low risk (not legal advice).

| Institution | Best source | Status |
|---|---|---|
| HDFC Bank | [Commons](https://commons.wikimedia.org/wiki/File:HDFC_Bank_Logo.svg) · Simple Icons `hdfcbank` | Public domain, trademarked |
| Axis Bank | [Commons](https://commons.wikimedia.org/wiki/File:AXISBank_Logo.svg) · `axisbank` | Public domain, trademarked |
| SBI | [Commons](https://commons.wikimedia.org/wiki/File:SBI-logo.svg) | Public domain, trademarked |
| PNB | [Commons](https://commons.wikimedia.org/wiki/File:Punjab_National_Bank_new_logo.svg) | Public domain, trademarked |
| ICICI Bank | [Commons](https://commons.wikimedia.org/wiki/File:ICICI_Bank_Logo.svg) · `icicibank` | Public domain, trademarked |
| Kotak | The bank's own site, or the logo.dev API | Wikipedia's file is non-free; logo.dev allows self-hosting |
| IDFC First | [Commons](https://commons.wikimedia.org/wiki/File:Logo_of_IDFC_First_Bank.svg) | Public domain |
| DCB Bank | [Commons](https://commons.wikimedia.org/wiki/File:Development_Credit_Bank.svg) | Public domain, trademarked; not verified as the current design |
| Niyo | The company's site, logo.dev, or a monogram | No free file found (unverified) |
| IPPB | The bank's own site, or logo.dev | Wikipedia's PNG is non-free |
| Paytm | [Commons](https://commons.wikimedia.org/wiki/File:Paytm_Logo_(standalone).svg) · `paytm` | Public domain, trademarked |
| Amazon Pay | [Commons](https://commons.wikimedia.org/wiki/File:Amazon_Pay_logo.svg) | Public domain, trademarked |
| Zerodha | [Commons](https://commons.wikimedia.org/wiki/File:Zerodha_logo.svg) · `zerodha` | Public domain, trademarked |
| Groww | [Commons](https://commons.wikimedia.org/wiki/File:Groww_app_logo.png) | Public domain (PNG only) |
| Mashreq | [English Wikipedia](https://en.wikipedia.org/wiki/File:Mashreq_logo_2022.svg) | Public domain, trademarked (not on Commons) |

**Recommendation**
- **Bundle the logos at build time; never fetch them at runtime.** Files served from the app's own origin are precached by the service worker, work offline, and tell no third party which banks the owner uses.
- **Pick about 15 files by hand:** Commons and Simple Icons first; for gaps the institution's own website icon (apple-touch-icon or header SVG); then a one-off logo.dev download; otherwise a monogram.
- **A registry in `packages/core`:** `{ key, name, aliases[], domains[] (old + .bank.in), kind, color, logo, mono?, monogram }`. A pure `resolveInstitution(text)` normalises the text (lowercase, drop punctuation and the words bank/ltd/limited/the), tries an exact alias match, then a token match, otherwise returns null. A per-account choice handles misses.
- **One `InstitutionLogo` component:** a rounded-square tile, 40 px in list rows and 56–64 px in headers, the logo inset about 15 %; a white plate with a hairline border in both themes; an optional mono style (the white Simple Icons glyph on the brand colour); fallback a monogram on the registry colour, or on a colour derived from the name (as Plaid does, [docs](https://plaid.com/docs/api/institutions/)). Cash and Lent accounts use type icons; a small type badge tells an HDFC savings account from an HDFC credit card.

**Pitfalls**
- Brandfetch's free tier forbids storing logos; the favicon endpoints are undocumented and low-resolution.
- Cross-origin images cached by a service worker are opaque responses: Chrome counts each as about 7 MB, and a cached error can stick ([Workbox](https://developer.chrome.com/docs/workbox/caching-resources-during-runtime)).
- Pin icon-set versions.
- In a public repository, a registry holding only the owner's banks reveals them: seed it with about 30 common institutions.

## 2. Account cards and the accounts list

**Findings**
- **Copilot:** a net-worth chart on top whose timeframe drives every row's % change; sections Credit cards, Depository, Investments, Loans, Other, each with a total; credit-card rows show balance and utilisation, a green dot at 33 % or less ([accounts tab](https://help.copilot.money/en/articles/6213732-accounts-tab-overview)).
- **Monarch:** Dec 2024 denser desktop rows, collapsible groups, a summary with an Amounts/Percents toggle ([refresh](https://www.monarch.com/monarch-brand-refresh)); June 2026 filters across account types that also apply to the charts and summary ([update](https://www.monarch.com/blog/june-product-update)); account pages hold notes, balance-history edits and CSV export ([help](https://help.monarch.com/hc/en-us/sections/32460844908692-Account-Management)).
- **Revolut:** users ask to see each currency account's balance in the base currency ([community](https://community.revolut.com/t/stop-updating-ui-with-a-terrible-ux-changes/125058)).
- **CRED:** the card list shows outstanding, minimum due, limit and a Pay button (2018 review; current layout unverified, [YourStory](https://yourstory.com/2018/12/app-friday-kunal-shah-cred)).
- **Balance privacy:** SBI YONO and Jupiter hide balances behind an eye icon ([community](https://community.jupiter.money/t/account-balance-toggle-on-off/46226)); Kite has a privacy mode ([support](https://support.zerodha.com/category/trading-and-markets/general-kite/others-kite/articles/privacy-mode-on-kite-app)).
- **NN/g:** cards are harder to scan than lists ([article](https://www.nngroup.com/articles/cards-component/)).
- Apple Wallet patterns were not researched.

**Recommendation:** one `AccountCard` in three densities, reused on Accounts, Net worth, the account pickers, the Inbox and transfers.
- `row` (phone): logo, name and "HDFC · ••1234"; the native balance right-aligned; the base-currency equivalent underneath when the currency differs ("AED 4,200 · ≈ ₹96,000"); change since the last month-end.
- `tile` (desktop grid, pickers): the same content.
- `hero` (an account's page): for card accounts a card-shaped tile (ratio 1.586) in the brand colour.
- Groups Bank, Wallets, Cash, Lent, Credit cards, Other assets, each collapsible with a subtotal in the base currency. Credit cards show "Outstanding ₹X" as a labelled positive amount, subtracted in totals; limit and utilisation optional. A summary strip: Cash, Card debt, Net. An eye toggle masks amounts.
- **An account's page:** the hero card; a balance trend from the ledger's month-end balances; recent transactions; linked debit cards with mask and status; actions Add, Transfer, Edit, Close.
- **Desktop:** groups on the left, a sticky summary on the right with an amount/% toggle.

**Pitfalls**
- Card grids on phones make comparison harder.
- A logo alone can't separate two accounts at one bank: keep the last 4 digits and the type.
- Minus signs on liabilities confuse people.
- Mixed currencies need an "FX as of" note.

## 3. The net worth page

**Findings**
- **Finary:** one selector (gross, net, financial) changes "the headline amount, the evolution chart, the breakdown card and the table" together ([help](https://help.finary.com/en/articles/6521637-gross-net-and-financial-wealth)).
- **Copilot:** assets and debts as one line or two; live balance estimates drawn dashed ([investments tab](https://help.copilot.money/en/articles/5377645-investments-tab-overview)); users ask for an "All" range ([request](https://feedback.copilot.money/feature-requests/p/view-2-years-all-data-in-net-worth-chart)).
- **Monarch:** line and breakdown charts with type filters ([update](https://www.monarch.com/blog/net-worth-improvements-and-more)). **Kubera:** Recap reports change in value or allocation per period ([help](https://help.kubera.com/article/114-what-is-recap-in-kubera)).
- **Explaining change:** Ghostfolio plots invested capital against value to separate contributions from market gains (third-party docs mirror, [docs](https://ghostfolio-docs.pages.dev/analyzing-portfolio-performance)); Sharesight splits returns into capital, payout and currency gains ([performance](https://sharesight.com/investment-portfolio-performance)); the accounting statement of owner's equity splits a change into retained earnings, contributed capital and market valuation ([UMN](https://extension.umn.edu/farm-finance/statement-owners-equity)). No consumer app found that shows a full net-worth bridge.
- **Chart choice:** pie charts for "five max" values, beyond that stacked bars ([Datawrapper](https://www.datawrapper.de/blog/pie-charts)); treemaps for many or nested items ([ONS](https://digitalblog.ons.gov.uk/2017/02/28/the-humble-pie-chart-part2)).

**Recommendation**
- **Hero:** net worth in the base currency (lakh/crore), change since the last month-end (₹ and %), "prices and FX as of".
- **Assets and liabilities:** two totals; one horizontal 100 % bar of Cash, Stocks, Mutual funds and Other assets, card debt its own bar; the same class colours on every page; each class row links to Accounts or Investments.
- **Trend:** a monthly area chart from the month-end closes since June 2020, plus a dashed live point for the open month; ranges 1Y, 3Y, 5Y, All, optionally an Indian financial-year (Apr–Mar) view; a toggle to stack Cash and Asset Value.
- **"What changed" for any period**, from the stored close figures: Opening → +Income → −Spending → −Unaccounted → Market (change in Asset Value − net invested) → FX → Residual → Closing. Check the identity against DESIGN.md's definitions. The desktop adds a month-by-month table; the phone shows the waterfall plus expandable months. Recharts has no waterfall: floating bars (`[start, end]` values) or a transparent stacked base.

**Pitfalls**
- Net invested moves cash into assets and doesn't change net worth: don't count it twice.
- Always show a residual, so the bridge adds up.
- Label the open month "so far".
- No donuts with more than five slices.
- History must use the stored month-end prices and FX, not today's.

## 4. The investments page

**Findings**
- **Kite:** holdings columns instrument, qty, avg cost, LTP, current value, P&L, net change, day change ([TradingQnA](https://tradingqna.com/t/holdings-in-kite/19706)); hovering shows ₹ and % ([support](https://support.zerodha.com/category/trading-and-markets/general-kite/kite-holdings/articles/how-do-i-see-the-net-change-and-day-change-in-holdings-on-kite-3-in-and-absolute-values)); mobile has an invested/current/P&L header and an Analytics treemap ([docs](https://kite.trade/docs/kite/kite-mobile/portfolio/)).
- **Console:** filters by type (Equity, Equity MF, Debt MF, Gold, …), sector, account and tags; XIRR for Equity, MF or Combined, benchmarked against the Nifty ([analytics](https://support.zerodha.com/category/console/portfolio/console-holdings/articles/console-analytics)); Zerodha says XIRR is less meaningful for holdings under a year ([support](https://support.zerodha.com/category/console/portfolio/console-holdings/articles/xirr-and-cagr-for-equity)).
- **Groww:** Active vs Lifetime XIRR ([update](https://groww.in/updates/xirr-feature-update-groww)); value-vs-invested chart, sector, market cap and a Nifty 50 comparison ([update](https://groww.in/updates/portfolio-analysis-on-groww)); its row labels unverified.
- **INDmoney:** fund analytics show invested, current, absolute return, one-day move, XIRR, market cap, sector ([page](https://www.indmoney.com/mutual-funds/portfolio-analytics)).
- **Price freshness:** fund NAVs are due by 11 pm the same day ([AMFI](https://amfiindia.com/investor-corner/knowledge-center/net-asset-value.html)); Coin loads NAVs in batches at about 1 am and 8:30 am, and about 12:30 pm for fund-of-funds and international funds ([TradingQnA](https://tradingqna.com/t/coin-nav-change/179596)); Ghostfolio marks prices carried forward from earlier days (`isCarriedForward`, v3.60.0) and has a treemap ([changelog](https://github.com/ghostfolio/ghostfolio/blob/main/CHANGELOG.md)).
- **Colour:** Indian brokers show gains green and losses red (observed convention, no style guide found); colour must not be the only cue ([WCAG 1.4.1](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)). `Intl.NumberFormat('en-IN')` gives ₹12,34,567.50 and compact ₹12.35Cr (Node 24).

**Recommendation**
- **Route** `/investments`, `/portfolio` redirecting to it; segments All, Stocks, Mutual funds.
- **Header:** current value, invested, unrealised P&L (₹ and %), since month-end, XIRR, realised P&L for this financial year. "Since month-end" = current value − (last month-end value + net invested since); it replaces day change, as there's no daily price history.
- **Phone row:** the name with a chip ("Direct · Growth"), "qty × avg" muted underneath; on the right the value and P&L in ₹ and % with a sign and ▲/▼. A sort sheet. A tap opens the holding's page: lots, folio, realised P&L, XIRR, price date, a sparkline of month-end prices.
- **Desktop table:** Instrument, Qty, Avg cost, Price (as of), Invested, Value, P&L, P&L %, Since month-end, Weight, XIRR; sortable columns, sticky header and first column, a totals row, tabular numerals.
- **Allocation:** a Stocks vs Mutual funds bar; stocks by sector, funds by SEBI category; on the desktop a treemap sized by value and coloured by P&L %, on the phone bar lists.
- **Prices:** show each price's date; flag stale prices with an icon and a count on the totals ("2 prices stale"): a stock price is stale when older than the last trading day, a NAV when older than its expected NAV date. A missing price falls back to the last month-end price, then to cost, clearly labelled; never zero.

**Pitfalls**
- XIRR on holdings younger than a year.
- Splits and bonuses distort price comparisons: compute on values.
- "1D" labels without daily data.
- Red and green without signs.
- Mixing realised and unrealised P&L.
- `en-IN` formatting applies lakh grouping to AED amounts too.
