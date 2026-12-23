import { lazy, Suspense, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ScrollRestoration,
  UNSAFE_LocationContext as LocationContext,
  useLocation,
  useOutlet,
  type Location,
} from 'react-router';
import { SessionExpiredBanner, SyncCenter, UpdateAvailableBanner } from '@/components/app-status';
import { KeysDialog } from '@/components/keys-dialog';
import { NavRail } from '@/components/nav-rail';
import { PageTransition } from '@/components/page-transition';
import { Sidebar } from '@/components/sidebar';
import { TabBar } from '@/components/tab-bar';
import { Toaster } from '@/components/ui/sonner';
import { useInboxCount } from '@/data';
import { FormOverPageContext } from '@/lib/form-background';
import { useLayout } from '@/lib/layout';
import { isFullScreen, isOverlay, overlayBackground, rememberPath, scrollKey } from '@/lib/nav';
import { useGlobalKeys } from '@/lib/use-global-keys';
import { cn } from '@/lib/utils';
import { HomePage } from '@/routes/home';

// Its own chunk, fetched the first time ⌘K or Search is used.
const CommandPalette = lazy(() => import('@/components/command-palette'));
// The Inbox under Paste opened directly; its own chunk, as its route (it loads @mm/parsers).
const InboxPage = lazy(() => import('@/routes/inbox').then((m) => ({ default: m.InboxPage })));

/** A month's page, `/months/YYYY-MM` (its review has two columns on the Mac). */
const MONTH_PAGE = /^\/months\/\d{4}-\d{2}$/;

/**
 * The app's frame (UX_PLAN U4, §5.1): one navigation per layout. Phones get the floating tab
 * bar and the add button, tablets an icon rail, the desktop the grouped sidebar; N, ⌘K and ?
 * work everywhere a keyboard does. The document is the scroller, so the status bar's tap-to-top
 * and the native bounce keep working on the iPhone.
 */
export function AppShell() {
  const location = useLocation();
  const { pathname, search } = location;
  const { layout } = useLayout();
  const { page, pageLocation, form, overPage } = useBackgroundPage();
  const pagePath = pageLocation.pathname;
  const fullScreen = isFullScreen(pagePath);
  const routerLocation = useContext(LocationContext);
  // The page under Add or Edit keeps reading its own location (its filters, its search), and the
  // navigation marks that page's section, not the form's URL.
  const pageContext = useMemo(
    () => ({ ...routerLocation, location: pageLocation }),
    [routerLocation, pageLocation],
  );
  const inboxCount = useInboxCount();
  const [palette, setPaletteState] = useState(false);
  const [paletteLoaded, setPaletteLoaded] = useState(false);
  const [keys, setKeys] = useState(false);
  const setPalette = (open: boolean) => {
    if (open) setPaletteLoaded(true);
    setPaletteState(open);
  };
  useGlobalKeys({ paletteOpen: palette, setPalette, openKeys: () => setKeys(true) });

  // Each tab reopens the page you were last on in it.
  useEffect(() => rememberPath(pathname, search), [pathname, search]);

  return (
    <div className={cn('min-h-dvh', layout !== 'phone' && 'flex')}>
      <LocationContext.Provider value={pageContext}>
        {layout === 'desktop' ? (
          <Sidebar inboxCount={inboxCount} onSearch={() => setPalette(true)} />
        ) : layout === 'tablet' ? (
          <NavRail inboxCount={inboxCount} onSearch={() => setPalette(true)} />
        ) : null}
      </LocationContext.Provider>

      <main
        className={cn(
          'mx-auto w-full min-w-0 px-4 pt-safe',
          // A full-screen task has no tab bar: its own bar holds the safe area (U14.5).
          layout === 'phone'
            ? fullScreen
              ? 'pb-0'
              : 'pb-[calc(env(safe-area-inset-bottom)+6rem)]'
            : 'px-8 pb-10',
          // The holdings table has the sheet's eleven columns; Home's two columns (U6) hold the
          // budget table and the chart; the Inbox's (U8.7) the list and the form; Transactions'
          // (U9.5) the table and its pane; Accounts' (U10.3) the list and the account; Net
          // worth's (U11) the figure beside the bridge; Stats' (U13) two columns of cards and the
          // selected month's pane; Month close's (U14) the sections and the live tally; Budgets'
          // table edits limits in place; a month's review (U14.3) puts its cards in two columns; System
          // status (U15) puts the jobs beside Capture and the recent runs.
          pagePath === '/investments' ||
            ((pagePath === '/' ||
              fullScreen ||
              pagePath === '/net-worth' ||
              pagePath === '/inbox' ||
              pagePath === '/transactions' ||
              pagePath === '/stats' ||
              pagePath === '/accounts' ||
              pagePath.startsWith('/accounts/')) &&
              layout === 'desktop')
            ? 'max-w-6xl'
            : pagePath === '/budgets' ||
                ((MONTH_PAGE.test(pagePath) || pagePath === '/more/system') && layout === 'desktop')
              ? 'max-w-5xl'
              : 'max-w-3xl',
        )}
      >
        <LocationContext.Provider value={pageContext}>{page}</LocationContext.Provider>
      </main>
      <FormOverPageContext.Provider value={overPage ? pagePath : null}>
        {form}
      </FormOverPageContext.Provider>

      {layout === 'phone' ? (
        <LocationContext.Provider value={pageContext}>
          <TabBar inboxCount={inboxCount} />
        </LocationContext.Provider>
      ) : null}
      {/* A tab or sidebar page comes back where you left it; other pages by history entry. */}
      <ScrollRestoration getKey={scrollKey} />
      <PageTransition />
      {paletteLoaded ? (
        <Suspense fallback={null}>
          <CommandPalette open={palette} onOpenChange={setPalette} />
        </Suspense>
      ) : null}
      <KeysDialog open={keys} onOpenChange={setKeys} />
      <SyncCenter />
      <SessionExpiredBanner />
      <UpdateAvailableBanner />
      <Toaster />
    </div>
  );
}

const DIRECT: Location = { pathname: '/', search: '', hash: '', state: null, key: 'default' };

/**
 * Add, Edit and Paste open as a sheet (a side panel or dialog on the desktop) over the page you
 * were on (UX_PLAN U7.4, U8.8). On their routes the shell keeps showing that page: the element
 * and location it last rendered, so the page stays mounted, keeps its scroll, filters and
 * state, and updates when the form saves. The overlay's own route renders beside it, in its
 * panel. Opened directly (a reload, a link from outside), the page underneath is Home, or the
 * Inbox under Paste.
 */
function useBackgroundPage(): {
  page: ReactNode;
  pageLocation: Location;
  form: ReactNode;
  overPage: boolean;
} {
  const outlet = useOutlet();
  const location = useLocation();
  const formOpen = isOverlay(location.pathname);
  const [kept, setKept] = useState<{ page: ReactNode; location: Location } | null>(null);
  // Kept during render, not in an effect, so the form's first render already has it.
  if (!formOpen && (kept?.location !== location || kept.page !== outlet)) {
    setKept({ page: outlet, location });
  }
  if (!formOpen) return { page: outlet, pageLocation: location, form: null, overPage: false };
  const under = overlayBackground(location.pathname);
  return {
    page:
      kept?.page ??
      (under === '/inbox' ? (
        <Suspense fallback={null}>
          <InboxPage />
        </Suspense>
      ) : (
        <HomePage />
      )),
    pageLocation: kept?.location ?? { ...DIRECT, pathname: under },
    form: outlet,
    overPage: kept !== null,
  };
}
