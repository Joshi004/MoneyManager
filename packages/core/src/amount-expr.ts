import { minorUnits, parseAmount, type ParseAmountOptions } from './money';

/**
 * Amounts typed as a small sum (UX_PLAN U7.1, SPEC §6.2 D8): "120+45", "1,200×3", "900÷4".
 *
 * - `+ −` (also `-`) add and subtract amounts; `× ÷` (also `* /`) multiply and divide by plain
 *   numbers, and bind first, left to right.
 * - The first number of each `×/÷` run is an amount, parsed by `parseAmount` (so the currency's
 *   decimals apply: "12.345" isn't an INR amount); the numbers after `×` or `÷` are plain
 *   factors with any number of decimals.
 * - The maths is exact (BigInt fractions) and rounded once, at the end, half away from zero to
 *   the currency's decimals (R13). No floats.
 * - A trailing operator ("120+") is ignored, so a live display doesn't flicker while typing.
 * - Without an operator the result is exactly `parseAmount`'s.
 */
export type EvaluateAmountResult =
  { ok: true; minor: number; isExpression: boolean } | { ok: false; error: string };

type Op = '+' | '-' | '*' | '/';

/** An exact fraction `n / d`, with `d > 0`. */
interface Fraction {
  n: bigint;
  d: bigint;
}

const SEPARATORS = /[,\s\u00a0\u202f_]/g;
const OPERATOR: Record<string, Op> = {
  '+': '+',
  '-': '-',
  '−': '-',
  '*': '*',
  '×': '*',
  '/': '/',
  '÷': '/',
};

const INVALID = 'Enter a valid sum, e.g. 120+45';

export function evaluateAmount(
  input: string,
  currency: string,
  options: ParseAmountOptions = {},
): EvaluateAmountResult {
  const { allowNegative = false, allowZero = false } = options;
  let text = input.trim().replace(SEPARATORS, '');
  if (text === '') return { ok: false, error: 'Enter an amount' };

  // A leading sign belongs to the first amount, as in parseAmount.
  let negative = false;
  const first = text[0]!;
  if (first === '+') text = text.slice(1);
  else if (OPERATOR[first] === '-') {
    if (!allowNegative) return { ok: false, error: 'Enter a positive amount' };
    negative = true;
    text = text.slice(1);
  }
  // Typing "120+" shows 120 until the next number arrives.
  while (text !== '' && OPERATOR[text.at(-1)!] !== undefined) text = text.slice(0, -1);
  if (text === '') return { ok: false, error: 'Enter an amount' };

  // Split into numbers and operators.
  const numbers: string[] = [];
  const ops: Op[] = [];
  let current = '';
  for (const ch of text) {
    const op = OPERATOR[ch];
    if (op) {
      if (current === '') return { ok: false, error: INVALID };
      numbers.push(current);
      ops.push(op);
      current = '';
    } else if ((ch >= '0' && ch <= '9') || ch === '.') {
      current += ch;
    } else {
      return { ok: false, error: INVALID };
    }
  }
  numbers.push(current);

  if (ops.length === 0) {
    return withFlag(parseAmount(`${negative ? '-' : ''}${text}`, currency, options), false);
  }

  const digits = minorUnits(currency);
  const scale = 10n ** BigInt(digits);

  /** An amount (the start of a term): parsed to minor units with the currency's rules. */
  const amount = (s: string): Fraction | string => {
    const parsed = parseAmount(s, currency, { allowZero: true });
    return parsed.ok ? { n: BigInt(parsed.minor), d: scale } : parsed.error;
  };

  // Sum of terms; each term is an amount multiplied or divided by plain factors.
  let total: Fraction = { n: 0n, d: 1n };
  let sign: 1n | -1n = negative ? -1n : 1n;
  let term = amount(numbers[0]!);
  if (typeof term === 'string') return { ok: false, error: term };

  for (let i = 0; i < ops.length; i++) {
    const op = ops[i]!;
    const next = numbers[i + 1]!;
    if (op === '*' || op === '/') {
      const factor = decimal(next);
      if (!factor) return { ok: false, error: INVALID };
      if (op === '/') {
        if (factor.n === 0n) return { ok: false, error: "Can't divide by 0" };
        term = reduce({ n: term.n * factor.d, d: term.d * factor.n });
      } else {
        term = reduce({ n: term.n * factor.n, d: term.d * factor.d });
      }
    } else {
      total = add(total, term, sign);
      sign = op === '+' ? 1n : -1n;
      const value = amount(next);
      if (typeof value === 'string') return { ok: false, error: value };
      term = value;
    }
  }
  total = add(total, term, sign);

  const minor = roundHalfAwayFromZero(total.n * scale, total.d);
  if (minor > BigInt(Number.MAX_SAFE_INTEGER) || minor < -BigInt(Number.MAX_SAFE_INTEGER)) {
    return { ok: false, error: 'Amount is too large' };
  }
  if ((minor < 0n && !allowNegative) || (minor === 0n && !allowZero)) {
    return { ok: false, error: 'Amount must be more than zero' };
  }
  return { ok: true, minor: Number(minor), isExpression: true };
}

function withFlag(r: ReturnType<typeof parseAmount>, isExpression: boolean): EvaluateAmountResult {
  return r.ok ? { ok: true, minor: r.minor, isExpression } : r;
}

/** A plain decimal ("1.075") as an exact fraction, or null if it isn't one. */
function decimal(s: string): Fraction | null {
  const m = /^(\d*)(?:\.(\d*))?$/.exec(s);
  if (!m || (m[1] === '' && (m[2] ?? '') === '')) return null;
  const fraction = m[2] ?? '';
  return reduce({ n: BigInt((m[1] || '0') + fraction), d: 10n ** BigInt(fraction.length) });
}

function add(a: Fraction, b: Fraction, sign: 1n | -1n): Fraction {
  return reduce({ n: a.n * b.d + sign * b.n * a.d, d: a.d * b.d });
}

function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b;
  while (y !== 0n) [x, y] = [y, x % y];
  return x;
}

function reduce(f: Fraction): Fraction {
  const neg = f.d < 0n;
  const n = neg ? -f.n : f.n;
  const d = neg ? -f.d : f.d;
  const g = gcd(n, d);
  return g > 1n ? { n: n / g, d: d / g } : { n, d };
}

/** `n / d` rounded to an integer, halves away from zero (`d > 0`). */
function roundHalfAwayFromZero(n: bigint, d: bigint): bigint {
  const abs = n < 0n ? -n : n;
  const q = abs / d;
  const rounded = (abs % d) * 2n >= d ? q + 1n : q;
  return n < 0n ? -rounded : rounded;
}
