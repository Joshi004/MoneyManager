/**
 * Turns the owner's logo originals into the small files the app bundles (SPEC §6.1, D7;
 * DESIGN.md §24). Originals stay on this Mac in `data/logos/` (git-ignored); the results are
 * committed in `src/assets/institutions/<registry key>.png`. After adding or changing one:
 *   pnpm --filter @mm/web logos
 *
 * Each is flattened on white (the tile it's drawn on is white in both themes, which also hides a
 * cut-out's near-white leftovers), trimmed of its margin, fitted into 128 px (the 56 px tile's
 * inner 39 px at 3×) and written as a palette PNG of about 5–14 kB.
 */
import { mkdirSync, readdirSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { INSTITUTIONS } from '../../../packages/core/src/institutions.ts';

const SIZE = 128;
/** Working size: enough detail for 128 px, and the same trim whatever the original's size. */
const WORK = 1024;
/** How far from white a pixel must be to count as part of the logo when trimming. */
const TRIM_THRESHOLD = 60;

const root = fileURLToPath(new URL('../../..', import.meta.url));
const from = join(root, 'data', 'logos');
const to = join(root, 'apps', 'web', 'src', 'assets', 'institutions');

/** Originals whose lowercase name isn't the registry key. */
const KEY_OF = { phonepay: 'phonepe', grow: 'groww' };
/** The part of the original to keep, as shares of its height: a wordmark is unreadable at 32 px. */
const CROP = { ppfas: { top: 0, height: 0.46 } };

const keys = new Set(INSTITUTIONS.map((i) => i.key));
const files = readdirSync(from).filter((f) => /\.(png|jpe?g|webp|svg)$/i.test(f));
const jobs = files.map((file) => {
  const name = basename(file, extname(file)).toLowerCase();
  return { file, key: KEY_OF[name] ?? name };
});
const unknown = jobs.filter((j) => !keys.has(j.key));
if (files.length === 0 || unknown.length > 0) {
  console.error(
    files.length === 0
      ? `No originals in ${from}.`
      : `Not registry keys (packages/core/src/institutions.ts): ${unknown.map((j) => j.file).join(', ')}`,
  );
  process.exit(1);
}

mkdirSync(to, { recursive: true });
const white = '#ffffff';
let total = 0;
for (const { file, key } of jobs) {
  // One sharp pipeline runs trim before resize whatever the call order, so each step is its own.
  const flat = await sharp(join(from, file))
    .flatten({ background: white })
    .resize(WORK, WORK, { fit: 'contain', background: white })
    .png()
    .toBuffer();
  const crop = CROP[key];
  const part = crop
    ? await sharp(flat)
        .extract({
          left: 0,
          top: Math.round(crop.top * WORK),
          width: WORK,
          height: Math.round(crop.height * WORK),
        })
        .toBuffer()
    : flat;
  const trimmed = await sharp(part)
    .trim({ background: white, threshold: TRIM_THRESHOLD })
    .toBuffer();
  const { size } = await sharp(trimmed)
    .resize(SIZE, SIZE, { fit: 'contain', background: white })
    .png({ palette: true, colours: 64, effort: 10 })
    .toFile(join(to, `${key}.png`));
  total += size;
  console.log(`${file.padEnd(18)} → ${`${key}.png`.padEnd(16)} ${(size / 1000).toFixed(1)} kB`);
}
console.log(`${jobs.length} logos, ${(total / 1000).toFixed(1)} kB`);
