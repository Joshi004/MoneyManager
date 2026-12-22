import { expect, type Page } from '@playwright/test';
import { setCurrency, showAllCategories } from '../helpers';

/** Today's month, YYYY-MM, in local time. */
export function thisMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export interface ScreenPage {
  name: string;
  path: string;
  /** A key to press once it has loaded (the ⌘K palette, the list of keys); a panel opens. */
  press?: string;
  /** Steps once it has loaded, e.g. typing into the Add form (its panel is already open). */
  act?: (page: Page) => Promise<void>;
}

/**
 * Every page `pnpm screens` photographs: a file name, a path, and a key or steps to take once it
 * has loaded. Add new routes here.
 */
export function screenPages(ids: { txn: string; messageTxn: string }): ScreenPage[] {
  return [
    { name: 'home', path: '/' },
    { name: 'transactions', path: '/transactions' },
    { name: 'add', path: '/add' },
    { name: 'edit', path: `/transactions/${ids.txn}` },
    // The Add form (U7): over the list, a sum, a category's level, a foreign spend, a transfer;
    // Edit of a transaction confirmed from a message, with the message shown.
    { name: 'add-over-list', path: '/transactions', press: 'n' },
    {
      name: 'add-sum',
      path: '/add',
      act: (page) => page.getByLabel('Amount', { exact: true }).fill('120+45'),
    },
    {
      name: 'add-category-level',
      path: '/add',
      act: async (page) => {
        await showAllCategories(page);
        await page
          .getByRole('group', { name: 'Category', exact: true })
          .getByRole('button', { name: 'Food', exact: true })
          .click();
      },
    },
    {
      name: 'add-foreign',
      path: '/add',
      act: async (page) => {
        await setCurrency(page, 'USD');
        await page.getByLabel('Amount', { exact: true }).fill('20');
      },
    },
    { name: 'add-transfer', path: '/add?type=transfer' },
    {
      name: 'edit-message',
      path: `/transactions/${ids.messageTxn}`,
      act: async (page) => {
        const from = page.getByTestId('from-message');
        await from.locator('summary').click();
        await expect(from).toHaveAttribute('open', '');
      },
    },
    { name: 'inbox', path: '/inbox' },
    { name: 'inbox-paste', path: '/inbox/paste' },
    { name: 'net-worth', path: '/net-worth' },
    { name: 'accounts', path: '/accounts' },
    { name: 'investments', path: '/investments' },
    { name: 'budgets', path: '/budgets' },
    { name: 'stats', path: '/stats' },
    { name: 'months', path: '/months' },
    { name: 'month', path: `/months/${thisMonth()}` },
    { name: 'more', path: '/more' },
    { name: 'categories', path: '/more/categories' },
    { name: 'settings', path: '/more/settings' },
    { name: 'backup', path: '/more/backup' },
    { name: 'system', path: '/more/system' },
    { name: 'palette', path: '/', press: 'ControlOrMeta+k' },
    { name: 'keys', path: '/', press: 'Shift+?' },
    { name: 'gallery', path: '/dev/gallery' },
    // Panels open over the gallery: a sheet on the phone, a dialog or side panel on the desktop.
    ...['fit', 'detents', 'side', 'dirty', 'confirm'].map((open) => ({
      name: `gallery-panel-${open}`,
      path: `/dev/gallery?only=panels&open=${open}`,
    })),
    { name: 'gallery-currency', path: '/dev/gallery?only=money-input&open=currency' },
    { name: 'gallery-category-icon', path: '/dev/gallery?only=category-icon' },
    { name: 'gallery-institution-logo', path: '/dev/gallery?only=institution-logo' },
    // The Inbox's cards (U8): one per chip state; the swipe row's full swipe.
    { name: 'gallery-inbox-cards', path: '/dev/gallery?only=inbox-cards' },
    { name: 'gallery-swipe-row', path: '/dev/gallery?only=swipe-row' },
    // The Add form's parts (U7): keypad, category picker, chips; and its account and date sheets.
    { name: 'gallery-add-form', path: '/dev/gallery?only=add-form-parts' },
    ...['account', 'date'].map((open) => ({
      name: `gallery-add-${open}`,
      path: `/dev/gallery?only=add-form-parts&open=${open}`,
    })),
  ];
}
