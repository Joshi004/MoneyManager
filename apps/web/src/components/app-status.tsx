/**
 * App-level status (PLAN 2.10–2.13): data freshness with a refresh button, "session expired",
 * and "new version available".
 */
import { RefreshCwIcon } from 'lucide-react';
import { type ReactNode, useEffect } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { Button } from '@/components/ui/button';
import { formatUpdatedAgo, logInAgain, useSessionExpired, useSyncStatus } from '@/data';
import { cn } from '@/lib/utils';

/** "Updated 5 min ago" plus a refresh button, for page headers. */
export function SyncIndicator() {
  const { updatedAt, now, fetching, online, refresh } = useSyncStatus();
  const ago = updatedAt === null ? null : formatUpdatedAgo(updatedAt, now);
  const label = !online
    ? ago
      ? `Offline · updated ${ago}`
      : 'Offline'
    : fetching
      ? 'Updating…'
      : ago
        ? `Updated ${ago}`
        : null;

  return (
    <div className="flex items-center gap-1">
      {label ? (
        <span className="text-xs text-muted-foreground" data-testid="sync-status" role="status">
          {label}
        </span>
      ) : null}
      <Button
        variant="ghost"
        size="icon"
        aria-label="Refresh"
        disabled={!online || fetching}
        onClick={() => void refresh()}
      >
        <RefreshCwIcon className={cn('size-5', fetching && 'animate-spin')} />
      </Button>
    </div>
  );
}

function TopBanner({ children, testId }: { children: ReactNode; testId: string }) {
  return (
    <div
      role="alert"
      data-testid={testId}
      className="fixed inset-x-0 top-0 z-50 border-b bg-card/95 pt-safe shadow-sm backdrop-blur"
    >
      <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-2 text-sm">{children}</div>
    </div>
  );
}

/** Shown when the Cloudflare Access login has expired; reloading leads to the Google login. */
export function SessionExpiredBanner() {
  const expired = useSessionExpired();
  if (!expired) return null;
  return (
    <TopBanner testId="session-expired">
      <span className="flex-1">Session expired — log in again to keep using the app.</span>
      <Button size="sm" onClick={logInAgain}>
        Log in again
      </Button>
    </TopBanner>
  );
}

const UPDATE_CHECK_MS = 60 * 60 * 1000;

/** Registers the service worker and offers new versions: "New version available — Reload". */
export function UpdateAvailableBanner() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      // Installed apps can stay open for days: check for a new version hourly.
      if (registration) window.setInterval(() => void registration.update(), UPDATE_CHECK_MS);
    },
  });

  // Also check whenever the app comes back to the foreground.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      void navigator.serviceWorker?.getRegistration().then((r) => r?.update());
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  if (!needRefresh) return null;
  return (
    <TopBanner testId="update-available">
      <span className="flex-1">New version available.</span>
      <Button size="sm" onClick={() => void updateServiceWorker(true)}>
        Reload
      </Button>
    </TopBanner>
  );
}
