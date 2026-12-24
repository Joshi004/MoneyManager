/**
 * Where everything sits (UX_PLAN §5, D1): the phone's five tabs, the desktop sidebar's groups
 * and the pages ⌘K can open, from one list, so the tab bar, the rail, the sidebar and the
 * palette never disagree. Pure, apart from the small "last page per tab" memory at the end.
 */
import {
  ActivityIcon,
  ArchiveIcon,
  BriefcaseIcon,
  CalendarCheckIcon,
  ChartPieIcon,
  FileSpreadsheetIcon,
  HomeIcon,
  InboxIcon,
  LandmarkIcon,
  LineChartIcon,
  ListIcon,
  MoreHorizontalIcon,
  PiggyBankIcon,
  SettingsIcon,
  TagsIcon,
  WalletIcon,
  type LucideIcon,
} from 'lucide-react';

export type TabId = 'home' | 'transactions' | 'inbox' | 'wealth' | 'more';

export interface Tab {
  id: TabId;
  label: string;
  icon: LucideIcon;
  /**
   * The tab's root pages: the first is where the tab opens; tapping the current tab on one of
   * them scrolls it to the top. Wealth has three, one per segment (Net worth · Accounts ·
   * Investments).
   */
  roots: readonly string[];
  /** Path prefixes that belong to the tab (a page and everything under it). */
  owns: readonly string[];
}

export const TABS: readonly Tab[] = [
  { id: 'home', label: 'Home', icon: HomeIcon, roots: ['/'], owns: [] },
  {
    id: 'transactions',
    label: 'Transactions',
    icon: ListIcon,
    roots: ['/transactions'],
    // Add and Edit open from Transactions (and the add button); the tab stays highlighted.
    owns: ['/transactions', '/add'],
  },
  { id: 'inbox', label: 'Inbox', icon: InboxIcon, roots: ['/inbox'], owns: ['/inbox'] },
  {
    id: 'wealth',
    label: 'Wealth',
    icon: LandmarkIcon,
    roots: ['/net-worth', '/accounts', '/investments'],
    owns: ['/net-worth', '/accounts', '/investments'],
  },
  {
    id: 'more',
    label: 'More',
    icon: MoreHorizontalIcon,
    roots: ['/more'],
    owns: ['/more', '/stats', '/months', '/budgets', '/statements'],
  },
];

/** Whether `pathname` is `prefix` or a page under it. */
function under(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** The tab a page belongs to, or null (a page that doesn't exist). */
export function tabFor(pathname: string): TabId | null {
  if (pathname === '/') return 'home';
  return TABS.find((t) => t.owns.some((p) => under(pathname, p)))?.id ?? null;
}

export function tabById(id: TabId): Tab {
  return TABS.find((t) => t.id === id)!;
}

/**
 * Where tapping the current tab goes: null when the page is one of the tab's roots (it scrolls
 * to the top instead), else the root the page sits under (an instrument → Investments),
 * else the tab's first root.
 */
export function retapTarget(tab: Tab, pathname: string): string | null {
  if (tab.roots.includes(pathname)) return null;
  return tab.roots.find((r) => r !== '/' && under(pathname, r)) ?? tab.roots[0]!;
}

export interface NavPage {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Extra words ⌘K matches ("reports" finds Stats). */
  keywords?: string;
}

export interface NavGroup {
  /** Shown above the group in the sidebar; the first group has none. */
  label: string | null;
  pages: readonly NavPage[];
}

/** The desktop sidebar (UX_PLAN §5.3); Budgets leads Planning (U5). */
export const SIDEBAR_GROUPS: readonly NavGroup[] = [
  {
    label: null,
    pages: [
      { to: '/', label: 'Home', icon: HomeIcon },
      { to: '/transactions', label: 'Transactions', icon: ListIcon },
      { to: '/inbox', label: 'Inbox', icon: InboxIcon, keywords: 'sms messages' },
    ],
  },
  {
    label: 'Wealth',
    pages: [
      { to: '/net-worth', label: 'Net worth', icon: ChartPieIcon, keywords: 'balances assets' },
      { to: '/accounts', label: 'Accounts', icon: WalletIcon, keywords: 'banks cards owed lent' },
      {
        to: '/investments',
        label: 'Investments',
        icon: BriefcaseIcon,
        keywords: 'portfolio stocks mutual funds holdings',
      },
    ],
  },
  {
    label: 'Planning',
    pages: [
      {
        to: '/budgets',
        label: 'Budgets',
        icon: PiggyBankIcon,
        keywords: 'limits budget spending plan',
      },
      { to: '/stats', label: 'Stats', icon: LineChartIcon, keywords: 'reports trends charts' },
      { to: '/months', label: 'Month close', icon: CalendarCheckIcon, keywords: 'tally lock' },
    ],
  },
  {
    label: 'Setup',
    pages: [
      { to: '/more/categories', label: 'Categories', icon: TagsIcon },
      {
        to: '/more/settings',
        label: 'Settings',
        icon: SettingsIcon,
        keywords: 'theme preferences',
      },
      { to: '/more/backup', label: 'Backup & export', icon: ArchiveIcon, keywords: 'csv download' },
      {
        to: '/statements',
        label: 'Import statement',
        icon: FileSpreadsheetIcon,
        keywords: 'bank card excel xls',
      },
      { to: '/more/system', label: 'System status', icon: ActivityIcon, keywords: 'jobs rates' },
    ],
  },
];

const NAV_PATHS = new Set([
  ...TABS.flatMap((t) => t.roots),
  ...SIDEBAR_GROUPS.flatMap((g) => g.pages.map((p) => p.to)),
]);

// The key of the last page that wasn't an overlay (Add, Edit, Paste): the page it opens over.
let backgroundKey: string | null = null;

/**
 * The key `<ScrollRestoration>` stores a scroll position under: a navigation destination (a
 * tab's root or a sidebar page) by its path, so coming back to it from another tab lands where
 * you left it; any other page by its history entry, as the router does by default.
 *
 * Add and Edit open over the page you were on (UX_PLAN U7.4), so they share that page's key:
 * the router saves the page's position as the form opens and puts it back, instead of
 * scrolling the page underneath to the top. The router asks for the old location's key before
 * the new one's, so the page's key is known by the time the form's is asked for.
 */
export function scrollKey(location: { pathname: string; search: string; key: string }): string {
  if (isOverlay(location.pathname)) return backgroundKey ?? location.key;
  const key = NAV_PATHS.has(location.pathname)
    ? location.pathname + withoutSelection(location.pathname, location.search)
    : location.key;
  backgroundKey = key;
  return key;
}

/**
 * The search without `txn`, the transaction open in the Transactions list's pane (UX_PLAN U9.5):
 * opening, switching or closing the pane keeps the list's scroll key, so the list doesn't move,
 * and a tab never reopens on the pane.
 */
export function withoutPane(search: string): string {
  if (!search.includes('txn=')) return search;
  const params = new URLSearchParams(search);
  params.delete('txn');
  const rest = params.toString();
  return rest ? `?${rest}` : '';
}

/**
 * Stats' selection (UX_PLAN U13, `STATS_SELECTION_PARAMS` in `lib/stats-url.ts`, copied here so
 * the main chunk doesn't import the Stats lib): a month, category or merchant open in its sheet
 * or pane.
 */
const STATS_SELECTION = ['month', 'cat', 'merchant', 'explain', 'part'] as const;

/**
 * A page's search without what is only open over it: the Transactions list's pane (`txn`) and
 * Stats' selection. Selecting, switching or closing keeps the page's scroll key, so the page
 * doesn't move, and a tab never reopens on a sheet. (`month` is the Transactions list's own
 * filter, so the Stats parameters are dropped on `/stats` only.)
 */
export function withoutSelection(pathname: string, search: string): string {
  if (pathname !== '/stats') return withoutPane(search);
  const params = new URLSearchParams(search);
  params.delete('txn');
  for (const key of STATS_SELECTION) params.delete(key);
  const rest = params.toString();
  return rest ? `?${rest}` : '';
}

/**
 * The renamed pages (`/reports` → `/stats`, `/portfolio…` → `/investments…`): the new path
 * with the rest of the old one, its query and its hash (the Kite check returns with `#k=`).
 */
export function redirectTarget(
  location: { pathname: string; search: string; hash: string },
  from: string,
  to: string,
): string {
  const rest = location.pathname.startsWith(from) ? location.pathname.slice(from.length) : '';
  return `${to}${rest}${location.search}${location.hash}`;
}

// The last page seen in each tab, so a tab reopens where you left it (UX_PLAN §5.2).
// In memory only: a reload starts each tab at its root.
const lastPath = new Map<TabId, string>();

/**
 * A page that opens as a sheet over the page you were on (UX_PLAN U7.4, U8.8): Add (`/add`),
 * Edit (`/transactions/:id`) and Paste (`/inbox/paste`).
 */
export function isOverlay(pathname: string): boolean {
  return (
    pathname === '/add' ||
    pathname === '/inbox/paste' ||
    (under(pathname, '/transactions') && pathname !== '/transactions')
  );
}

/**
 * A page shown full screen on phones, without the tab bar or the add button (UX_PLAN U14.5):
 * closing a month (`/months/YYYY-MM/close`), and importing a statement (`/statements`).
 */
export function isFullScreen(pathname: string): boolean {
  return under(pathname, '/statements') || /^\/months\/\d{4}-\d{2}\/close\/?$/.test(pathname);
}

/**
 * Whether a navigation leaves the page with a form beside its list (the Transactions and Inbox
 * panes, UX_PLAN U8.7, U9.5), so unsaved changes there must be confirmed first: Back or Forward
 * to another history entry, or a link, the sidebar or ⌘K to another page. Add, Edit and Paste
 * open over the page and keep it (and the form) mounted, and a filter or the selection only
 * replaces the same page's URL. A sheet's own history entry shares the page's key, so closing
 * it isn't leaving either.
 */
export function leavesPage(
  current: { pathname: string; key: string },
  next: { pathname: string; key: string },
  /** React Router's history action: `POP`, `PUSH` or `REPLACE`. */
  action: string,
): boolean {
  if (action === 'POP') return next.key !== current.key;
  return next.pathname !== current.pathname && !isOverlay(next.pathname);
}

/**
 * Whether a navigation stays within one master-detail page: the Accounts list and an account's
 * page (`/accounts`, `/accounts/:id`), which the Mac shows side by side (UX_PLAN U10.3). There the
 * list stays and only the right pane changes, so the router skips the whole-screen view
 * transition (a fade on every selection would flicker). Phones and tablets push the page as
 * usual; the caller checks the layout.
 */
export function isSameMasterDetail(from: string, to: string): boolean {
  const accounts = (p: string) => p === '/accounts' || /^\/accounts\/[^/]+$/.test(p);
  return accounts(from) && accounts(to);
}

/**
 * The page shown under an overlay opened directly (a reload, a link from outside): the Inbox
 * under Paste, Home under Add and Edit.
 */
export function overlayBackground(pathname: string): '/' | '/inbox' {
  return pathname === '/inbox/paste' ? '/inbox' : '/';
}

/**
 * Overlays aren't remembered: a tab never reopens on a half-filled Add, Edit or Paste. Nor are
 * the two tasks shown full screen.
 */
export function rememberPath(pathname: string, search: string): void {
  const tab = tabFor(pathname);
  if (!tab || isOverlay(pathname) || isFullScreen(pathname) || pathname.endsWith('/close')) return;
  lastPath.set(tab, pathname + withoutSelection(pathname, search));
}

/** Where a tab's link points: the last page seen in it, else its first root. */
export function tabHref(tab: Tab): string {
  return lastPath.get(tab.id) ?? tab.roots[0]!;
}

/** For tests. */
export function forgetPaths(): void {
  lastPath.clear();
  backgroundKey = null;
}

/** How a navigation animates (UX_PLAN U4.5); `<html data-nav>`, read by index.css. */
export type NavDirection = 'push' | 'pop' | 'tab' | 'none';

export interface NavPoint {
  pathname: string;
  /** React Router's history index (`history.state.idx`). */
  idx: number;
}

/**
 * Deeper into history slides in, back slides out (phones; a fade elsewhere); a change of tab is
 * instant, as are a new query on the same page, a replace (Wealth's segments) and a back swipe
 * that the browser has already animated (`hasUAVisualTransition`, iOS).
 */
export function navDirection(
  prev: NavPoint | null,
  next: NavPoint,
  browserAnimated = false,
): NavDirection {
  if (!prev || browserAnimated || prev.pathname === next.pathname) return 'none';
  if (tabFor(prev.pathname) !== tabFor(next.pathname)) return 'tab';
  if (next.idx > prev.idx) return 'push';
  if (next.idx < prev.idx) return 'pop';
  return 'none';
}
