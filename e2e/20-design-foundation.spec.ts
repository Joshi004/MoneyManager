/** Phase U3: the design foundation. Theme per device (D11); later sessions add icons and logos. */
import { expect, test } from '@playwright/test';

test.use({ colorScheme: 'light' });

test('Theme: Dark, Light and System apply at once and survive a reload', async ({ page }) => {
  const html = page.locator('html');
  await page.goto('/more/settings');
  const theme = page.getByRole('radiogroup', { name: 'Theme' });
  await expect(theme.getByRole('radio', { name: /System/ })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(html).toHaveAttribute('data-theme', 'light');

  await theme.getByRole('radio', { name: /Dark/ }).click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  // Set before the first paint by the inline script: no flash of the light theme.
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');

  await theme.getByRole('radio', { name: /Light/ }).click();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(html).toHaveAttribute('data-theme', 'light');

  // System follows the device, including changes while the app is open.
  await theme.getByRole('radio', { name: /System/ }).click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(html).toHaveAttribute('data-theme', 'light');
});
