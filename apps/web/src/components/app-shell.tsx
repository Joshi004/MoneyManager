import { useEffect } from 'react';
import { Outlet, ScrollRestoration, useLocation } from 'react-router';
import { SessionExpiredBanner, SyncBanner, UpdateAvailableBanner } from '@/components/app-status';
import { Sidebar } from '@/components/sidebar';
import { TabBar } from '@/components/tab-bar';
import { Toaster } from '@/components/ui/sonner';
import { useInboxCount } from '@/data';
import { useLayout } from '@/lib/layout';
import { rememberPath, scrollKey } from '@/lib/nav';
import { cn } from '@/lib/utils';

/**
 * The app's frame (UX_PLAN U4, §5.1): one navigation per layout. Phones get the floating tab
 * bar and the add button; tablets and the desktop the grouped sidebar. The document is the
 * scroller, so the status bar's tap-to-top and the native bounce keep working on the iPhone.
 */
export function AppShell() {
  const { pathname, search } = useLocation();
  const { layout } = useLayout();
  const inboxCount = useInboxCount();

  // Each tab reopens the page you were last on in it.
  useEffect(() => rememberPath(pathname, search), [pathname, search]);

  return (
    <div className={cn('min-h-dvh', layout !== 'phone' && 'flex')}>
      {layout === 'phone' ? null : <Sidebar inboxCount={inboxCount} />}

      <main
        className={cn(
          'mx-auto w-full px-4 pt-safe',
          layout === 'phone' ? 'pb-[calc(env(safe-area-inset-bottom)+6rem)]' : 'px-8 pb-10',
          // The holdings table has the sheet's eleven columns.
          pathname === '/investments' ? 'max-w-6xl' : 'max-w-3xl',
        )}
      >
        <SyncBanner />
        <Outlet />
      </main>

      {layout === 'phone' ? <TabBar inboxCount={inboxCount} /> : null}
      {/* A tab or sidebar page comes back where you left it; other pages by history entry. */}
      <ScrollRestoration getKey={scrollKey} />
      <SessionExpiredBanner />
      <UpdateAvailableBanner />
      <Toaster />
    </div>
  );
}
