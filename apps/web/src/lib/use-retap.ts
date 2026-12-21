import type * as React from 'react';
import { useLocation, useNavigate } from 'react-router';
import { retapTarget, tabFor, type Tab } from './nav';

/**
 * Tapping the tab you're on: at its root, back to the top; on a page inside it, back to the
 * root (UX_PLAN §5.2). A tap on another tab is left to the link.
 */
export function useRetap(): (tab: Tab, e: React.MouseEvent) => void {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  return (tab, e) => {
    if (tabFor(pathname) !== tab.id) return;
    e.preventDefault();
    const target = retapTarget(tab, pathname);
    if (target) {
      void navigate(target);
      return;
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
  };
}
