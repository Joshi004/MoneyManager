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
const KNOWN: Record<string, { rules: string[]; until: string; why: string }> = {
  edit: {
    rules: ['target-size'],
    until: 'U7',
    why: 'the sticky Save bar overlaps the Account select on the phone',
  },
};

let txn = '';
test.beforeAll(async ({ request }) => {
  const res = await request.get(`/api/transactions?month=${thisMonth()}&q=Fresh%20Mart`);
  const rows = (await res.json()) as Array<{ id: string }>;
  txn = rows[0]?.id ?? '';
  expect(txn, 'seed.setup.ts made a Fresh Mart expense').not.toBe('');
});

// The list is built from the seeded transaction's id, so it's read inside each test.
for (const { name } of screenPages({ txn: '' })) {
  test(name, async ({ page }, info) => {
    const { path, press } = screenPages({ txn }).find((p) => p.name === name)!;
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    // Skeletons gone: the page shows its data (the gallery shows skeletons on purpose).
    if (!name.startsWith('gallery')) await expect(page.locator('.animate-pulse')).toHaveCount(0);
    if (press) {
      await page.keyboard.press(press);
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.waitForTimeout(400); // the panel's entrance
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
