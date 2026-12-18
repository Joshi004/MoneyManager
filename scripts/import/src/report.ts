/**
 * The verification report (5.6), written only to `data/import/out/` (R10: it holds real figures).
 * The terminal gets `terminalSummary`: counts, never amounts or names.
 */
import { formatMoney, monthLabel, type ImportReport } from '@mm/core';

const money = (minor: number, currency: string) =>
  formatMoney(minor, currency, { signed: minor < 0 });
const FIGURE_LABEL: Record<string, string> = {
  totalCash: 'Total Cash',
  totalReduction: 'Total Reduction',
  deficit: 'Deficit',
  cashAssetEq: 'CashAsset Eq',
  passiveIncome: 'Passive Income',
};

export function reportMarkdown(
  r: ImportReport,
  ctx: { base: string; generatedAt: string; warnings: readonly string[] },
): string {
  const m = (n: number) => money(n, ctx.base);
  const s = r.summary;
  const out: string[] = [
    '# History import: verification report',
    '',
    `Generated ${ctx.generatedAt}. **Private (R10): never commit or share this file.**`,
    '',
    `**Result: ${r.ok ? '✅ every month matches' : '❌ not importable'}**`,
    '',
    `Months ${r.firstMonth ?? '–'} → ${r.lastMonth ?? '–'}: ${s.months} imported, ${s.combinedMonths} combined. ` +
      `${s.accounts} accounts. ${s.expenses} expenses and ${s.refunds} refunds itemised; ${s.adjustments} import adjustments; ` +
      `${s.corrections} corrections; ${s.passiveIncomeEdited} hand-edited Passive Income cells; ${s.mismatches} months with a mismatch.`,
    '',
    `Skipped expense rows: ${s.skipped.balanceCorrections} balance corrections, ${s.skipped.zero} zero amounts, ` +
      `${s.skipped.before} before the first month, ${s.skipped.after} after the last month (next run).`,
  ];
  if (r.errors.length) out.push('', '## Errors', '', ...r.errors.map((e) => `- ${e}`));
  if (ctx.warnings.length) out.push('', '## Warnings', '', ...ctx.warnings.map((w) => `- ${w}`));

  const bad = r.months.filter((x) => x.checks.some((c) => !c.ok) || !x.categories.ok);
  if (bad.length) {
    out.push(
      '',
      '## Mismatches',
      '',
      '| Month | Figure | Sheet | Recomputed | Difference |',
      '|---|---|---|---|---|',
    );
    for (const x of bad) {
      for (const c of x.checks.filter((c) => !c.ok)) {
        out.push(
          `| ${x.month} (row ${x.row}) | ${FIGURE_LABEL[c.figure]} | ${m(c.sheet)} | ${m(c.recomputed)} | ${m(c.sheet - c.recomputed)} |`,
        );
      }
      if (!x.categories.ok) {
        out.push(
          `| ${x.month} (row ${x.row}) | Categories | ${m(x.categories.expected)} | ${m(x.categories.actual)} | ${m(x.categories.expected - x.categories.actual)} |`,
        );
      }
    }
  }

  const corrected = r.months.filter((x) => x.corrections.length);
  if (corrected.length) {
    out.push(
      '',
      '## Corrections (owner-approved)',
      '',
      '| Month | Kind | Amount | Counted Expense before → after | Deficit before → after | Note |',
      '|---|---|---|---|---|---|',
    );
    for (const x of corrected) {
      for (const c of x.corrections) {
        out.push(
          `| ${x.month} | ${c.kind === 'addProperty' ? 'Property added' : 'Non-itemised → Property'} | ${m(c.amount)} | ${m(c.before.countedExpense)} → ${m(c.after.countedExpense)} | ${m(c.before.deficit)} → ${m(c.after.deficit)} | ${c.note ?? ''} |`,
        );
      }
    }
  }

  const edited = r.months.filter((x) => x.passiveIncomeEdited);
  if (edited.length) {
    out.push(
      '',
      '## Passive Income edited by hand',
      '',
      'Stored as the sheet has it (market gain); listed, not counted as mismatches.',
      '',
      '| Month | Sheet | Asset Value − previous − Invested |',
      '|---|---|---|',
    );
    for (const x of edited) {
      const c = x.checks.find((c) => c.figure === 'passiveIncome')!;
      out.push(`| ${x.month} (row ${x.row}) | ${m(c.sheet)} | ${m(c.recomputed)} |`);
    }
  }

  if (r.combined.length) {
    out.push(
      '',
      '## Combined months',
      '',
      ...r.combined.map((c) => `- ${monthLabel(c.month)} → combined with ${monthLabel(c.into)}`),
    );
  }

  out.push('', '## Category mapping', '', '| Category | Rows | Amount |', '|---|---|---|');
  for (const c of s.byCategory) out.push(`| ${c.name} | ${c.count} | ${m(c.amount)} |`);
  if (s.unmapped.length) {
    out.push(
      '',
      '### Export categories that went to Other',
      '',
      '| Export category | Rows |',
      '|---|---|',
    );
    for (const u of s.unmapped) out.push(`| ${u.category} | ${u.count} |`);
  }
  out.push('', '## Currencies', '', ...s.byCurrency.map((c) => `- ${c.currency}: ${c.count} rows`));
  if (s.byLabel.length) {
    out.push('', '## Labels (trip ledgers)', '', '| Label | Rows | Amount |', '|---|---|---|');
    for (const l of s.byLabel) out.push(`| ${l.name} | ${l.count} | ${m(l.amount)} |`);
  }

  out.push(
    '',
    '## Every month',
    '',
    '| Month | Row | Combined from | Checks | Categories (sheet = rows) | Itemised | Adjustments |',
    '|---|---|---|---|---|---|---|',
  );
  for (const x of r.months) {
    const checks = x.checks.every((c) => c.ok) ? '✅' : '❌';
    out.push(
      `| ${x.month} | ${x.row} | ${x.combinedFrom ?? ''} | ${checks}${x.passiveIncomeEdited ? ' (PI edited)' : ''} | ${x.categories.ok ? '✅' : '❌'} ${m(x.categories.expected)} | ${x.itemised} | ${x.adjustments} |`,
    );
  }
  return out.join('\n') + '\n';
}

/** What the terminal shows: counts only (R10). */
export function terminalSummary(r: ImportReport): string {
  const s = r.summary;
  return [
    `${r.ok ? 'OK' : 'NOT OK'}: ${s.months} months imported, ${s.combinedMonths} combined, ${s.accounts} accounts`,
    `  ${s.expenses} expenses, ${s.refunds} refunds, ${s.adjustments} adjustments, ${s.corrections} corrections, ${s.byLabel.length} labels`,
    `  ${s.mismatches} months with a mismatch, ${r.errors.length} errors, ${s.passiveIncomeEdited} hand-edited Passive Income cells, ${s.unmapped.length} export categories mapped to Other`,
  ].join('\n');
}
