import { useContext, useEffect, useRef, useState, type RefObject } from 'react';
import {
  UNSAFE_DataRouterStateContext as DataRouterStateContext,
  NavigationType,
  useBlocker,
  useNavigate,
  type BlockerFunction,
  type Location,
} from 'react-router';
import { Confirm } from '@/components/ui/confirm';
import { leavesPage } from '@/lib/nav';

interface GuardProps {
  /** Set while the form closes on purpose (saved, deleted, discarded): leaving doesn't ask then. */
  leavingRef?: RefObject<boolean>;
  /** What would be lost, e.g. "What you've changed in this transaction will be lost." */
  description: string;
}

/**
 * Unsaved changes in the form beside a list (the Transactions and Inbox panes on the Mac,
 * UX_PLAN U8.7, U9.5) ask "Discard changes?" before Back, the sidebar, a tab or ⌘K leaves the
 * page, as the Edit panel does (U7). Render it only while the form has changes.
 *
 * Mounted only while `path` is the router's current route: React Router keeps one blocker at a
 * time, and Add or Edit opened over the page (N, Record refund) has its own. The page itself
 * reads its kept location (overlays leave it mounted), hence the router's own state here.
 */
export function PaneLeaveGuard({ path, ...props }: GuardProps & { path: string }) {
  const routerState = useContext(DataRouterStateContext);
  return routerState?.location.pathname === path ? <PaneBlocker {...props} /> : null;
}

function PaneBlocker({ leavingRef, description }: GuardProps) {
  const navigate = useNavigate();
  const leaving = useRef(false);
  // A link or ⌘K to another page, held here rather than by the blocker: ⌘K closes its dialog
  // once the navigation returns, and that dialog popping its own history entry completes a
  // navigation, which resets every blocker (the question would vanish).
  const [pendingTo, setPendingTo] = useState<Location | null>(null);
  const shouldBlock: BlockerFunction = ({ currentLocation, nextLocation, historyAction }) => {
    if (leaving.current || leavingRef?.current) return false;
    if (!leavesPage(currentLocation, nextLocation, historyAction)) return false;
    if (historyAction !== NavigationType.Pop) setPendingTo(nextLocation);
    return true;
  };
  const blocker = useBlocker(shouldBlock);
  // A held link: the blocker itself isn't needed any more.
  const { state: blockerState, reset } = blocker;
  useEffect(() => {
    if (pendingTo && blockerState === 'blocked') reset?.();
  }, [pendingTo, blockerState, reset]);
  const asking = pendingTo !== null || blocker.state === 'blocked';

  function discard() {
    leaving.current = true;
    if (leavingRef) leavingRef.current = true;
    if (pendingTo) {
      const { pathname, search, hash, state } = pendingTo;
      setPendingTo(null);
      void navigate({ pathname, search, hash }, { state: state as unknown });
    } else blocker.proceed?.();
  }

  return (
    <Confirm
      open={asking}
      onOpenChange={(o) => {
        if (o) return;
        setPendingTo(null);
        if (blocker.state === 'blocked') blocker.reset?.();
      }}
      title="Discard changes?"
      description={description}
      confirmLabel="Discard"
      cancelLabel="Keep editing"
      destructive
      onConfirm={discard}
    />
  );
}
