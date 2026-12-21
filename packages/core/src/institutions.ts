/**
 * Institution registry (SPEC §6.1 Logo, v0.30, D7; UX_PLAN.md U3.6): common Indian and UAE banks,
 * card issuers, brokers, fund houses and wallets, so an account's free-text `institution` (or its
 * name) can be recognised and shown with a logo or a monogram. The list is deliberately broader
 * than the owner's own institutions: in a public repository a short list would reveal them.
 * Logo files live in the web app (`apps/web/src/assets/institutions/<key>.*`).
 */

export type InstitutionKind = 'bank' | 'card' | 'broker' | 'fund' | 'wallet' | 'other';

export interface Institution {
  /** Stable key; also the logo file's name. Includes every parser bank key (BANK_ALIASES). */
  key: string;
  /** The name the account form writes into `institution`. */
  name: string;
  /** Other ways people write it. "Bank" is optional in an exact match (see resolveInstitution). */
  aliases: readonly string[];
  /** Web and email domains, old and new (`.bank.in`, RBI 2025). */
  domains: readonly string[];
  kind: InstitutionKind;
  /** Brand colour, dark enough for white monogram text. */
  color: string;
  /** One to three characters for the fallback tile. */
  monogram: string;
}

const inst = (
  key: string,
  name: string,
  kind: InstitutionKind,
  color: string,
  monogram: string,
  aliases: string[] = [],
  domains: string[] = [],
): Institution => ({ key, name, kind, color, monogram, aliases, domains });

export const INSTITUTIONS: readonly Institution[] = [
  // Indian banks
  inst('hdfc', 'HDFC Bank', 'bank', '#004B8D', 'H', ['hdfc'], ['hdfcbank.com', 'hdfc.bank.in']),
  inst(
    'icici',
    'ICICI Bank',
    'bank',
    '#AE282E',
    'I',
    ['icici'],
    ['icicibank.com', 'icici.bank.in'],
  ),
  inst(
    'sbi',
    'State Bank of India',
    'bank',
    '#22409A',
    'SBI',
    ['sbi', 'state bank', 'state bank of india'],
    ['onlinesbi.sbi', 'sbi.co.in', 'sbi.bank.in'],
  ),
  inst('axis', 'Axis Bank', 'bank', '#971A4D', 'A', ['axis'], ['axisbank.com', 'axis.bank.in']),
  inst(
    'kotak',
    'Kotak Mahindra Bank',
    'bank',
    '#C4161C',
    'K',
    ['kotak', 'kotak mahindra'],
    ['kotak.com', 'kotak.bank.in'],
  ),
  inst(
    'pnb',
    'Punjab National Bank',
    'bank',
    '#A20A3A',
    'PNB',
    ['pnb', 'punjab national'],
    ['pnbindia.in', 'pnb.bank.in'],
  ),
  inst(
    'bob',
    'Bank of Baroda',
    'bank',
    '#C2410C',
    'BoB',
    ['bank of baroda', 'baroda', 'bob bank'],
    ['bankofbaroda.in'],
  ),
  inst('canara', 'Canara Bank', 'bank', '#005BAA', 'C', ['canara'], ['canarabank.com']),
  inst(
    'union',
    'Union Bank of India',
    'bank',
    '#B91C1C',
    'U',
    ['union bank', 'union bank of india', 'ubi bank'],
    ['unionbankofindia.co.in'],
  ),
  inst('indusind', 'IndusInd Bank', 'bank', '#8B1D41', 'I', ['indusind'], ['indusind.com']),
  inst('yes', 'Yes Bank', 'bank', '#00518F', 'Y', ['yes bank'], ['yesbank.in']),
  inst(
    'idfcfirst',
    'IDFC First Bank',
    'bank',
    '#9C1D26',
    'IF',
    ['idfc', 'idfc first'],
    ['idfcfirstbank.com', 'idfcfirst.bank.in'],
  ),
  inst('dcb', 'DCB Bank', 'bank', '#1E3A8A', 'DCB', ['dcb', 'dcb bank'], ['dcbbank.com']),
  inst(
    'indiapost',
    'India Post Payments Bank',
    'bank',
    '#B91C1C',
    'IP',
    ['india post', 'indiapost', 'ippb', 'india post payments', 'post office'],
    ['ippbonline.com', 'ippbonline.bank.in', 'indiapost.gov.in'],
  ),
  inst(
    'au',
    'AU Small Finance Bank',
    'bank',
    '#5B2C83',
    'AU',
    ['au bank', 'au small finance', 'au sfb'],
    ['aubank.in'],
  ),
  inst('federal', 'Federal Bank', 'bank', '#1C3F94', 'F', ['federal bank'], ['federalbank.co.in']),
  // UAE banks
  inst(
    'mashreq',
    'Mashreq',
    'bank',
    '#C2410C',
    'M',
    ['mashreq', 'mashreq neo', 'mashreqbank'],
    ['mashreq.com', 'mashreqbank.com'],
  ),
  inst(
    'emiratesnbd',
    'Emirates NBD',
    'bank',
    '#002F6C',
    'EN',
    ['emirates nbd', 'enbd'],
    ['emiratesnbd.com'],
  ),
  inst('adcb', 'ADCB', 'bank', '#B91C1C', 'AD', ['adcb', 'abu dhabi commercial'], ['adcb.com']),
  inst(
    'fab',
    'First Abu Dhabi Bank',
    'bank',
    '#00205B',
    'FAB',
    ['fab bank', 'first abu dhabi'],
    ['bankfab.com'],
  ),
  inst(
    'dib',
    'Dubai Islamic Bank',
    'bank',
    '#00573F',
    'DIB',
    ['dib bank', 'dubai islamic'],
    ['dib.ae'],
  ),
  // Cards and fintech
  inst(
    'amex',
    'American Express',
    'card',
    '#016FD0',
    'AX',
    ['amex', 'american express'],
    ['americanexpress.com'],
  ),
  inst('sbicard', 'SBI Card', 'card', '#22409A', 'SBI', ['sbi card', 'sbi cards'], ['sbicard.com']),
  inst('niyo', 'Niyo', 'card', '#1E293B', 'N', ['niyo', 'niyo global'], ['goniyo.com']),
  // Brokers
  inst('zerodha', 'Zerodha', 'broker', '#1F5FAF', 'Z', ['zerodha', 'kite'], ['zerodha.com']),
  inst('groww', 'Groww', 'broker', '#047857', 'G', ['groww'], ['groww.in']),
  inst('upstox', 'Upstox', 'broker', '#5A298B', 'U', ['upstox'], ['upstox.com']),
  // Fund houses
  inst(
    'hdfcmf',
    'HDFC Mutual Fund',
    'fund',
    '#004B8D',
    'H',
    ['hdfc mutual fund', 'hdfc mf', 'hdfc amc'],
    ['hdfcfund.com'],
  ),
  inst(
    'axismf',
    'Axis Mutual Fund',
    'fund',
    '#971A4D',
    'A',
    ['axis mutual fund', 'axis mf', 'axis amc'],
    ['axismf.com'],
  ),
  inst(
    'sbimf',
    'SBI Mutual Fund',
    'fund',
    '#22409A',
    'SBI',
    ['sbi mutual fund', 'sbi mf', 'sbi amc'],
    ['sbimf.com'],
  ),
  inst(
    'icicipru',
    'ICICI Prudential Mutual Fund',
    'fund',
    '#A21C26',
    'IP',
    ['icici prudential', 'icici pru', 'icici mutual fund', 'icici mf'],
    ['icicipruamc.com'],
  ),
  inst(
    'ppfas',
    'PPFAS Mutual Fund',
    'fund',
    '#1F3A5F',
    'PP',
    ['ppfas', 'parag parikh'],
    ['amc.ppfas.com'],
  ),
  // Wallets and UPI
  inst('paytm', 'Paytm', 'wallet', '#20336B', 'P', ['paytm', 'paytm payments'], ['paytm.com']),
  inst('amazonpay', 'Amazon Pay', 'wallet', '#232F3E', 'a', ['amazon pay'], ['amazonpay.in']),
  inst('phonepe', 'PhonePe', 'wallet', '#5F259F', 'Pe', ['phonepe', 'phone pe'], ['phonepe.com']),
  inst(
    'googlepay',
    'Google Pay',
    'wallet',
    '#1A73E8',
    'G',
    ['google pay', 'gpay'],
    ['pay.google.com'],
  ),
  // Other
  inst('fastag', 'FASTag', 'other', '#1E3A8A', 'FT', ['fastag', 'fast tag']),
];

const STOP = new Set(['the', 'ltd', 'limited', 'pvt', 'private', 'co', 'plc', 'pjsc', 'psc']);

/**
 * Lowercase words without punctuation or legal suffixes ("The HDFC Bank Ltd." → "hdfc bank").
 * "Bank" is kept: `resolveInstitution` drops it only for an exact match.
 */
export function normalizeInstitution(text: string): string {
  return text
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((w) => w && !STOP.has(w))
    .join(' ');
}

const loose = (normalized: string) =>
  normalized
    .split(' ')
    .filter((w) => w !== 'bank')
    .join(' ');

interface Prepared {
  entry: Institution;
  exact: Set<string>;
  tokenSets: string[][];
}

const PREPARED: Prepared[] = INSTITUTIONS.map((entry) => {
  // The key matches only exactly ("yes" must not claim every text containing the word).
  const names = [entry.name, ...entry.aliases].map(normalizeInstitution);
  return {
    entry,
    exact: new Set([entry.key, ...names.map(loose)]),
    tokenSets: names.filter(Boolean).map((n) => n.split(' ')),
  };
});

/** The host in a domain, URL or email address, or null when the text isn't one. */
function hostOf(text: string): string | null {
  const t = text.trim().toLowerCase();
  const host = t
    .replace(/^[a-z]+:\/\//, '')
    .replace(/^.*@/, '')
    .replace(/[/?#].*$/, '')
    .replace(/^www\./, '');
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) ? host : null;
}

/**
 * The registry entry a free text names, or null (SPEC §6.1; UX_PLAN.md U3.6). In order:
 * 1. a domain, URL or email address on one of an entry's domains (`hdfc.bank.in`);
 * 2. an exact match on the key, name or an alias, "bank" optional ("HDFC Bank Ltd" → hdfc);
 * 3. every word of an alias, "bank" included, among the text's words ("HDFC Savings" → hdfc);
 *    the alias with the most words wins, so "HDFC Mutual Fund" → hdfcmf, not hdfc.
 */
export function resolveInstitution(text: string | null | undefined): Institution | null {
  if (!text?.trim()) return null;
  const host = hostOf(text);
  if (host) {
    const byDomain = INSTITUTIONS.find((i) =>
      i.domains.some((d) => host === d || host.endsWith(`.${d}`)),
    );
    if (byDomain) return byDomain;
  }
  const normalized = normalizeInstitution(text);
  if (!normalized) return null;
  const exact = loose(normalized);
  const byExact = PREPARED.find((p) => p.exact.has(exact));
  if (byExact) return byExact.entry;

  const words = new Set(normalized.split(' '));
  let best: { entry: Institution; size: number } | null = null;
  for (const p of PREPARED) {
    for (const tokens of p.tokenSets) {
      if (tokens.every((t) => words.has(t)) && (!best || tokens.length > best.size)) {
        best = { entry: p.entry, size: tokens.length };
      }
    }
  }
  return best?.entry ?? null;
}

/** Account types shown with a type icon instead of an institution (SPEC §6.1). */
const TYPE_ICON_ACCOUNTS = new Set(['cash', 'lent', 'other']);

/**
 * The institution an account is shown with: from its `institution`, else its name; none for cash,
 * lent and other assets, which get a type icon.
 */
export function institutionForAccount(account: {
  type: string;
  institution: string | null;
  name: string;
}): Institution | null {
  if (TYPE_ICON_ACCOUNTS.has(account.type)) return null;
  return resolveInstitution(account.institution) ?? resolveInstitution(account.name);
}

/**
 * Registry entries for the account form's picker, best first: names or aliases starting with the
 * text (registry order), then the entry the text resolves to, then names or aliases containing
 * it. An empty query lists every entry.
 */
export function searchInstitutions(query: string): Institution[] {
  const q = normalizeInstitution(query);
  if (!q) return [...INSTITUTIONS];
  const resolved = resolveInstitution(query);
  const rank = (i: Institution): number => {
    const names = [i.name, ...i.aliases].map(normalizeInstitution);
    if (names.some((n) => n.startsWith(q))) return 0;
    if (i === resolved) return 1;
    if (names.some((n) => n.includes(q))) return 2;
    return 3;
  };
  return INSTITUTIONS.map((i) => ({ i, r: rank(i) }))
    .filter((x) => x.r < 3)
    .sort((a, b) => a.r - b.r)
    .map((x) => x.i);
}
