import { useSyncExternalStore } from 'react';
import { getThemePref, setThemePref, type ThemePref } from '@/data/local-prefs';

export type Theme = 'light' | 'dark';

/** The theme to show: the device's choice, or the system's when it's System (D11). */
export function resolveTheme(pref: ThemePref, systemDark: boolean): Theme {
  if (pref === 'system') return systemDark ? 'dark' : 'light';
  return pref;
}

/** The page colour (--background in index.css) per theme; index.html's theme-color metas. */
export const THEME_COLORS: Record<Theme, string> = { light: '#f4f4f6', dark: '#070709' };

/**
 * The status bar area follows the page: each theme-color meta keeps its own scheme's colour
 * under System, and both take the device's theme when it overrides the system's.
 */
function applyThemeColor(pref: ThemePref, theme: Theme) {
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const scheme: Theme = meta.media.includes('dark') ? 'dark' : 'light';
    meta.content = THEME_COLORS[pref === 'system' ? scheme : theme];
  }
}

const listeners = new Set<() => void>();
let state: { pref: ThemePref; theme: Theme } | null = null;
let media: MediaQueryList | null = null;

function systemDark(): boolean {
  return media?.matches ?? false;
}

function update(pref: ThemePref) {
  state = { pref, theme: resolveTheme(pref, systemDark()) };
  const root = document.documentElement;
  root.dataset.theme = state.theme;
  root.style.colorScheme = state.theme;
  applyThemeColor(pref, state.theme);
  for (const l of listeners) l();
}

/**
 * Applies the stored preference and follows system changes while it's System. The inline script
 * in index.html has already set `data-theme` before the first paint; this keeps it current.
 */
export function initTheme(): void {
  media = window.matchMedia('(prefers-color-scheme: dark)');
  media.addEventListener('change', () => update(state?.pref ?? getThemePref()));
  update(getThemePref());
}

export function setTheme(pref: ThemePref): void {
  setThemePref(pref);
  update(pref);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function snapshot() {
  if (!state) state = { pref: getThemePref(), theme: resolveTheme(getThemePref(), systemDark()) };
  return state;
}

/** The device's theme preference and the theme it resolves to. */
export function useTheme() {
  const s = useSyncExternalStore(subscribe, snapshot);
  return { pref: s.pref, theme: s.theme, setTheme };
}
