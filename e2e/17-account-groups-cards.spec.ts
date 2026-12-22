/**
 * Phase 9a (SPEC §6.1, v0.24, v0.26): a bank account lists its debit cards (a blocked one is
 * closed, not removed) and the names on it; no two active accounts of one institution share
 * digits; accounts are grouped by type on Accounts, Home and the account pickers.
 */
import { expect, test, type Page } from '@playwright/test';
import { accountChip, accountRow, editAccount, expectToast } from './helpers';

test.describe.configure({ mode: 'serial' });

const BANK = 'E2E Mashreq Current';

async function openNewAccount(page: Page, name: string, type: string, currency = 'INR') {
  await page.goto('/accounts');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name', { exact: true }).fill(name);
  await dialog.getByLabel('Type').selectOption({ label: type });
  await dialog.getByLabel('Currency').fill(currency);
  await dialog.getByLabel('Opening balance').fill('1000');
  return dialog;
}

async function addCard(dialog: ReturnType<Page['getByRole']>, n: number, last4: string, name = '') {
  await dialog.getByRole('button', { name: 'Add card' }).click();
  await dialog.getByLabel(`Card ${n}: last 4 digits`).fill(last4);
  if (name) await dialog.getByLabel(`Card ${n}: name`).fill(name);
}

test('a bank account with two debit cards and its names; a credit card in its own group', async ({
  page,
}) => {
  let dialog = await openNewAccount(page, BANK, 'Bank', 'AED');
  await dialog.getByLabel('Institution').fill('E2E Mashreq');
  await dialog.getByLabel('Institution').press('Tab');
  await dialog.locator('#acc-last4').fill('0301');
  await expect(dialog.getByTestId('account-cards')).toContainText('Debit cards');
  await addCard(dialog, 1, '3164', 'NEO BIZ');
  await addCard(dialog, 2, '2136');
  await dialog.getByRole('button', { name: 'Add name' }).click();
  await dialog.getByLabel('Name 1', { exact: true }).fill('E2E Owner');
  await dialog.getByRole('button', { name: 'Add account' }).click();
  await expectToast(page, `${BANK} added`);
  await expect(accountRow(page, BANK)).toContainText('··0301 · 2 cards');

  // A wallet has no cards section.
  dialog = await openNewAccount(page, 'E2E Wallet', 'Wallet');
  await expect(dialog.getByTestId('account-cards')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Add account' }).click();
  await expectToast(page, 'E2E Wallet added');

  dialog = await openNewAccount(page, 'E2E Infinia', 'Credit card');
  await dialog.getByLabel('Opening balance').fill('-5000');
  await expect(dialog.getByTestId('account-cards')).toContainText('Other card numbers');
  await dialog.getByRole('button', { name: 'Add account' }).click();
  await expectToast(page, 'E2E Infinia added');

  // Grouped by type, in order, each with its count; the card group has a total.
  const bank = page.getByTestId('account-group-bank');
  const cards = page.getByTestId('account-group-credit_card');
  await expect(bank.getByRole('heading')).toContainText(/^Bank accounts \(\d+\)$/);
  await expect(bank).toContainText(BANK);
  await expect(cards).toContainText('E2E Infinia');
  await expect(cards).toContainText('₹');
  await expect(page.getByTestId('account-group-wallet')).toContainText('E2E Wallet');
  const order = await page
    .locator('[data-testid^="account-group-"]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
  expect(order.indexOf('account-group-bank')).toBeLessThan(
    order.indexOf('account-group-credit_card'),
  );
  expect(order.indexOf('account-group-credit_card')).toBeLessThan(
    order.indexOf('account-group-wallet'),
  );

  // Net worth (UX_PLAN U11.3) shows the cards as Card debt, opening Accounts at that group.
  await page.goto('/net-worth');
  await expect(page.getByTestId('nw-class-debt')).toContainText('Card debt');
  await page.getByTestId('nw-class-debt').getByRole('link').click();
  await expect(page).toHaveURL(/\/accounts\?group=credit_card$/);
  await expect(page.getByTestId('account-group-credit_card')).toBeInViewport();
});

test('digits already on another account of the same institution are refused', async ({ page }) => {
  const dialog = await openNewAccount(page, 'E2E Mashreq Business', 'Bank', 'AED');
  await dialog.getByLabel('Institution').fill('e2e mashreq');
  await dialog.getByLabel('Institution').press('Tab');
  await addCard(dialog, 1, '3164');
  await dialog.getByRole('button', { name: 'Add account' }).click();
  await expect(dialog.getByText(`·· 3164 is already on ${BANK}`)).toBeVisible();

  // Three digits are caught before saving.
  await dialog.getByLabel('Card 1: last 4 digits').fill('316');
  await dialog.getByRole('button', { name: 'Add account' }).click();
  await expect(dialog.getByText('Enter exactly 4 digits for each card')).toBeVisible();
});

test('the account picker on Add is grouped by type', async ({ page }) => {
  await page.goto('/add');
  await accountChip(page, 'Account').click();
  const sheet = page.getByRole('dialog', { name: 'Account', exact: true });
  await expect(
    sheet.getByRole('region', { name: 'Bank accounts' }).getByText(BANK, { exact: true }),
  ).toHaveCount(1);
  await expect(
    sheet.getByRole('region', { name: 'Credit cards' }).getByText('E2E Infinia', { exact: true }),
  ).toHaveCount(1);
});

test('removing a card keeps the rest, and the names stay', async ({ page }) => {
  let dialog = await editAccount(page, BANK);
  await expect(dialog.getByLabel('Name 1', { exact: true })).toHaveValue('E2E Owner');
  await dialog.getByRole('button', { name: 'Remove card 1' }).click();
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expectToast(page, 'Account saved');
  await expect(dialog).toBeHidden();
  await page.goto('/accounts');
  await expect(accountRow(page, BANK)).toContainText('1 card');

  dialog = await editAccount(page, BANK);
  await expect(dialog.getByLabel('Card 1: last 4 digits')).toHaveValue('2136');
  await expect(dialog.getByLabel('Name 1', { exact: true })).toHaveValue('E2E Owner');
});

test('a closed card stays on the account but is not counted (SPEC v0.26)', async ({ page }) => {
  let dialog = await editAccount(page, BANK);
  await dialog.getByLabel('Card 1: closed').check();
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expectToast(page, 'Account saved');
  await expect(dialog).toBeHidden();
  await page.goto('/accounts');
  await expect(accountRow(page, BANK)).toContainText('··0301');
  await expect(accountRow(page, BANK)).not.toContainText('card');

  dialog = await editAccount(page, BANK);
  await expect(dialog.getByLabel('Card 1: last 4 digits')).toHaveValue('2136');
  await expect(dialog.getByLabel('Card 1: closed')).toBeChecked();
});
