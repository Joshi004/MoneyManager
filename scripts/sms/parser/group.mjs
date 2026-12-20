// Group parsed messages that describe one money movement, so each becomes one inbox item.
//   1. Twins (two templates a bank sends for one event, see TWINS) and re-sent alerts (same
//      fingerprint) merge.
//   2. A debit from one own account and a credit of the same amount to another own account
//      within 3 days pair up as a transfer; with a fund on one side, as an investment or
//      redemption (the fund's amount is net of stamp duty, so 0.01% may differ).
//   3. A FASTag top-up merges with the card or bank payment that paid it (same amount, or up to
//      ₹5 more for a fee, within a day): one expense from the paying account.
//   4. A card refund points at the earlier spend it undoes (same card, amount and merchant).

import { TWINS } from './templates.mjs';

const DAY = 86400000;
const SIDE = {
  card_spend: 'out',
  wallet_spend: 'out',
  bank_debit: 'out',
  card_to_bank: 'out',
  mf_sell: 'out',
  card_payment: 'in',
  card_refund: 'in',
  card_credit: 'in',
  bank_credit: 'in',
  wallet_topup: 'in',
  mf_buy: 'in',
};
const CAN_PAIR_OUT = ['bank_debit', 'card_to_bank', 'mf_sell'];
const CAN_PAIR_IN = ['card_payment', 'bank_credit', 'mf_buy'];
const twinKeys = new Set(TWINS.map((pair) => [...pair].sort().join('|')));
const isTwin = (a, b) => twinKeys.has([a, b].sort().join('|'));

export const side = (p) => SIDE[p.kind];
const family = (kind) =>
  kind.startsWith('card')
    ? 'card'
    : kind.startsWith('wallet')
      ? 'wallet'
      : kind.startsWith('mf')
        ? 'fund'
        : 'bank';

/** When it happened: the printed time, else noon IST on the printed date, else arrival. */
export function eventTime(row) {
  const { when } = row.p;
  return Date.parse(when?.instant ?? (when ? `${when.date}T06:30:00Z` : row.m.time));
}
const timed = (row) => Boolean(row.p.when?.instant || (!row.p.when && row.m.time));
const account = (row) => `${row.p.institution}:${family(row.p.kind)}:${row.p.last4 ?? '?'}`;

function sameAccount(a, b) {
  const [ia, fa, la] = a.split(':');
  const [ib, fb, lb] = b.split(':');
  if (ia !== ib || fa !== fb) return false;
  return la === '?' || lb === '?' || la.endsWith(lb) || lb.endsWith(la);
}

/** rows: [{ m: message, p: parsed }] → groups: [{ rows, pair?, reverses? }] in time order. */
export function group(rows) {
  const sorted = rows.filter((r) => r.p).sort((a, b) => eventTime(a) - eventTime(b));
  const gap = (a, b) => Math.abs(eventTime(a) - eventTime(b));

  // 1. Twins and re-sent alerts.
  const groups = [];
  for (const r of sorted) {
    let best = null;
    for (const g of groups) {
      const head = g.rows[0];
      if (!(gap(r, head) <= 3 * DAY) || side(r.p) !== side(head.p)) continue;
      if (r.p.fingerprint && g.rows.some((x) => x.p.fingerprint === r.p.fingerprint)) {
        best = g;
        break;
      }
      if (r.p.currency !== head.p.currency || r.p.amount !== head.p.amount) continue;
      if (!g.rows.every((x) => isTwin(x.p.template, r.p.template))) continue;
      if (r.p.last4 && head.p.last4 && !sameAccount(account(r), account(head))) continue;
      if (!best || gap(r, head) < gap(r, best.rows[0])) best = g;
    }
    if (best) best.rows.push(r);
    else groups.push({ rows: [r] });
  }

  // 2. Transfers between own accounts, investments and redemptions.
  const key = (g) => g.rows.map(account).find((k) => !k.endsWith(':?')) ?? account(g.rows[0]);
  for (const out of groups) {
    const po = out.rows[0].p;
    if (side(po) !== 'out' || !CAN_PAIR_OUT.includes(po.kind)) continue;
    if (po.kind === 'bank_debit' && po.merchant) continue; // paid to a merchant
    let best = null;
    for (const inn of groups) {
      const pi = inn.rows[0].p;
      if (inn.pair || side(pi) !== 'in' || !CAN_PAIR_IN.includes(pi.kind)) continue;
      const fund = pi.kind.startsWith('mf') || po.kind.startsWith('mf');
      if (pi.kind.startsWith('mf') && po.kind.startsWith('mf')) continue;
      if (po.currency !== pi.currency) continue;
      const tolerance = fund ? Math.max(1, pi.amount * 0.0001) : 0;
      if (Math.abs(po.amount - pi.amount) > tolerance) continue;
      const dt = eventTime(inn.rows[0]) - eventTime(out.rows[0]);
      const early = timed(inn.rows[0]) && timed(out.rows[0]) ? 10 * 60000 : DAY;
      if (!Number.isFinite(dt) || dt < -early || dt > 3 * DAY) continue;
      if (sameAccount(key(out), key(inn))) continue;
      const to4 = out.rows.map((r) => r.p.to4).find(Boolean);
      if (to4 && !(pi.last4 && (pi.last4.endsWith(to4) || to4.endsWith(pi.last4)))) continue;
      if (!best || Math.abs(dt) < Math.abs(eventTime(best.rows[0]) - eventTime(out.rows[0])))
        best = inn;
    }
    if (best && !out.pair) {
      out.pair = best;
      best.pair = out;
    }
  }

  // 3. FASTag top-ups → the payment that paid them.
  for (const top of groups) {
    const pt = top.rows[0].p;
    if (pt.kind !== 'wallet_topup') continue;
    let best = null;
    for (const pay of groups) {
      const pp = pay.rows[0].p;
      if (pay.paidFor || pay.pair || !['card_spend', 'bank_debit'].includes(pp.kind)) continue;
      if (pp.currency !== pt.currency) continue;
      const extra = pp.amount - pt.amount;
      const dt = Math.abs(eventTime(top.rows[0]) - eventTime(pay.rows[0]));
      if (extra < 0 || extra > 500 || !(dt <= DAY)) continue;
      if (!best || dt < Math.abs(eventTime(top.rows[0]) - eventTime(best.rows[0]))) best = pay;
    }
    if (best) {
      best.paidFor = top;
      top.paidBy = best;
    }
  }

  // 4. Refunds and reversals → the spend they undo.
  const start = (text) =>
    (text ?? '')
      .toLowerCase()
      .replace(/[^a-z]/g, '')
      .slice(0, 5);
  for (const g of groups) {
    const p = g.rows[0].p;
    if (p.kind !== 'card_refund') continue;
    g.reverses = groups
      .filter((s) => {
        const q = s.rows[0].p;
        const dt = eventTime(g.rows[0]) - eventTime(s.rows[0]);
        return (
          q.kind === 'card_spend' &&
          q.last4 === p.last4 &&
          q.amount === p.amount &&
          start(q.merchant) === start(p.merchant) &&
          dt >= 0 &&
          dt < 45 * DAY
        );
      })
      .at(-1);
  }
  return groups;
}
