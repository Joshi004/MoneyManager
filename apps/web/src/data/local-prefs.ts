/**
 * Small device-local preferences (not server data): the last-used account per type, the
 * theme (D11) and the currencies picked lately.
 */
const LAST_ACCOUNT = 'mm.lastAccountId';
const RECENT_CURRENCIES = 'mm.recentCurrencies';
const RECENT_CURRENCIES_MAX = 5;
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

/** Which remembered account (SPEC §6.2, v0.36): one per type, the last used overall else. */
export type LastAccountKind = 'expense' | 'income' | 'transfer';

/** The last account used for `kind`, else the last one used for anything. */
export function getLastAccountId(kind?: LastAccountKind): string | null {
  return (kind ? read(`${LAST_ACCOUNT}.${kind}`) : null) ?? read(LAST_ACCOUNT);
}

/** Remembers the account for `kind` and as the last one used for anything. */
export function setLastAccountId(kind: LastAccountKind | undefined, id: string): void {
  if (kind) write(`${LAST_ACCOUNT}.${kind}`, id);
  write(LAST_ACCOUNT, id);
}

export function getThemePref(): ThemePref {
  const v = read(THEME_KEY);
  return v === 'light' || v === 'dark' ? v : 'system';
}

export function setThemePref(pref: ThemePref): void {
  write(THEME_KEY, pref);
}

/** Currencies picked in the currency sheet, most recent first. */
export function getRecentCurrencies(): string[] {
  try {
    const list: unknown = JSON.parse(read(RECENT_CURRENCIES) ?? '[]');
    return Array.isArray(list)
      ? list.filter((c): c is string => typeof c === 'string' && /^[A-Z]{3}$/.test(c))
      : [];
  } catch {
    return [];
  }
}

export function pushRecentCurrency(code: string): void {
  const next = [code, ...getRecentCurrencies().filter((c) => c !== code)];
  write(RECENT_CURRENCIES, JSON.stringify(next.slice(0, RECENT_CURRENCIES_MAX)));
}
