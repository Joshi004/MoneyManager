/**
 * The portfolio import's verification report, written only to `data/import/out/` (R10: real
 * figures). The terminal gets `portfolioTerminalSummary`: counts, never amounts or names.
 */
import { PRICE_SCALE, QUANTITY_SCALE, formatMoney, type PortfolioBatch } from '@mm/core';

const INR = (minor: number | null) =>
  minor === null ? '–' : formatMoney(minor, 'INR', { signed: minor < 0 });
const units = (q: number) =>
  (q / QUANTITY_SCALE).toLocaleString('en-IN', { maximumFractionDigits: 3 });
const price = (p: number | null) =>
  p === null ? '–' : (p / PRICE_SCALE).toLocaleString('en-IN', { maximumFractionDigits: 4 });
const pct = (bp: number | null) => (bp === null ? '–' : `${(bp / 100).toFixed(2)}%`);
const tick = (ok: boolean) => (ok ? '✅' : '❌');
const cell = (s: string) => s.replace(/\|/g, '\\|');

export function portfolioReportMarkdown(
  batch: PortfolioBatch,
  ctx: {
    generatedAt: string;
    priceDate: string;
    errors: readonly string[];
    warnings: readonly string[];
  },
): string {
  const r = batch.report;
  const p = batch.portfolio;
  const ok = r.ok && ctx.errors.length === 0;
  const out: string[] = [
    '# Portfolio import: verification report',
    '',
    `Generated ${ctx.generatedAt}. Prices as of ${ctx.priceDate} (the sheet's cached values). **Private (R10): never commit or share this file.**`,
    '',
    `**Result: ${ok ? '✅ every holding and total matches the sheet' : '❌ not importable'}**`,
    '',
    `${r.counts.instruments} instruments, ${r.counts.folios} folios, ${r.counts.trades} trades, ${r.counts.prices} prices.`,
  ];
  if (ctx.errors.length) out.push('', '## Errors', '', ...ctx.errors.map((e) => `- ${e}`));
  if (ctx.warnings.length) out.push('', '## Warnings', '', ...ctx.warnings.map((w) => `- ${w}`));
  if (r.corrections.length) {
    out.push('', '## Corrections (please confirm)', '', ...r.corrections.map((c) => `- ${c}`));
  }

  out.push(
    '',
    '## Totals',
    '',
    "The check compares the app with the sum of the sheet's rows, adjusted by the corrections; the sheet's own total cells are shown for reference.",
    '',
    "| Block | Sheet total cells: invested / current | Sheet rows: invested / current | App: invested / current | Expected difference (corrections) | Rows outside the sheet's total | OK |",
    '|---|---|---|---|---|---|---|',
  );
  for (const t of r.totals) {
    out.push(
      `| ${t.block === 'mf' ? 'Mutual funds' : 'Equity'} | ${t.sheetTotal ? `${INR(t.sheetTotal.invested)} / ${INR(t.sheetTotal.current)}` : '–'} | ${INR(t.sheetRows.invested)} / ${INR(t.sheetRows.current)} | ${INR(t.app.invested)} / ${INR(t.app.current)} | ${INR(t.correctionInvested)} | ${t.rowsOutsideTotal.join(', ') || '–'} | ${tick(t.ok)} |`,
    );
  }
  const all = p.totals.all;
  out.push(
    '',
    `Whole portfolio in the app: invested ${INR(all.invested)}, current ${INR(all.currentValue)}, P&L ${INR(all.unrealizedPnl)} (${pct(all.growthBp)}).`,
  );

  out.push(
    '',
    '## Holdings',
    '',
    '| Holding | Sheet row(s) | Quantity: sheet / app | Invested: sheet / app | Current: sheet / app | Average price (app) | Correction | OK |',
    '|---|---|---|---|---|---|---|---|',
  );
  for (const h of r.holdings) {
    const ph = p.holdings.find((x) => x.instrumentId === h.instrumentId);
    out.push(
      `| ${cell(h.label)} | ${h.rows.join(', ')} | ${units(h.sheet.quantity)} / ${units(h.app.quantity)} | ${INR(h.sheet.invested)} / ${INR(h.app.invested)} | ${INR(h.sheet.current)} / ${INR(h.app.current)} | ${price(ph?.valuation.averagePrice ?? null)} | ${h.correction ?? '–'} | ${tick(h.ok)} |`,
    );
  }

  out.push(
    '',
    '## Instruments and folios (please review names, sectors, platforms and status)',
    '',
    '| Instrument | Type | Symbol / AMFI code | Sector or category | Folio (platform) | Status | Trades |',
    '|---|---|---|---|---|---|---|',
  );
  for (const f of batch.folios) {
    const i = batch.instruments.find((x) => x.id === f.instrumentId)!;
    const n = batch.trades.filter((t) => t.folioId === f.id);
    const kinds = Object.entries(
      n.reduce<Record<string, number>>((acc, t) => {
        const k = t.adjustmentKind ?? t.kind;
        acc[k] = (acc[k] ?? 0) + 1;
        return acc;
      }, {}),
    )
      .map(([k, c]) => `${c} ${k}`)
      .join(', ');
    out.push(
      `| ${cell(i.name)} | ${i.type} | ${i.symbol ?? i.amfiCode} | ${i.sector ?? '–'} | ${f.platform} | ${f.status} | ${kinds} |`,
    );
  }

  out.push(
    '',
    '## Allocation by sector (current value)',
    '',
    '| Sector or category | Current | Share |',
    '|---|---|---|',
  );
  for (const s of p.bySector)
    out.push(`| ${s.key} | ${INR(s.currentValue)} | ${pct(s.currentShareBp)} |`);

  out.push(
    '',
    '## Not imported',
    '',
    `Tabs not read (closed positions and helper tabs): ${r.ignoredTabs.join(', ') || 'none'}.`,
  );
  out.push(
    "Rows outside the Summary's equity and mutual-fund blocks (e.g. a separate index-fund record) aren't read.",
  );
  if (r.amountDifferences.length) {
    out.push(
      '',
      '## Lots whose Amount cell differs from quantity × price',
      '',
      'The app uses quantity × price.',
      '',
      ...r.amountDifferences.map((d) => `- ${d}`),
    );
  }
  return out.join('\n') + '\n';
}

export function portfolioTerminalSummary(batch: PortfolioBatch, errors: readonly string[]): string {
  const r = batch.report;
  const matched = r.holdings.filter((h) => h.ok).length;
  return [
    `Portfolio: ${r.counts.instruments} instruments, ${r.counts.folios} folios, ${r.counts.trades} trades, ${r.counts.prices} prices.`,
    `  ${matched}/${r.holdings.length} holdings match the sheet; totals ${r.totals.every((t) => t.ok) ? 'match' : "don't match"}; ${r.corrections.length} correction(s) to confirm.`,
    errors.length ? `  ${errors.length} error(s): see the report.` : '  No errors.',
  ].join('\n');
}
