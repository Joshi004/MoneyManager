/**
 * Phase 8.6, 8.8 and 8.8.1 (SPEC §6.6, v0.14, v0.19 and v0.20): set a holding to a quantity and
 * average price, then the Kite check. The E2E server's fixture (KITE_SOURCE=fixture) skips Kite's
 * login and reports GAMMA at 25 shares (24 + 1 bought, not yet delivered) at an average of ₹130,
 * and NEWCO, which the app doesn't hold: that one needs an agent session. Uses Gamma Foods from
 * the synthetic portfolio of 11 and 12, whose folio is renamed to Zerodha first (the check counts
 * Zerodha folios only).
 */
import { expect, test } from '@playwright/test';
import { expectToast } from './helpers';

test('Set to, then the Kite check matches a holding and copies the rest for the agent', async ({
  page,
  context,
}) => {
  await page.goto('/investments');
  await page.getByTestId('holdings-table').getByRole('link', { name: 'Gamma Foods' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Gamma Foods' })).toBeVisible();

  // The check counts Zerodha folios: the synthetic portfolio's platform is "Broker".
  await page.getByRole('button', { name: 'Edit Broker folio' }).click();
  await page.getByLabel('Platform').fill('Zerodha');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('folio-row').filter({ hasText: 'Zerodha' })).toBeVisible();

  // 8.6: set Gamma to 22 shares at an average of ₹130; the app records the change.
  await page.getByRole('button', { name: 'Add trade' }).click();
  await page.getByRole('radio', { name: 'Set to' }).click();
  await page.getByLabel('New quantity (shares)').fill('22');
  await page.getByLabel('New average price').fill('130');
  await page.getByRole('button', { name: 'Set holding' }).click();
  await expectToast(page, 'Holding set');
  await expect(page.getByTestId('instrument-quantity')).toHaveText('22');
  await expect(page.getByTestId('instrument-average')).toHaveText('₹130.00');
  await expect(page.getByTestId('trade-row').filter({ hasText: 'Set to 22' })).toBeVisible();

  // 8.8: Kite has 25 at ₹130. Match Kite sets the holding to Kite's figures.
  await page.goto('/investments');
  await page.getByRole('button', { name: 'Check with Kite' }).click();
  await expect(page).toHaveURL(/\/investments\/kite#k=/);
  await expect(page.getByTestId('kite-summary')).toContainText('2 stocks');
  const gamma = page.getByTestId('kite-row').filter({ hasText: 'GAMMA' });
  await expect(gamma).toHaveAttribute('data-status', 'differs');

  // 8.8.1: NEWCO is new in Kite: the agent's, with its condition; Copy for the agent copies it.
  const newco = page.getByTestId('kite-row').filter({ hasText: 'NEWCO' });
  await expect(newco).toHaveAttribute('data-status', 'agent');
  await expect(newco.getByTestId('kite-condition')).toContainText('In Kite, not in the app');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'Copy for the agent' }).click();
  await expectToast(page, 'Copied for the agent');
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('1 item needs an agent session (/kite-fix)');
  expect(copied).toContain('1. NEWCO [BSE · INE000E2E099]');
  expect(copied).toContain('Kite: 40 shares, cost ₹1890.00 (avg ₹47.25)');

  await gamma.getByRole('button', { name: 'Match Kite' }).click();
  await expectToast(page, 'GAMMA matched to Kite');
  await expect(page.getByTestId('kite-all-match')).toBeVisible();

  await page.getByText(/^Matching Kite/).click();
  await expect(page.getByTestId('kite-row').filter({ hasText: 'GAMMA' })).toHaveAttribute(
    'data-status',
    'match',
  );
  await page.getByRole('link', { name: 'Gamma Foods' }).click();
  await expect(page.getByTestId('instrument-quantity')).toHaveText('25');
  await expect(page.getByTestId('instrument-average')).toHaveText('₹130.00');
});
