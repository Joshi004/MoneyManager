/**
 * One screenshot and one axe check per page, per project (phone or desktop × light or dark).
 * Fails on serious or critical accessibility issues (WCAG 2.2 AA tags); the JSON is attached.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { screenPages, thisMonth } from './pages';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/**
 * Known issues on pages a later phase redesigns: page → axe rule ids, with the phase that fixes
 * them. Keep this short; remove an entry when its phase lands.
 */
const KNOWN: Record<string, { rules: string[]; until: string; why: string }> = {};

const ids = {
  txn: '',
  messageTxn: '',
  savings: '',
  card: '',
  dubai: '',
  closed: '',
  instrument: '',
};
test.beforeAll(async ({ request }) => {
  const accounts = (await (await request.get('/api/accounts')).json()) as Array<{
    id: string;
    name: string;
  }>;
  for (const [key, name] of [
    ['savings', 'Everyday Savings'],
    ['card', 'Rewards Card'],
    ['dubai', 'Dubai Current'],
    ['closed', 'Old Salary'],
  ] as const) {
    ids[key] = accounts.find((a) => a.name === name)?.id ?? '';
    expect(ids[key], `seed.setup.ts made ${name}`).not.toBe('');
  }
  for (const [key, merchant] of [
    ['txn', 'Fresh Mart'],
    ['messageTxn', 'Chai Point'],
  ] as const) {
    const q = encodeURIComponent(merchant);
    const res = await request.get(`/api/transactions?month=${thisMonth()}&q=${q}`);
    const rows = (await res.json()) as Array<{ id: string }>;
    ids[key] = rows[0]?.id ?? '';
    expect(ids[key], `seed.setup.ts made a ${merchant} expense`).not.toBe('');
  }
  const portfolio = (await (await request.get('/api/portfolio')).json()) as {
    holdings: Array<{ instrumentId: string; name: string }>;
  };
  ids.instrument =
    portfolio.holdings.find((h) => h.name === 'Northwind Industries')?.instrumentId ?? '';
  expect(ids.instrument, 'seed.setup.ts made Northwind Industries').not.toBe('');
});

// The list is built from the seeded transactions' ids, so it's read inside each test.
for (const { name } of screenPages(ids)) {
  test(name, async ({ page }, info) => {
    const { path, press, act, onPage, before } = screenPages(ids).find((p) => p.name === name)!;
    if (before) await before(page);
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    // Skeletons gone: the page shows its data (the gallery shows skeletons on purpose).
    if (!name.startsWith('gallery')) await expect(page.locator('.animate-pulse')).toHaveCount(0);
    if (press) {
      await page.keyboard.press(press);
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.waitForTimeout(400); // the panel's entrance
    }
    if (act) {
      if (!onPage) await expect(page.getByRole('dialog').first()).toBeVisible();
      await act(page);
      await page.waitForTimeout(400); // the panel's entrance, a sheet closing
    }
    // The first screen as seen, then the whole page (fixed bars sit mid-image in the full one).
    const dir = `test-results/screens/${info.project.name}`;
    await page.screenshot({ path: `${dir}/${name}.png`, animations: 'disabled' });
    await page.screenshot({
      path: `${dir}/${name}-full.png`,
      fullPage: true,
      animations: 'disabled',
    });

    const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    await info.attach('axe.json', {
      body: JSON.stringify(result.violations, null, 2),
      contentType: 'application/json',
    });
    const serious = result.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .filter((v) => !KNOWN[name]?.rules.includes(v.id))
      .map(
        (v) =>
          `${v.id} (${v.impact}): ${v.help} → ${v.nodes
            .map((n) => n.target.join(' '))
            .slice(0, 5)
            .join(' | ')}`,
      );
    expect(serious, `axe on ${path}`).toEqual([]);
  });
}
