/**
 * App-level status (PLAN 2.10–2.13): offline or a failed refresh, "session expired", and
 * "new version available".
 */
import { CloudOffIcon, RefreshCwIcon } from 'lucide-react';
import { type ReactNode, useEffect } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { Button } from '@/components/ui/button';
import { formatUpdatedAgo, logInAgain, useSessionExpired, useSyncStatus } from '@/data';
import { cn } from '@/lib/utils';

/**
 * A quiet line shown only when something is wrong with the data on screen (UX_PLAN U4.8):
 * offline ("Offline · updated 5 min ago"), or a refresh that failed (with Retry). Otherwise
 * nothing: Refresh and "Updated …" sit in More and ⌘K.
 */
export function SyncBanner() {
  const { updatedAt, now, fetching, online, failed, waiting, refresh } = useSyncStatus();
  const expired = useSessionExpired();
  // An expired login has its own banner ("Log in again").
  if (expired || (online && !failed)) return null;
  const ago = updatedAt === null ? null : formatUpdatedAgo(updatedAt, now);
  // A page never loaded on this device keeps its skeleton offline: say why (U16).
  const label = !online
    ? waiting
      ? 'Offline · this page loads when you’re back online'
      : ago
        ? `Offline · updated ${ago}`
        : 'Offline'
    : "Couldn't refresh";
  return (
    <div
      role="status"
      data-testid="sync-status"
      className="mt-3 flex min-h-11 items-center gap-2 rounded-xl bg-secondary px-3 text-sm text-muted-foreground"
    >
      {online ? null : <CloudOffIcon className="size-4 shrink-0" aria-hidden />}
      <span className="flex-1">{label}</span>
      {online ? (
        <Button
          variant="ghost"
          size="sm"
          disabled={fetching}
          onClick={() => void refresh()}
          className="-mr-2"
        >
          <RefreshCwIcon className={cn(fetching && 'animate-spin')} /> Retry
        </Button>
      ) : null}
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

/** Registers the service worker and offers new versions: "New version available — Update". */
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
        Update
      </Button>
    </TopBanner>
  );
}
