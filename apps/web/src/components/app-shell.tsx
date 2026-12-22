import { lazy, Suspense, useEffect, useState } from 'react';
import { Outlet, ScrollRestoration, useLocation } from 'react-router';
import { SessionExpiredBanner, UpdateAvailableBanner } from '@/components/app-status';
import { KeysDialog } from '@/components/keys-dialog';
import { NavRail } from '@/components/nav-rail';
import { PageTransition } from '@/components/page-transition';
import { Sidebar } from '@/components/sidebar';
import { TabBar } from '@/components/tab-bar';
import { Toaster } from '@/components/ui/sonner';
import { useInboxCount } from '@/data';
import { useLayout } from '@/lib/layout';
import { rememberPath, scrollKey } from '@/lib/nav';
import { useGlobalKeys } from '@/lib/use-global-keys';
import { cn } from '@/lib/utils';

// Its own chunk, fetched the first time ⌘K or Search is used.
const CommandPalette = lazy(() => import('@/components/command-palette'));

/**
 * The app's frame (UX_PLAN U4, §5.1): one navigation per layout. Phones get the floating tab
 * bar and the add button, tablets an icon rail, the desktop the grouped sidebar; N, ⌘K and ?
 * work everywhere a keyboard does. The document is the scroller, so the status bar's tap-to-top
 * and the native bounce keep working on the iPhone.
 */
export function AppShell() {
  const { pathname, search } = useLocation();
  const { layout } = useLayout();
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
      {layout === 'desktop' ? (
        <Sidebar inboxCount={inboxCount} onSearch={() => setPalette(true)} />
      ) : layout === 'tablet' ? (
        <NavRail inboxCount={inboxCount} onSearch={() => setPalette(true)} />
      ) : null}

      <main
        className={cn(
          'mx-auto w-full min-w-0 px-4 pt-safe',
          layout === 'phone' ? 'pb-[calc(env(safe-area-inset-bottom)+6rem)]' : 'px-8 pb-10',
          // The holdings table has the sheet's eleven columns; Home's two columns (U6) hold the
          // budget table and the chart; Budgets' table edits limits in place.
          pathname === '/investments' || (pathname === '/' && layout === 'desktop')
            ? 'max-w-6xl'
            : pathname === '/budgets'
              ? 'max-w-5xl'
              : 'max-w-3xl',
        )}
      >
        <Outlet />
      </main>

      {layout === 'phone' ? <TabBar inboxCount={inboxCount} /> : null}
      {/* A tab or sidebar page comes back where you left it; other pages by history entry. */}
      <ScrollRestoration getKey={scrollKey} />
      <PageTransition />
      {paletteLoaded ? (
        <Suspense fallback={null}>
          <CommandPalette open={palette} onOpenChange={setPalette} />
        </Suspense>
      ) : null}
      <KeysDialog open={keys} onOpenChange={setKeys} />
      <SessionExpiredBanner />
      <UpdateAvailableBanner />
      <Toaster />
    </div>
  );
}
