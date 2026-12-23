/**
 * What an account or institution is drawn with (SPEC §6.1 Logo, D7; UX_PLAN.md U3.6): the bundled
 * logo file, else a monogram on the registry colour (or a colour derived from the name), and a type
 * icon for cash, lent and other assets. Logo files are never fetched from elsewhere.
 */
import { institutionForAccount, resolveInstitution, type Institution } from '@mm/core';

export type LogoLook =
  | { kind: 'logo'; key: string; url: string }
  | { kind: 'monogram'; key: string | null; text: string; color: string }
  | { kind: 'type'; type: 'cash' | 'lent' | 'other' };

/** Monogram colours for names the registry doesn't know: dark enough for white text. */
const FALLBACK_COLORS = [
  '#1E3A8A',
  '#7C2D12',
  '#065F46',
  '#6B21A8',
  '#9F1239',
  '#155E75',
  '#3F6212',
  '#334155',
];

function hash(text: string): number {
  let h = 0;
  for (const ch of text.toLowerCase()) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return h;
}

/** "Bank of Nowhere" → "BN"; "wise" → "W". Words like "of" and "the" are skipped. */
export function initials(text: string): string {
  const words = text
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w && !/^(of|the|and|bank|ltd|limited)$/i.test(w));
  const letters = (words.length > 0 ? words : [text.trim()])
    .slice(0, 2)
    .map((w) => [...w][0] ?? '')
    .join('');
  return letters.toUpperCase() || '?';
}

/** Entries that carry their parent's mark: its file is used unless they have their own. */
const PARENT_BRAND: Readonly<Record<string, string>> = {
  hdfcmf: 'hdfc',
  axismf: 'axis',
  sbimf: 'sbi',
  icicipru: 'icici',
  sbicard: 'sbi',
};

function fromInstitution(entry: Institution, urls: Readonly<Record<string, string>>): LogoLook {
  const url = urls[entry.key] ?? urls[PARENT_BRAND[entry.key] ?? ''];
  return url
    ? { kind: 'logo', key: entry.key, url }
    : { kind: 'monogram', key: entry.key, text: entry.monogram, color: entry.color };
}

function unknown(text: string): LogoLook {
  return {
    kind: 'monogram',
    key: null,
    text: initials(text),
    color: FALLBACK_COLORS[hash(text) % FALLBACK_COLORS.length]!,
  };
}

/** How an account is drawn. `urls` maps a registry key to its bundled file. */
export function accountLogo(
  account: { type: string; institution: string | null; name: string },
  urls: Readonly<Record<string, string>>,
): LogoLook {
  if (account.type === 'cash' || account.type === 'lent' || account.type === 'other') {
    return { kind: 'type', type: account.type };
  }
  const entry = institutionForAccount(account);
  return entry ? fromInstitution(entry, urls) : unknown(account.institution || account.name);
}

/** How a typed institution (the account form's picker) or a fund, by its name, is drawn. */
export function institutionLogo(text: string, urls: Readonly<Record<string, string>>): LogoLook {
  const entry = resolveInstitution(text);
  return entry ? fromInstitution(entry, urls) : unknown(text);
}

/** "/src/assets/institutions/hdfc.svg" → "hdfc", for the glob of bundled files. */
export function logoUrlsByKey(files: Readonly<Record<string, string>>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(files).map(([path, url]) => [
      path.slice(path.lastIndexOf('/') + 1).replace(/\.[a-z]+$/i, ''),
      url,
    ]),
  );
}

/**
 * The colour of an account's hero card (UX_PLAN U10): the institution's registry colour, or the
 * monogram's fallback colour, for bank, card and wallet accounts (all dark enough for white text);
 * a plain card for cash, lent and other assets and for a hidden balance.
 */
export type HeroLook = { kind: 'brand'; color: string } | { kind: 'plain' };

export function heroLook(account: {
  type: string;
  institution: string | null;
  name: string;
  hideBalance: boolean;
}): HeroLook {
  if (account.hideBalance) return { kind: 'plain' };
  const look = accountLogo(account, {});
  return look.kind === 'monogram' ? { kind: 'brand', color: look.color } : { kind: 'plain' };
}
