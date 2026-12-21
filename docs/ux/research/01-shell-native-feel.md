# Research: native feel on the iPhone, a real desktop app on the Mac

| | |
|---|---|
| **For phases** | [UX_PLAN.md](../../../UX_PLAN.md) U3 (design foundation), U4 (app shell and navigation), U7 (sheets, keyboard), U9 (lists, master–detail), U16 (quality pass); §5 and §6 of the plan |
| **Gathered** | 2026-12-21, by web research. Versions from the npm registry that day: react 19.3.1, react-router 8.5.5, @base-ui/react 1.10.0, motion 15.0.3, cmdk 1.1.1, vite-plugin-pwa 2.0.0 (supports Vite 8), Playwright 1.66, @axe-core/playwright 4.14.1, Tailwind 4.3. Pages marked *(snippet)* refused the fetcher |
| **Use** | Background for the phase agents. iOS web-app behaviour changes with every iOS release: re-check the WebKit bugs below and test on the owner's iPhone after every change to the manifest or meta tags |

## 1. The iPhone Home Screen app (iOS 27, standalone)

**Findings**
- **Home Screen behaviour.** Since iOS 26 every site added to the Home Screen opens as a web app, and the manifest is optional. SVG icons work only when declared in the manifest ([WebKit 26.0](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/), [firt.dev iOS PWA notes, Oct 2026](https://firt.dev/notes/pwa-ios/)). Safari 27.0 added nothing for web apps except Service Worker static routing ([WebKit 27.0](https://webkit.org/blog/18325/webkit-features-for-safari-27-0/)).
- **Status bar.** `apple-mobile-web-app-status-bar-style=black-translucent` "remains the only way to get a fullscreen app". The value is captured when the app is installed; without it `100vh`/`lvh` are wrong and the body scrolls ([bug 316008](https://bugs.webkit.org/show_bug.cgi?id=316008), open). **After changing any meta tag or the manifest, delete and re-add the Home Screen icon.**
- **Open iOS 27 bugs that hit this setup:**
  - iOS 27.2/27.2.1: a frosted system blur covers the top of Home Screen apps and reaches below the status bar ([bug 301994](https://bugs.webkit.org/show_bug.cgi?id=301994), reopened Aug 2026).
  - iOS 27.3: an iPhone 15 Pro Max in landscape lays out 59 pt short ([bug 336512](https://bugs.webkit.org/show_bug.cgi?id=336512)).
  - The manifest `orientation` member is not supported on iOS: the app can't be locked to portrait (firt).
- **theme-color.** In the browser, Safari 26 ignores it and tints its toolbars from the html/body background and from fixed elements near the edges ([Ben Frain](https://benfrain.com/ios26-safari-theme-color-tab-tinting-with-fixed-position-elements/)). In standalone mode `theme_color` has worked since iOS 15.
- **Splash screens.** `background_color` is not supported on iOS; `apple-touch-startup-image` (one image per device size) is still the only way. Dark-mode cold starts flash white ([bug 311569](https://bugs.webkit.org/show_bug.cgi?id=311569), open). A `color_scheme_dark` manifest member landed in WebKit in May 2026 ([bug 311727](https://bugs.webkit.org/show_bug.cgi?id=311727)); not verified as shipped.
- **CSS support:** `overscroll-behavior` Safari 16+ ([caniuse](https://caniuse.com/css-overscroll-behavior)); `svh`/`lvh`/`dvh` 15.4+ ([caniuse](https://caniuse.com/viewport-unit-variants)); scroll-driven animations 26+ ([caniuse](https://caniuse.com/mdn-css_properties_animation-timeline_scroll)); same-document View Transitions 18.0, view transition types 18.2 ([caniuse](https://caniuse.com/view-transitions), [types](https://caniuse.com/mdn-api_viewtransition_types)).
- **On-screen keyboard.** Safari has no `interactive-widget` ([caniuse](https://caniuse.com/mdn-html_elements_meta_name_viewport_interactive-widget)) and no VirtualKeyboard API. `visualViewport` works, but iOS 26 had a regression where `offsetTop` wasn't reset after the keyboard closed ([Apple forum](https://developer.apple.com/forums/thread/800125)).
- **Touch details:**
  - `:active` fires on iOS only if a `touchstart` listener exists, and can fire while scrolling ([bug 138816](https://bugs.webkit.org/show_bug.cgi?id=138816), [255277](https://bugs.webkit.org/show_bug.cgi?id=255277)).
  - Tapping the status bar scrolls only the document to the top, not inner `overflow` containers ([Ionic forum](https://forum.ionicframework.com/t/ios-tap-on-status-bar-doesnt-scroll-to-top/241105)).
  - Inputs with text under 16 px zoom the page on focus (long-standing; not re-tested on iOS 27).
- **Haptics.** No Vibration API. `<input type="checkbox" switch>` (Safari 17.4) gives a haptic when toggled (iOS 18+). The scripted `label.click()` trick (`ios-haptics`) worked on iOS 17.4–26.4 and **was blocked in 26.5** ([README](https://unpkg.com/ios-haptics@3.1.1/README.md)). On iOS 27 only a real tap on a real switch produces a haptic.
- **Push and badges.** Web Push since 16.4, Declarative Web Push (no service worker) since 18.4, the Badging API since 16.4; all Home Screen-only, and the badge appears only after notification permission is granted ([WebKit](https://webkit.org/blog/14112/badging-for-home-screen-web-apps/), [DWP](https://webkit.org/?p=16535)).

**Recommendation**
```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="apple-mobile-web-app-capable" content="yes"><!-- needed for splash images -->
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="theme-color" media="(prefers-color-scheme: light)" content="#f2f2f7">
<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#000">
```
- Let the **document** be the scroller, with a fixed header and tab bar: that keeps status-bar tap-to-top and the native bounce. Pad the header and tab bar with `env(safe-area-inset-top)` / `env(safe-area-inset-bottom)`; set the html background to the header colour; `overscroll-behavior: contain` on sheets and side panes only.
- Global touch styles: `-webkit-tap-highlight-color: transparent` plus one passive `touchstart` listener so `:active` works; `touch-action: manipulation` on controls; `user-select: none; -webkit-touch-callout: none` on chrome only (bars, buttons), so amounts and notes stay selectable; `font-size: max(16px, 1rem)` on inputs.
- Hide the tab bar and the add button while the keyboard is open (detect it from a `visualViewport` resize).
- **Page transitions:** React 19.3's stable `<ViewTransition>` around `<Outlet/>` ([React 19.3](https://react.dev/blog/2026/09/09/react-19-3)); React Router 8 deprecates its own `viewTransition` prop. React skips transitions on `popstate`, so the iOS edge-swipe back isn't animated twice ([RR8 doc](https://app.unpkg.com/react-router@8.5.5/files/docs/how-to/view-transitions.md)). For push/pop direction use `addTransitionType` with `:active-view-transition-type()`.
- Generate light and dark 1290 × 2796 splash images with `@vite-pwa/assets-generator` (`createAppleSplashScreens`).
- Haptics, push and badges: optional later work (push needs VAPID signing in the Worker; Phase 10c).

**Pitfalls**
- Keep tappable controls out of roughly the top 70 px (59 pt status bar plus the iOS 27.2 blur).
- Test on the device after every reinstall of the Home Screen icon.

## 2. Apple's design language: what to emulate

**Findings**
- **Tab bars** ([HIG, updated 2025–2026](https://developer.apple.com/design/human-interface-guidelines/tab-bars)): "Use a tab bar to support navigation, not to provide actions… If you need to provide controls that act on elements in the current view, use a toolbar instead." The bar floats on Liquid Glass; minimise-on-scroll is described only for bars with an accessory (Music's MiniPlayer); search can be its own tab at the trailing end; keep the bar visible and hide it only under modals; reserve badges for critical information; avoid overflow tabs.
- **iOS 27** ([MacStories](https://www.macstories.net/stories/ios-and-ipados-27-review/2/)): search moved back inside the tab bar; a Liquid Glass slider (More Clear / Default / More Tinted) was added, Default being more tinted and more legible than iOS 26.
- **Toolbars** ([HIG](https://developer.apple.com/design/human-interface-guidelines/toolbars)): one primary action, prominent style, on the trailing side; at most three groups; "Reduce the use of toolbar backgrounds and tinted controls." Large titles collapse to a standard title as the content scrolls.
- **Sheets** ([HIG](https://developer.apple.com/design/human-interface-guidelines/sheets)): medium (about half height) and large detents, a grabber, swipe to dismiss; with unsaved changes, confirm the dismiss with an action sheet; Cancel on the leading edge, Done on the trailing edge (updated March 2026); a full-screen modal for multistep flows.

**Recommendation**
- Phone tab bar as a translucent pill (about 80 % opaque, `backdrop-filter: blur(20px) saturate(180%)`).
- The add button **out of the tab bar**: a separate 56 px circle at the bottom trailing corner, echoing iOS 26's detached trailing circle. (The strictly-HIG alternative, a top-trailing toolbar button, is hard to reach on a 6.7-inch phone.)
- Large titles (34/41) that collapse with `animation-timeline: scroll()`.
- Add/Edit as a sheet with snap points; Month close as a full-screen flow.

**Pitfalls**
- Don't fake refraction: Safari ignores `backdrop-filter: url(#svg)`, and `-apple-visual-effect` is private ([analysis](https://dev.to/devyatov/liquid-glass-on-the-web-6-ways-to-build-it-with-css-and-svg-3m07)).
- Safari lacks `prefers-reduced-transparency` ([caniuse](https://caniuse.com/mdn-css_at-rules_media_prefers-reduced-transparency)): lean towards more opaque bars over charts.

## 3. How finance apps organise the phone and the desktop

**Findings**
- **YNAB** (Sept 2025 redesign, [help](https://support.ynab.com/en_us/spaces-in-the-mobile-app-S1iIZQoqgg)): tabs Home, Plan, Spending, Accounts, Reflect; an **Add Transaction button at the bottom of each main tab**, not in the tab bar; an approval alert at the top of Home. Web shortcuts: Shift+N add, A approve, Shift+L approve all, `?` help ([shortcuts](https://support.ynab.com/en_us/keyboard-shortcuts-Skw9Xp9A9)).
- **Copilot:** the dashboard is the home tab, with a "To Review" section and "Mark as reviewed"; tabs reorderable in Settings › Appearance ([help](https://help.copilot.money/en/articles/6045480-dashboard-tab-overview)). The web app (Dec 2025) is "optimized for desktop browsers", with arrow keys, X/R/C shortcuts and bulk review ([web](https://help.copilot.money/en/articles/11780342-copilot-money-for-web)). The Mac app: ⌘1–⌘8 for sections, ⌘F global search, ⌘, Settings, bulk edit ([Mac](https://help.copilot.money/en/articles/6778561-copilot-for-macos)).
- **Monarch:** five iPhone tabs by default, everything else in a sidebar, user-customisable ([Oct 2024](https://www.monarch.com/ipad-support-budget-enhancements-and-more)); review through a "needs review" dashboard card and Swipe-to-Review cards; on the web a ⌘K command bar with "G then T"-style go-to shortcuts *(snippet)*.
- Partly verified: Revolut 10 has five bottom tabs (including Invest, Crypto, Lifestyle); CRED puts scan-and-pay in its bottom bar ([AIM](https://analyticsindiamag.com/ai-news-updates/cred-gets-a-new-design-upgrade-with-charcoal)); Jupiter uses Home as a hub and a Money tab for spending insights. Not verifiable from primary sources: Cashew, Spendee, Wallet, INDmoney layouts.

**Patterns**
- No app studied puts "add" in its tab bar.
- Review queues appear as a Home card with a count, opening a filtered list; on the desktop review is keyboard-driven.
- Settings stay off the tab bar.
- The desktop gets a grouped sidebar, ⌘K, single-key shortcuts and multi-select.

**Recommendation**
- Keep the Inbox as a phone tab with a badge (SMS review is the daily loop) and add a "To review (n)" card on Home.
- Desktop sidebar groups: Daily (Home, Transactions, Inbox) · Money (Accounts, Net worth, Investments) · Planning (Budgets, Stats, Month close) · Setup (Categories, Settings, Backup, Status). A "New transaction" button in the sidebar, with `N` and ⌘K.

## 4. Adaptive layout techniques

**Findings**
- Android/Material width classes: compact < 600, medium 600–839, expanded 840–1199, large 1200–1599, extra-large ≥ 1600 dp ([Android](https://developer.android.com/develop/ui/compose/layouts/adaptive/use-window-size-classes)). List–detail shows both panes at expanded width ([canonical layouts](https://developer.android.com/develop/ui/compose/layouts/adaptive/canonical-layouts)).
- Tailwind 4 breakpoints: sm 40rem, md 48rem, lg 64rem, xl 80rem, 2xl 96rem (`@theme { --breakpoint-*: … }`). Container queries are built in (`@container`, `@md:`, `@max-md:`, named `@container/main` with `@lg/main:`; sizes @3xs 16rem to @7xl 80rem) ([docs](https://tailwindcss.com/docs/responsive-design)). Input variants `pointer-coarse`, `pointer-fine`, `any-pointer-*` are built in, and `hover:` compiles to `@media (hover: hover)` ([docs](https://tailwindcss.com/docs/hover-focus-and-other-states)).

**Recommendation**
- Breakpoints: phone below 40rem (tab bar); 40rem an icon rail; 64rem the sidebar plus list–detail; 90rem room for a third pane.
- One `useMediaQuery` hook (`matchMedia` with `useSyncExternalStore`) decides only the structural swaps: tab bar ↔ rail ↔ sidebar; bottom sheet ↔ dialog ↔ side panel (shadcn's "Responsive" Drawer/Dialog example); cards ↔ `<table>`. Everything else uses CSS and container queries.
- **Density follows the pointer, not the width:** `pointer-coarse:min-h-11` (44 px) vs `pointer-fine:h-8`.
- One route tree for both layouts: `/transactions/:id` is a pushed page (or sheet) on the phone and the right pane on a laptop; Add is a modal route; month, filters and selection live in search params.
- PWA-only chrome: `@custom-variant standalone (@media (display-mode: standalone));`.

**Pitfalls**
- Never branch on the user agent.
- Landscape phones have a compact height: no two-pane layouts there.

## 5. Libraries (keep the set small)

- **shadcn/ui:** Base UI is the default since July 2026; Radix "is not being deprecated"; React Aria is a third option ([changelog](https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default)). Migration can go one component at a time (`asChild` becomes `render`).
- **Vaul** is unmaintained ("This repo is unmaintained", [GitHub](https://github.com/emilkowalski/vaul)). shadcn's Drawer now uses the **Base UI Drawer** ([shadcn](https://ui.shadcn.com/docs/components/drawer)): `swipeDirection`, `snapPoints`, nested drawers, an indent effect, `Drawer.VirtualKeyboardProvider`, CSS variables (`--drawer-swipe-progress`, `--drawer-keyboard-inset`), and a note on covering the full viewport on iOS 26+ ([Base UI](https://base-ui.com/react/components/drawer)). Vaul's `repositionInputs` and `shouldScaleBackground` have no 1:1 equivalent. Alternatives: react-modal-sheet 5.7.1 (needs Motion), Silk (commercial licence).
- **Motion 15:** full `motion` ≈ 33 kB; `m` with `LazyMotion` ≈ 5 kB plus 24 kB (domAnimation), 38 kB (domMax) or ≈ 27 kB (domDrag) ([docs](https://motion.dev/docs/react-reduce-bundle-size)). **Skip it:** row swipe actions can use CSS scroll-snap swipe-to-reveal (`scroll-snap-type: x mandatory`, no JS), with visible buttons as the WCAG 2.5.1 alternative ([Chrome guide](https://developer.chrome.com/docs/modern-web-guidance/guides/ui-behaviors/swipe-to-reveal)).
- **TanStack Virtual 3.14:** May 2026 fixed iOS momentum scrolling on dynamic-height lists; ≈ 6 kB; `takeSnapshot()` for scroll restore ([blog](https://tanstack.com/blog/tanstack-virtual-perf-and-ios)). Only if lists get long enough to need it.
- **cmdk 1.1.1** was last published 14 March 2025 and depends on `@radix-ui/react-dialog`; shadcn's Command still uses it. A zero-dependency alternative: Base UI Autocomplete (groups, fuzzy filter) inside a Dialog (a suggestion, not a documented recipe).

**Minimal set:** add `@base-ui/react` (React is already 19.3); `@axe-core/playwright` and `@vite-pwa/assets-generator` as dev dependencies. No Vaul, no Motion.

## 6. A professional visual style for a finance app

- **Font:** `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif` (SF Pro on Apple devices). Amounts in `tabular-nums`. `ui-rounded` works **only in Safari** ([caniuse](https://caniuse.com/extended-system-fonts)): at most for the hero figure, with a fallback.
- **Type scale** ([HIG](https://developer.apple.com/design/human-interface-guidelines/typography)): iOS Large Title 34/41, Title 1 28/34, Title 2 22/28, Title 3 20/25, Headline 17 semibold, Body 17/22, Subhead 15/20, Footnote 13/18, Caption 12/16 and 11/13 (minimum 11). macOS Body 13/16, Large Title 26. So 17 px body text on the phone, 13–14 px on the desktop.
- **Colour tokens:** OKLCH in shadcn's background/foreground pairs, exposed with `@theme inline` ([theming](https://ui.shadcn.com/docs/theming)). Add `--income`, `--transfer` (muted), `--warning`, `--over-budget` (destructive).
- **Apple's colour guidance** ([HIG Color](https://developer.apple.com/design/human-interface-guidelines/color)): "Apply color sparingly… status indicators or primary actions"; don't rely on colour alone (show + and − too); supply increased-contrast variants.
- **Pitfall:** Apple's system green `rgb(52,199,89)` as text on white is ≈ 2.2:1 and fails AA. Use ≈ `rgb(0,137,50)` (≈ 4.5:1) for income text; keep the bright green for dots and bars.
- **Surfaces:** phone: grouped inset cards on a grey page (dark: black page, dark-grey cards), 16 px margins, an 8 pt rhythm, rows ≥ 44 px. Desktop: flat panes with 1 px separators, 32–36 px rows, shadows only on popovers.
- **Theme:** `color-scheme: light dark`, with `light-dark()` where useful.

## 7. Quality tooling

- **Accessibility checks:** `@axe-core/playwright` through a `makeAxeBuilder` fixture, `.withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa'])`, per route × {phone, desktop} × {light, dark}, attaching the JSON ([Playwright](https://playwright.dev/docs/accessibility-testing)).
- **Screenshots:** baselines are stored per browser and OS (e.g. `-chromium-darwin`), so generate them only on the Mac; `stylePath` hides changing data ([docs](https://playwright.dev/docs/test-snapshots)); WebP baselines since 1.64. `devices['iPhone 15 Pro Max']` is 430 × 739 at DPR 3 on WebKit per device-list references: override the viewport to 430 × 932 to match standalone mode. Safe-area insets are 0 in emulation: inject fake insets through a test stylesheet. No `display-mode` emulation found in Playwright's release notes. Playwright's WebKit requires macOS 15+ (macOS 27 support not verified). Emulated WebKit is not iOS Safari: keep an on-device checklist.
- **Code splitting (Vite 8):** Vite 8 (12 March 2026) builds with Rolldown; `build.rollupOptions` is renamed `build.rolldownOptions`; the object form of `manualChunks` is gone and the function form deprecated: use `output.codeSplitting: { groups: [{ name: 'charts', test: /node_modules[\\/](recharts|d3-)/, priority: 20 }] }` ([migration](https://vite.dev/guide/migration), [Rolldown](https://rolldown.rs/reference/OutputOptions.codeSplitting)). **The bigger win is route-level `lazy`** for Stats, Net worth, Investments, Month close, Backup and Settings, keeping Home, Transactions, Add and Inbox in the main bundle. Analyse with Vite DevTools' Rolldown treemap ([docs](https://devtools.vite.dev/rolldown/)).
- **Component gallery:** Ladle 5.1.1 pins Vite ^6 (a separate toolchain). Instead: `if (import.meta.env.DEV) routes.push({ path: '/dev/gallery', lazy: () => import('./dev/gallery') })`, with cases collected by `import.meta.glob('/src/components/**/*.gallery.tsx')`. Removed from production builds; a target for the screenshot and axe tests.

## Not verified
- Whether `color_scheme_dark` has shipped in Safari.
- Playwright WebKit on macOS 27.
- Monarch's ⌘K details (help pages refused the fetcher).
- Layouts of Cashew, Spendee, Wallet and INDmoney.
