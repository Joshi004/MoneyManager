/**
 * App-level status (PLAN 2.10–2.13, Phase 13d): the sync banner (offline, waiting or refused
 * entries, a failed refresh), the sync sheet and the "Synced" toast, "session expired", and "new
 * version available".
 */
import { CircleAlertIcon, ClockIcon, CloudOffIcon, RefreshCwIcon } from 'lucide-react';
import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useLocation, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { Button } from '@/components/ui/button';
import {
  formatUpdatedAgo,
  logInAgain,
  onOutboxSynced,
  useOutboxStatus,
  useSessionExpired,
  useSyncStatus,
} from '@/data';
import { isAnyPanelOpen } from '@/lib/overlay-open';
import {
  countOf,
  entryCount,
  setSyncSheet,
  syncLine,
  useSyncSheetOpen,
  useWaitsLong,
} from '@/lib/sync';
import { cn } from '@/lib/utils';

/**
 * One quiet line under the page title, only when there is something to know (UX_PLAN U4.8; Phase
 * 13d): offline, entries waiting on this device, one the server refused (first, in the warning
 * colour), or a refresh that failed. Tapping it opens the sync sheet when entries wait.
 */
export function SyncBanner() {
  const { updatedAt, now, fetching, online, failed, waiting: unloaded, refresh } = useSyncStatus();
  const { count, attention, sending } = useOutboxStatus();
  const { pathname } = useLocation();
  const expired = useSessionExpired();
  const late = useWaitsLong(count > 0);
  // An expired login has its own banner ("Log in again").
  const line = expired
    ? null
    : syncLine({
        online,
        failed,
        unloaded,
        ago: updatedAt === null ? null : formatUpdatedAgo(updatedAt, now),
        count,
        attention: countOf(attention),
        sending,
        late,
        pathname,
      });
  const ref = useKeepPlace(line?.text);
  if (!line) return null;

  const { text, action } = line;
  const review = action === 'review';
  const Icon = review ? CircleAlertIcon : online ? ClockIcon : CloudOffIcon;
  return (
    <div
      ref={ref}
      role="status"
      data-testid="sync-status"
      className={cn(
        'relative mt-1 mb-3 flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm',
        review ? 'bg-warning-fill/15 text-warning' : 'bg-secondary text-muted-foreground',
      )}
    >
      {action === 'retry' ? null : <Icon className="size-4 shrink-0" aria-hidden />}
      {count > 0 && action !== 'retry' ? (
        // The whole line opens the sheet; Sync now lies above it.
        <button
          type="button"
          onClick={() => setSyncSheet(true)}
          className="flex min-h-11 flex-1 cursor-pointer items-center gap-2 text-left outline-none after:absolute after:inset-0 after:rounded-xl hover:after:bg-foreground/5 focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50"
        >
          <span className={cn('flex-1', review && 'font-medium')}>{text}</span>
          {review ? <span className="font-semibold">Review</span> : null}
        </button>
      ) : (
        <span className="flex-1">{text}</span>
      )}
      {action === 'sync' || action === 'retry' ? (
        <Button
          variant="ghost"
          size="sm"
          disabled={fetching}
          onClick={() => void refresh()}
          className="-mr-2 z-10"
        >
          <RefreshCwIcon className={cn(fetching && 'animate-spin')} />{' '}
          {action === 'sync' ? 'Sync now' : 'Retry'}
        </Button>
      ) : null}
    </div>
  );
}

/**
 * While the page is scrolled past the banner, its coming and going must not move what is being
 * read. Browsers with scroll anchoring do this themselves; Safari doesn't.
 */
function useKeepPlace(text: string | undefined) {
  const ref = useRef<HTMLDivElement>(null);
  const height = useRef<number | null>(null);
  useLayoutEffect(() => {
    const before = height.current;
    const el = ref.current;
    const style = el && getComputedStyle(el);
    height.current = style
      ? el.offsetHeight + parseFloat(style.marginTop) + parseFloat(style.marginBottom)
      : 0;
    if (before === null || window.scrollY < 160 || CSS.supports('overflow-anchor', 'auto')) return;
    window.scrollBy(0, height.current - before);
  }, [text]);
  return ref;
}

const loadSyncSheet = () => import('@/components/sync-sheet');
const SyncSheet = lazy(loadSyncSheet);

/** Always mounted: the sync sheet, loaded when it first opens, and the toast after a sync. */
export function SyncCenter() {
  const open = useSyncSheetOpen();
  const [opened, setOpened] = useState(false);
  if (open && !opened) setOpened(true);
  const navigate = useNavigate();

  // It is needed offline: fetched soon after the start, also before the service worker is there.
  useEffect(() => {
    const id = setTimeout(() => void loadSyncSheet().catch(() => {}), 1_000);
    return () => clearTimeout(id);
  }, []);

  useEffect(
    () =>
      onOutboxSynced(({ count, duplicates }) => {
        const text = `Synced · ${entryCount(count)}`;
        const [first] = duplicates;
        if (!first) {
          toast.success(text);
          return;
        }
        toast.success(text, {
          description: `${duplicates.length} may already be recorded`,
          // It stays until it is dealt with: nothing else points to the pair.
          duration: Infinity,
          action: {
            label: 'View',
            onClick: (e) => {
              if (isAnyPanelOpen()) {
                // A form may hold something typed.
                e.preventDefault();
                toast('Finish or close what is open first');
              } else void navigate(`/transactions/${first}`);
            },
          },
        });
      }),
    [navigate],
  );

  return opened ? (
    <Suspense fallback={null}>
      <SyncSheet open={open} onOpenChange={setSyncSheet} />
    </Suspense>
  ) : null;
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
  const { count } = useOutboxStatus();
  if (!expired) return null;
  return (
    <TopBanner testId="session-expired">
      <span className="flex-1">
        Session expired — log in again to keep using the app.
        {count > 0
          ? ` ${entryCount(count)} saved on this device ${count === 1 ? 'is' : 'are'} sent after that.`
          : null}
      </span>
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
