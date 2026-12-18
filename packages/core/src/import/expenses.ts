/**
 * Expense app export → imported expenses and refunds (SPEC §6.5). Pure: the reader gives one
 * `ExpenseRow` per export row; this maps type, amounts, category and label, and decides which
 * imported month each row belongs to.
 */
import { OTHER_ID, STARTER_CATEGORIES } from '../categories';
import { monthOf } from '../dates';
import { minorUnits } from '../money';
import type { ImportConfig, KeywordRule } from './config';
import { decimalToMinor } from './numbers';

export interface ExpenseRow {
  row: number;
  /** The local calendar date shown in the export, `YYYY-MM-DD` (R14). */
  date: string;
  /** The export's account (the main one, or a trip ledger). */
  account: string;
  category: string | null;
  note: string | null;
  description: string | null;
  /** The INR column, as decimal text. */
  inr: string;
  /** "Exp.", "Income", … */
  type: string;
  /** The original amount and its currency, as decimal text. */
  amount: string;
  currency: string;
}

export interface MappedExpense {
  row: number;
  date: string;
  /** The imported month it counts in (a skipped month's rows count in the month it's combined into). */
  month: string;
  type: 'expense' | 'refund';
  /** In the base currency (the export's INR column). */
  baseAmount: number;
  /** Set when the export's currency isn't the base. */
  original: { amount: number; currency: string } | null;
  categoryId: string;
  /** How the category was found, for the report. */
  categoryRule: 'map' | 'keyword' | 'other';
  sourceCategory: string;
  note: string | null;
  /** The trip ledger's name, or null for the main account. */
  label: string | null;
}

export interface ExpenseResult {
  expenses: MappedExpense[];
  skipped: { balanceCorrections: number; zero: number; before: number; after: number };
  /** Export categories that fell back to Other, with their row counts. */
  unmapped: Map<string, number>;
  errors: string[];
}

/** An export category without its leading emoji or symbols, trimmed, lower case. */
export function normaliseCategory(name: string | null): string {
  return (name ?? '')
    .replace(/^[^\p{L}\p{N}]+/u, '')
    .trim()
    .toLowerCase();
}

/** "Food" or "Food > Food delivery" → a starter category id (the import maps to those only). */
export function resolveCategoryPath(path: string): string | null {
  const [parentName, childName] = path.split('>').map((s) => s.trim().toLowerCase());
  const parent = STARTER_CATEGORIES.find(
    (c) => c.parentId === null && c.kind !== 'income' && c.name.toLowerCase() === parentName,
  );
  if (!parent) return null;
  if (!childName) return parent.id;
  return (
    STARTER_CATEGORIES.find((c) => c.parentId === parent.id && c.name.toLowerCase() === childName)
      ?.id ?? null
  );
}

/**
 * @param months The imported months (not combined ones).
 * @param combined Skipped or placeholder month → the month it's combined into.
 */
export function mapExpenses(
  rows: readonly ExpenseRow[],
  config: ImportConfig,
  months: ReadonlySet<string>,
  combined: ReadonlyMap<string, string>,
): ExpenseResult {
  const { expenses: cfg, baseCurrency: base } = config;
  const errors: string[] = [];
  const skipped = { balanceCorrections: 0, zero: 0, before: 0, after: 0 };
  const unmapped = new Map<string, number>();

  // Resolve the configured categories once; an unknown target is a configuration error.
  const map = new Map<string, string>();
  for (const [from, to] of Object.entries(cfg.categoryMap)) {
    const id = resolveCategoryPath(to);
    if (id) map.set(normaliseCategory(from), id);
    else errors.push(`categoryMap: "${to}" isn't an expense category.`);
  }
  const rules: (KeywordRule & { re: RegExp; id: string })[] = [];
  for (const rule of cfg.keywordRules) {
    const id = resolveCategoryPath(rule.to);
    if (!id) {
      errors.push(`keywordRules: "${rule.to}" isn't an expense category.`);
      continue;
    }
    try {
      rules.push({ ...rule, re: new RegExp(rule.match, 'i'), id });
    } catch {
      errors.push(`keywordRules: "${rule.match}" isn't a valid regular expression.`);
    }
  }

  const sorted = [...months].sort();
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const out: MappedExpense[] = [];
  for (const r of rows) {
    const kind = cfg.types[r.type];
    if (kind === undefined) {
      errors.push(`Expense row ${r.row}: unknown type "${r.type}".`);
      continue;
    }
    if (kind === 'skip') {
      skipped.balanceCorrections++;
      continue;
    }
    const m = monthOf(r.date);
    const month = combined.get(m) ?? (months.has(m) ? m : null);
    if (!month) {
      if (first && m < first) skipped.before++;
      else if (last && m > last) skipped.after++;
      else errors.push(`Expense row ${r.row}: ${m} isn't an imported month.`);
      continue;
    }
    const currency = r.currency.trim().toUpperCase();
    let baseAmount: number;
    let originalAmount: number;
    try {
      baseAmount = decimalToMinor(r.inr, minorUnits(base));
      originalAmount = decimalToMinor(r.amount, minorUnits(currency));
    } catch {
      errors.push(`Expense row ${r.row}: the amount isn't a number.`);
      continue;
    }
    if (baseAmount < 0 || originalAmount < 0) {
      errors.push(`Expense row ${r.row}: negative amount.`);
      continue;
    }
    if (baseAmount === 0) {
      skipped.zero++;
      continue;
    }
    if (currency === base && originalAmount !== baseAmount) {
      errors.push(`Expense row ${r.row}: the ${base} amount differs from the ${base} column.`);
      continue;
    }

    const source = normaliseCategory(r.category);
    const text = [r.note, r.description].filter(Boolean).join(' ');
    const keyword = rules.find(
      (k) => (!k.from || normaliseCategory(k.from) === source) && k.re.test(text),
    );
    const mapped = map.get(source);
    const categoryId = keyword?.id ?? mapped ?? OTHER_ID;
    if (!keyword && !mapped) {
      const key = r.category?.trim() || '(uncategorised)';
      unmapped.set(key, (unmapped.get(key) ?? 0) + 1);
    }
    const note = [r.note?.trim(), r.description?.trim()].filter(Boolean).join(' · ') || null;
    out.push({
      row: r.row,
      date: r.date,
      month,
      type: kind,
      baseAmount,
      original: currency === base ? null : { amount: originalAmount, currency },
      categoryId,
      categoryRule: keyword ? 'keyword' : mapped ? 'map' : 'other',
      sourceCategory: r.category?.trim() || '(uncategorised)',
      note: note && note.length > 500 ? note.slice(0, 500) : note,
      label: r.account.trim() === cfg.mainAccount ? null : r.account.trim(),
    });
  }
  return { expenses: out, skipped, unmapped, errors };
}
