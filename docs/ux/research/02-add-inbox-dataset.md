# Research: quick add, Inbox review, decision data, category taxonomy

| | |
|---|---|
| **For phases** | [UX_PLAN.md](../../../UX_PLAN.md) U2 (message decision log), U7 (Add and edit), U8 (Inbox), U15 (Categories) |
| **Gathered** | 2026-12-21, by web research. Pages marked *(snippet)* refused the fetcher; their content comes from search-engine excerpts |
| **Use** | Background for the phase agents. Check versions and browser support again before relying on a detail: these pages change |

## 1. Quick-add expense

**Findings**
- **Copilot field order:** type (Regular/Income/Transfer) → date → name → amount "as an Expense or Refund" → category → account → SAVE ([help](https://help.copilot.money/en/articles/4038706-creating-manual-transactions)).
- **Wallet (BudgetBakers):** Income/Expense/Transfer, then amount, account and category. Note, labels, payee and date are optional. The Save button appears only after the number pad is swiped down *(snippet, [help](https://support.budgetbakers.com/hc/cs-cz/articles/7149271363090))*.
- **Currency on the amount:**
  - Toshl: "tap the currency button next to the numeric keyboard"; it suggests the day's rate, accepts a custom rate and remembers the last currency (2012, [blog](https://toshl.com/blog/travel-with-toshl-finance-keep-on-top-of-your-expenses-in-different-currencies/)).
  - Money Lover: tap the currency, pick USD, type 3; the app converts to the wallet's currency *(snippet, [help](https://moneylover.zendesk.com/hc/en-us/articles/35483252404889))*.
  - Cashew: a conversion button on the amount, showing the original and converted amounts ([FAQ](https://cashewapp.web.app/faq.html), [README](https://github.com/jameskokoska/Cashew)).
- **Calculator:**
  - YNAB's keypad has operators; × and ÷ came to iOS in June 2026 ([help](https://support.ynab.com/en_us/using-the-calculator-an-overview-Sy52riYRc.md), [what's new](https://www.ynab.com/whats-new/the-clearest-way-to-enter-transactions)).
  - Actual Budget evaluates `16.99*1.1` typed into amount fields ([docs](https://actualbudget.org/docs/getting-started/tips-tricks)).
- **The iOS keyboard on the web:**
  - `inputmode="decimal"` gives digits and a decimal key only: no minus, no operators, and the separator follows the locale ([CSS-Tricks](https://css-tricks.com/everything-you-ever-wanted-to-know-about-inputmode/)).
  - Safari lays the keyboard over the page. `interactive-widget` arrives in the iOS 27.3 beta, and `resizes-content` was reported buggy in November 2026 ([WebKit 259770](https://bugs.webkit.org/show_bug.cgi?id=259770)).
- **Category suggestions:** Cashew assigns a category from the transaction's name; Money Lover suggests one after three identical entries *(snippet)*.
- **Desktop:**
  - YNAB: Shift+N for a new transaction, Tab between fields ([help](https://support.ynab.com/en_us/keyboard-shortcuts-Skw9Xp9A9.md)).
  - Actual: T opens a new row, Enter saves and keeps the form open, Ctrl+Enter saves and closes.
  - Monarch: ⌘K → "Create transaction" *(snippet)*.

**Recommendation:** one bottom sheet in which a typical expense is the amount plus two taps.
1. A segmented control: Expense | Income | Transfer, plus "More" (§2).
2. A large amount display driven by an in-app keypad on touch devices (0–9, `.`, ⌫, + − × ÷), with no native keyboard.
   - An "INR ▾" chip beside the amount opens recent currencies plus search.
   - When the currency differs from the account's, show "≈ ₹1,712 · 1 USD = ₹85.60 · 21 Dec" and an "Actual charge" link.
   - Default to the account's currency, with the last foreign currency first among the recents. Toshl's sticky currency risks wrong entries after a trip.
3. A grid of top-level category icons, with a Suggested/Recent row first. Tapping a parent swaps in its sub-category chips plus "Other"; the choice reads "Food › Groceries".
4. An account chip (logo + last 4 digits), defaulting to the last account used for that type and currency.
5. Date chips: Today · Yesterday · Pick (local date, R14).
6. One collapsed "Details" row summarising merchant · note · labels · time.
7. A full-width Save button fixed at the bottom, above the keypad.

On the desktop, the same component in a right-hand panel:
- a plain text input that accepts expressions;
- `N` or ⌘K opens the form;
- tab order: amount → category (type-ahead) → account → date;
- Enter saves, ⌘Enter saves and starts another, Esc closes.

**Pitfalls**
- Keypad keys must be real `<button>`s, and the value must be announced. No authoritative guidance was found on this, so test with VoiceOver.
- Support paste and hardware keys.
- Parse expressions with a small parser in `packages/core`, straight to minor units; never `eval`.
- Display Indian digit grouping, but parse plain digits.
- Show the date of the exchange rate.
- Don't rely on iOS 27.3's `interactive-widget` yet.

## 2. Rare transaction types

**Findings**
- **Copilot** has three types. A refund is a sign choice on a regular transaction, and a refund split off a payment is switched from Income to Regular ([types](https://help.copilot.money/en/articles/3971267-transaction-types), [refunds](https://intercom.help/copilotmoney/en/articles/5325170-refund-transactions)).
- **YNAB** records a refund as an inflow to the original category ([help](https://support.ynab.com/en_us/credit-card-refunds-and-returns-H1J7qDWkj.md)).
- **Apple HIG:** about five segments at most on iPhone ([HIG](https://developer.apple.com/design/human-interface-guidelines/segmented-controls)).
- **NN/g:** show frequent options first, defer rare ones, and avoid more than two levels of disclosure ([2006](https://www.nngroup.com/articles/progressive-disclosure/)).

**Recommendation**
- Three segments only.
- **Refund:** a "Refund" toggle under Expense (same category, money in), plus a "Record refund" action on an existing expense that prefills and links to it.
- **Investment / redemption:** selectable from "More types" in the full editor *(in this app: from an instrument's page, as today, and from Inbox drafts; see UX_PLAN.md U7)*.
- **"Pay card bill":** a preset Transfer, started from a credit-card account's page or from a card-payment SMS.
- **Redeem:** drop it from quick add.

**Pitfalls**
- When editing, always show the current type, even a rare one.
- Recompute an automatically set type when the account changes.
- Refunds must never count as income.

## 3. Inbox review queue

**Findings**
- **Monarch:** a stack of cards. Category, tags, notes and splits are edited on the card; swipe right marks it reviewed, left skips it ([2024](https://www.monarch.com/review-on-the-go-and-smart-split)). New transactions can be flagged for review, or only uncategorized ones *(snippet)*.
- **Copilot:**
  - a "To Review" list on the dashboard; tapping an item edits it; MARK AS REVIEWED dismisses the whole list ([April 2026](https://help.copilot.money/en/articles/6045480-dashboard-tab-overview));
  - a blue dot means needs review, red means a split mismatch ([guide](https://help.copilot.money/en/articles/9834380-transaction-dot-color-guide));
  - the Mac card is capped at 25 items so nobody reviews 100+ at once by accident ([2023](https://www.copilot.money/dispatch/to-review-card-for-mac));
  - web keys: arrows to move, X select, R reviewed, C category ([August 2026](https://help.copilot.money/en/articles/11780342-copilot-money-for-web)).
- **Simplifi:** one transaction at a time; a button or swipe right marks it reviewed, Skip or swipe left defers it, with undo. Bulk review is web-only ([September 2026](https://support.simplifi.quicken.com/en/articles/16634429-how-to-review-your-transactions-in-quicken-simplifi-mobile-app)).
- **Origin:** the queue ends with "All set" ([December 2025](https://useorigin.com/resources/blog/never-wonder-where-your-money-went-introducing-review-transactions)).
- **NN/g:** swipe actions need a confirmation or a very visible undo, and swipes are hard to discover ([2017](https://www.nngroup.com/articles/contextual-swipe/)).
- **SMS-based trackers:**
  - Indian SMS trackers mostly add transactions automatically from regexes; accuracy varies by bank, and merchants can be vague, e.g. "POS TERMINAL 4523" ([Finny, March 2026](https://getfinny.app/blog/sms-expense-tracking-app)).
  - PennyWise turns SMS from unsupported banks into "suggested transactions" ([repo](https://github.com/sarim2000/pennywiseai-tracker)).
  - When a bank changes its SMS wording, regexes break silently ([DEV](https://dev.to/automate-archit/automate-your-upi-transaction-tracking-60-lines-of-python-free-works-offline-5gcm)).

**Recommendation**
- **The card is the ledger row,** drawn by the ledger list's own renderer from the same draft that Save will write. Example: "− ₹1,712.00 · HDFC ••4321 · Food › Restaurants · Today 20:14"; below it "USD 20.00 · est. rate", or "Merge into ₹1,712 · 19 Dec". The SMS and the template id are one tap away.
- **Status:** "Ready", or amber chips that name the problem (Category?, Account?, Unknown template, Not your account, Possible duplicate).
- **Actions:** visible Confirm and Ignore buttons, with swipes only as shortcuts. Ignore shows an undo toast, and Ignored stays a filter you can restore from, so no confirmation dialog is needed. Tapping a card opens the same prefilled editor as Edit.
- **Bulk:** "Confirm N ready" covers only complete items with no warnings. List them first, give one undo for the whole batch, and cap the batch (Copilot uses 25).
- **Layout:** group by day, newest first, ending with "All caught up". On the desktop, the list on the left and the editor on the right; arrows or j/k to move, Enter confirm, I ignore, ⌘Z undo.

**Pitfalls**
- A preview built by separate code will drift from what is saved.
- Swipes clash with vertical scrolling.
- Bulk confirm must never include partly parsed items.
- A merge must show both sides.

## 4. Data for a future local model

**Findings**
- **What to record:**
  - SE-ML: the model's input and output, the user's correction, timestamp and context, traceable to model versions ([May 2026](https://se-ml.github.io/best_practices/04-user-feedback/)).
  - CorrectionOps saves each prediction with its instruction version, then compares it with the later human decision ([GitHub Next](https://github.github.com/gh-aw/experimental/correction-ops/)).
- **Formats:**
  - Prodigy stores `answer` (accept/reject/ignore) with input and task hashes and `_timestamp` ([forum](https://support.prodi.gy/t/what-do-the-accept-reject-and-ignore-buttons-do/5036)).
  - Label Studio predictions carry `model_version` and character-offset spans ([docs](https://labelstud.io/guide/predictions)).
  - GLiNER uses inclusive token-level spans ([docs](https://urchade.github.io/GLiNER/training.html)).
  - GLiNER2 takes JSONL `input`/`output` and suggests 10–20 epochs ([tutorial](https://raw.githubusercontent.com/fastino-ai/gliner2/main/tutorial/9-training.md)).
  - mlx-lm LoRA reads `train/valid/test.jsonl` in chat format ([DagsHub](https://dagshub.com/docs/integration_guide/apple_mlx_lm/)).
- **Models:**
  - FinnAI SLM v2 (Qwen3-1.7B, Indian SMS): strict record exact match 97.97 vs ~28 untuned, amount 99.53, on its own synthetic test; returns `{}` for OTP and promo messages ([card](https://huggingface.co/finndot/finnai-slm-v2)).
  - FunctionGemma-270M Indian bank-SMS parser: about 250 MB as GGUF; no accuracy figures published ([card](https://huggingface.co/kartikaybagla/functiongemma-bank-sms-parser)).
  - Merchant extraction study with 6,125 training examples ([arXiv 2606.08051](https://arxiv.org/html/2606.08051)):

    | Model | F1 |
    |---|---|
    | Gemma 3 270M, untuned | 0 |
    | Gemma 3 270M | 87.35 |
    | Gemma 3 1B | 93.93 |
    | Gemma 3 4B | 96.24 |
    | 8B | 96.75–96.95 |

  - GLiNER2: 205M parameters, runs on CPU, extraction driven by a schema ([arXiv](https://arxiv.org/abs/2507.18546)).
  - NuExtract-2.0-2B (MIT licence, GGUF available) extracts without training from a JSON template ([card](https://huggingface.co/numind/NuExtract-2.0-2B)).
  - Apple: "no longer supporting adapters as of OS 27" ([forum](https://developer.apple.com/forums/thread/831314)), so Apple's on-device model could only be used as it is, without fine-tuning (and SPEC v0.23 rules it out anyway).
- **How many examples:** OpenAI's minimum is 10, with gains from 50–100; that applies to large hosted models ([guide](https://developers.openai.com/api/docs/guides/supervised-fine-tuning)).
- **CRF:** no paper found on CRF tagging of SMS; the closest is BIO tagging of payment messages ([arXiv 2602.14009](https://arxiv.org/abs/2602.14009)).

**Recommendation**
- Keep the raw message unchanged. Add an append-only event log and derive the current outcome from it. Export JSONL on the Mac.
- **Record capture spans now.** Regexes with the `d` flag return group indices ([MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/RegExp/hasIndices)), so every template parse yields span labels for free. For a corrected field, look for the final value in the text; if it isn't there, mark the field as not extractable from the text.
- **What a model would learn:** only fields that can be read from the SMS text: is it a transaction, direction, amount, currency, original amount and currency, last 4 digits, raw counterparty, date/time, balance, reference.
- **What it wouldn't:** account, category, labels and the normalised merchant depend on the owner's setup; keep those as rules learned from history.
- Keep ignored messages, with their reasons, as negative examples.
- **Order of work:**
  1. Log now.
  2. At a few hundred labelled messages covering every template (a judgement, not a sourced figure), compare NuExtract and GLiNER2, untrained, against the regexes. Hold data out by template, not at random.
  3. Fine-tune GLiNER2, or a model of 1B parameters or fewer with mlx-lm, only if step 2 falls short.
  4. Use a model only for "Unknown template" messages, which still land in the Inbox.

Suggested event-log shape (adapted to this app in UX_PLAN.md U2, where an Inbox item is a group of raw messages built in the browser rather than a stored row):
```sql
CREATE TABLE inbox_events (
  id TEXT PRIMARY KEY,               -- UUIDv7
  inbox_item_id TEXT NOT NULL,
  kind TEXT NOT NULL,                -- parsed|confirmed|merged|ignored|undone|ledger_edited
  actor TEXT NOT NULL,               -- parser|owner
  parser_version TEXT,               -- build/git sha
  template_id TEXT, template_version INTEGER,
  proposed_json TEXT,                -- fields + spans[{field,start,end}] + warnings
  final_json TEXT,                   -- saved fields; NULL if ignored
  corrected_fields TEXT,             -- JSON array of field names
  editor_opened INTEGER,             -- 0/1: confirmed unseen vs checked
  transaction_id TEXT,
  ignore_reason TEXT,                -- not_txn|duplicate|not_my_account|promo|other
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
);
CREATE INDEX inbox_events_item ON inbox_events(inbox_item_id, created_at);
```

**Pitfalls**
- Labels change when the ledger is edited later, so export from the latest state too.
- A merge copies the merchant spelling of the older manual entry.
- One-tap confirms without opening the editor are weaker labels.
- Near-duplicate templates leak between training and test data.

**Privacy**
- D1 encrypts data at rest ([docs](https://developers.cloudflare.com/d1/reference/data-security/)).
- Exports go only to the git-ignored `data/` folder (R10).
- No hosted labelling or fine-tuning services.
- Raw SMS never appear in Worker logs.
- Before anything leaves the Mac, replace digits, balances, UPI ids and names with typed placeholders, then recompute the spans.
- OTPs are already dropped at capture.
- Provide a purge command.

## 5. Category taxonomy

**Findings**
- **"Other" at the parent level:**
  - Quicken files transactions booked to a parent under a synthetic "Other" sub-row, which users confuse with their own "Other" sub-category ([forum](https://community.quicken.com/discussion/7925479/budget-other-sub-category-not-included-in-parent-category)).
  - PocketSmith advises treating the parent as a container and rolling totals up ([help](https://learn.pocketsmith.com/article/184-sub-categories-and-nesting)).
  - Monarch puts Uncategorized inside an "Other" group *(snippet)*.
- **One parent or several:**
  - Lunch Money keeps each category in exactly one group, citing the hierarchy ([request](https://feedback.lunchmoney.app/categories-tags/p/allow-categories-to-be-children-of-more-than-group)); for repeated names it suggests prefixes, and users point out that a bare "Other" is ambiguous in lists ([request](https://feedback.lunchmoney.app/categories-tags/p/allow-categories-with-the-same-name)).
  - Monarch allows one category and many tags per transaction *(snippet)*; Copilot's tags cut across categories ([help](https://help.copilot.money/en/articles/9554367-tags-vs-categories)).
  - NN/g: multiple parents help when users genuinely split between homes, but they break breadcrumbs and add mental load ([2018](https://www.nngroup.com/articles/polyhierarchy/)).
  - Taxonomists warn that multiple parents lead to double counting ([blog](https://accidental-taxonomist.blogspot.com/2022/04)).

**Recommendation**
- "Other" stays a real top-level category. "Uncategorized" stays a system state for warnings, not something you pick.
- The sub-level "Other" chip saves the parent itself, with no sub-category. Reserve the name "Other" for it, show "Food › Other" everywhere, and report it as its own sub-row.
- The same sub-category name may exist under several parents, as separate rows unique within each parent. Labels cover ideas that cut across categories (trips, reimbursable spending). Optionally, a report can pivot by sub-category name.

**Pitfalls**
- A true many-to-many link that stores only the sub-category id makes the parent ambiguous and double counts.
- Renames and archiving apply per row.
- Search results must tell "Fuel (Car)" from "Fuel (Travel)".

## Not verified
- How Splitwise, Spendee, Axio/Walnut, Jupiter and Fold handle quick entry.
- Whether any named app uses Today/Yesterday date chips or bank logos.
- Whether Monarch has undo for swipes.
- Accessibility guidance for custom keypads.
- Whether the final iOS 27.3 release ships `interactive-widget`.
