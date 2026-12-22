import { evaluateAmount, formatMoney, minorUnits, type DigitGrouping } from '@mm/core';

/**
 * The amount keypad's keys (UX_PLAN U7.2, D8). Pure: the keypad and the tests share them.
 * The text keeps the typed sum with display operators ("1250+45×2"); `evaluateAmount` turns it
 * into minor units (R13).
 */
export type AmountKey =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | '.'
  | '+'
  | '−'
  | '×'
  | '÷'
  | 'backspace'
  | 'clear';

const OPERATORS = new Set(['+', '−', '×', '÷', '-', '*', '/']);
/** Decimals a factor (after × or ÷) may have, e.g. 1.075. */
const FACTOR_DECIMALS = 6;
/** Long enough for any real sum; stops a stuck key. */
const MAX_LENGTH = 40;

const isOperator = (ch: string | undefined) => ch !== undefined && OPERATORS.has(ch);

/** The number being typed (after the last operator), and whether it's a factor (after × ÷). */
function lastOperand(text: string): { operand: string; factor: boolean } {
  for (let i = text.length - 1; i >= 0; i--) {
    if (isOperator(text[i])) {
      const op = text[i]!;
      return {
        operand: text.slice(i + 1),
        factor: op === '×' || op === '÷' || op === '*' || op === '/',
      };
    }
  }
  return { operand: text, factor: false };
}

/** The text after pressing `key`. Keys that would make the amount invalid are ignored. */
export function applyKey(text: string, key: AmountKey, currency: string): string {
  if (key === 'clear') return '';
  if (key === 'backspace') return text.slice(0, -1);
  if (text.length >= MAX_LENGTH) return text;

  if (key === '+' || key === '−' || key === '×' || key === '÷') {
    if (text === '') return text;
    // A second operator replaces the first: "120+" then × gives "120×".
    return isOperator(text.at(-1)) ? text.slice(0, -1) + key : text + key;
  }

  const { operand, factor } = lastOperand(text);
  const maxDecimals = factor ? FACTOR_DECIMALS : minorUnits(currency);
  const dot = operand.indexOf('.');

  if (key === '.') {
    if (dot !== -1 || maxDecimals === 0) return text;
    return text + (operand === '' ? '0.' : '.');
  }

  // A digit.
  if (dot !== -1 && operand.length - dot - 1 >= maxDecimals) return text;
  // No leading zeros: "0" then 5 is "5".
  if (operand === '0') return text.slice(0, -1) + key;
  return text + key;
}

const LOCALE: Record<DigitGrouping, string> = { indian: 'en-IN', international: 'en-US' };

/**
 * What the amount field shows while typing: each number's whole part grouped ("1,23,456.5"),
 * its decimals and the operators as typed. Grouping is exact (BigInt), never a float.
 */
export function groupTyped(text: string, grouping: DigitGrouping): string {
  const formatter = new Intl.NumberFormat(LOCALE[grouping], { useGrouping: true });
  return text.replace(/\d+/g, (digits: string, offset: number) => {
    // Digits after a decimal point stay as typed.
    if (offset > 0 && text[offset - 1] === '.') return digits;
    return formatter.format(BigInt(digits));
  });
}

/** The typed text without grouping, as the field keeps it. */
export function ungroupTyped(text: string): string {
  return text.replace(/[,\s\u00a0\u202f_]/g, '');
}

/**
 * The result line under a sum ("= 1,295"), or null for a plain amount or while the sum is
 * invalid (the form's validation explains why on save).
 */
export function sumResult(text: string, currency: string, grouping: DigitGrouping): string | null {
  const r = evaluateAmount(text, currency, { allowZero: true });
  if (!r.ok || !r.isExpression) return null;
  return formatMoney(r.minor, currency, { grouping, symbol: false });
}

/** What the keypad's live region reads out: the amount, or the sum's result. */
export function spokenAmount(text: string, currency: string, grouping: DigitGrouping): string {
  if (text === '') return `No amount, ${currency}`;
  const r = evaluateAmount(text, currency, { allowZero: true });
  if (!r.ok) return `${groupTyped(text, grouping)} ${currency}`;
  const amount = formatMoney(r.minor, currency, { grouping, symbol: false });
  return r.isExpression
    ? `${groupTyped(text, grouping)} equals ${amount} ${currency}`
    : `${amount} ${currency}`;
}
