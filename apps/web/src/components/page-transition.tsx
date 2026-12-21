import { useLayoutEffect, useRef } from 'react';
import { useLocation } from 'react-router';
import { navDirection, type NavPoint } from '@/lib/nav';

/** Set by a back swipe the browser has already animated (iOS); read by the next navigation. */
let browserAnimated = false;
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', (e) => {
    browserAnimated = Boolean(
      (e as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition,
    );
  });
}

/**
 * Picks how the page transition animates (UX_PLAN U4.5). The router runs each navigation in a
 * view transition of the whole screen (router.tsx), a picture of the viewport, so a scrolled page
 * leaves from where it was; the tab bar, rail, sidebar and compact header have their own
 * view-transition-names and stay put. This sets `<html data-nav>` (push, pop, tab or none) in a
 * layout effect, which runs inside the transition's update, before anything animates; index.css
 * slides on phones, fades elsewhere, and does nothing between tabs or with reduced motion.
 */
export function PageTransition() {
  const location = useLocation();
  const prev = useRef<NavPoint | null>(null);

  useLayoutEffect(() => {
    const idx = Number((window.history.state as { idx?: number } | null)?.idx ?? 0);
    const next = { pathname: location.pathname, idx };
    document.documentElement.dataset.nav = navDirection(prev.current, next, browserAnimated);
    browserAnimated = false;
    prev.current = next;
  }, [location.key, location.pathname]);

  return null;
}
