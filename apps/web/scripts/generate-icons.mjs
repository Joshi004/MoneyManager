/**
 * Render the PWA icons (PNG) from the app's SVG logo, using the Playwright + installed Chrome
 * that the E2E tests already use. Run after changing the logo, then commit the PNGs:
 *   node apps/web/scripts/generate-icons.mjs
 */
import { chromium } from '@playwright/test';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const publicDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const TEAL = '#0f766e';

/** The logo: a teal tile with a white rupee sign. `radius` 0 = full-bleed square. */
function logo({ size, radius, glyphScale }) {
  const font = Math.round(34 * glyphScale);
  const baseline = 32 + font * 0.35;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}">
    <rect width="64" height="64" rx="${radius}" fill="${TEAL}"/>
    <text x="32" y="${baseline}" font-family="system-ui, -apple-system, sans-serif" font-size="${font}"
      font-weight="700" text-anchor="middle" fill="#fff">₹</text></svg>`;
}

const ICONS = [
  // Manifest icons ("any"): rounded tile on a transparent background.
  { file: 'pwa-192x192.png', size: 192, radius: 14, glyphScale: 1 },
  { file: 'pwa-512x512.png', size: 512, radius: 14, glyphScale: 1 },
  // Maskable: full bleed, glyph inside the central safe zone (Android crops to a shape).
  { file: 'maskable-icon-512x512.png', size: 512, radius: 0, glyphScale: 0.8 },
  // iOS home screen: full bleed and opaque (iOS rounds the corners itself).
  { file: 'apple-touch-icon-180x180.png', size: 180, radius: 0, glyphScale: 1 },
];

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const icon of ICONS) {
    await page.setViewportSize({ width: icon.size, height: icon.size });
    await page.setContent(
      `<html><body style="margin:0;background:transparent">${logo(icon)}</body></html>`,
    );
    await page.screenshot({ path: join(publicDir, icon.file), omitBackground: true });
    console.log(`Wrote public/${icon.file}`);
  }
} finally {
  await browser.close();
}
