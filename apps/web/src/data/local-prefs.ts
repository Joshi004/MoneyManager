/**
 * Small device-local preferences (not server data): the last-used account for quick add and
 * the theme (D11).
 */
const LAST_ACCOUNT = 'mm.lastAccountId';
/** Also read by the inline script in index.html, before the first paint. */
export const THEME_KEY = 'mm.theme';

export type ThemePref = 'system' | 'light' | 'dark';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage may be unavailable (private mode); the default is just less smart.
  }
}

export function getLastAccountId(): string | null {
  return read(LAST_ACCOUNT);
}

export function setLastAccountId(id: string): void {
  write(LAST_ACCOUNT, id);
}

export function getThemePref(): ThemePref {
  const v = read(THEME_KEY);
  return v === 'light' || v === 'dark' ? v : 'system';
}

export function setThemePref(pref: ThemePref): void {
  write(THEME_KEY, pref);
}
