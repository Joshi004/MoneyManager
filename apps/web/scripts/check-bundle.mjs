#!/usr/bin/env node
/**
 * The web app's size budget (UX_PLAN U16.2, DESIGN.md §24 "Performance"). Run after `vite build`
 * (`pnpm build` does; `pnpm size` alone). Prints every chunk's raw and gzip size and fails when:
 *   - the main chunk (the entry in dist/index.html) is over its budget;
 *   - any other JavaScript chunk (a lazy page, panel or shared chunk) is over the per-chunk budget;
 *   - the Recharts chunks together are over theirs, or SheetJS (loaded when a statement is picked);
 *   - the CSS is over its budget;
 *   - an image in dist/assets (a bank logo) is over its budget: run `pnpm --filter @mm/web logos`;
 *   - the service worker's precache is over its total, misses a built file or lists a launch image.
 * gzip is what crosses the network, so it is the budget; raw sizes are printed for the record.
 * To raise a budget, change it here and in DESIGN.md §24, with the reason in the commit.
 * BUNDLE_BUDGET_SCALE=0.5 scales every budget (to see the check fail).
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const KB = 1000; // as Vite reports sizes
const SCALE = Number(process.env.BUNDLE_BUDGET_SCALE ?? '1');
const BUDGET = {
  main: 315 * KB, // measured 297.1 kB gzip (Phase 15), next 10 kB + 5 %
  chunk: 100 * KB,
  recharts: 130 * KB,
  sheetjs: 135 * KB, // measured 117 kB gzip (Phase 11); only /statements loads it, on a file
  css: 20 * KB,
  image: 20 * KB, // raw bytes each; logos are 4–14 kB (scripts/optimize-logos.mjs)
  precache: 3_000 * KB, // raw bytes the service worker stores
};
const budget = (key) => Math.round(BUDGET[key] * SCALE);

const web = fileURLToPath(new URL('..', import.meta.url));
const dist = join(web, 'dist');
const chunksFile = join(web, '.cache', 'chunks.json');
const problems = [];

if (!existsSync(join(dist, 'index.html')) || !existsSync(chunksFile)) {
  console.error('No build found: run `pnpm --filter @mm/web build` first.');
  process.exit(1);
}

// ── Sizes ────────────────────────────────────────────────────────────────────────────────────
const sizeOf = (file) => {
  const bytes = readFileSync(join(dist, file));
  return { raw: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length };
};

// The entry: the module script dist/index.html loads.
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const entry = /<script[^>]*type="module"[^>]*src="\/?([^"]+)"/.exec(html)?.[1];
if (!entry) {
  console.error('dist/index.html has no module script.');
  process.exit(1);
}

// Each chunk's modules, recorded by vite.config.ts's chunkModules() plugin in the same build.
const { chunks } = JSON.parse(readFileSync(chunksFile, 'utf8'));
const byFile = new Map(chunks.map((c) => [c.fileName, c]));
const builtAssets = readdirSync(join(dist, 'assets')).map((f) => `assets/${f}`);
const missing = builtAssets.filter((f) => f.endsWith('.js') && !byFile.has(f));
if (missing.length > 0) {
  console.error(`.cache/chunks.json is from another build (no ${missing[0]}): build again.`);
  process.exit(1);
}

/** A chunk of Recharts and its dependencies only: no module of the app's own. */
const isRecharts = (c) =>
  c.modules.every((m) => m.startsWith('npm:') || m.startsWith('\0')) &&
  c.modules.some((m) => m === 'npm:recharts');

/** SheetJS alone: it must not be bundled with the app's own code, which would load it early. */
const isSheetJs = (c) => c.modules.some((m) => m === 'npm:xlsx');

const rows = [];
let rechartsGzip = 0;
let rechartsRaw = 0;
for (const file of builtAssets.sort()) {
  const size = sizeOf(file);
  if (file === entry) {
    rows.push({ file, kind: 'main', ...size, budget: budget('main') });
  } else if (file.endsWith('.css')) {
    rows.push({ file, kind: 'css', ...size, budget: budget('css') });
  } else if (file.endsWith('.js')) {
    const chunk = byFile.get(file);
    if (isRecharts(chunk)) {
      rechartsGzip += size.gzip;
      rechartsRaw += size.raw;
      rows.push({ file, kind: 'recharts', ...size, budget: null });
    } else {
      const kind = isSheetJs(chunk) ? 'sheetjs' : 'chunk';
      if (
        kind === 'sheetjs' &&
        chunk.modules.some((m) => !m.startsWith('npm:') && !m.startsWith('\0'))
      )
        problems.push(
          `${file} holds SheetJS and the app's own modules: load it with import('xlsx').`,
        );
      rows.push({ file, kind, ...size, budget: budget(kind) });
    }
  }
}
if (!rows.some((r) => r.kind === 'main')) problems.push(`The entry ${entry} isn't in dist/assets.`);

const images = builtAssets
  .filter((f) => /\.(png|jpe?g|webp|avif|gif|svg)$/.test(f))
  .map((file) => ({ file, raw: statSync(join(dist, file)).size }));
for (const { file, raw } of images) {
  if (raw > budget('image'))
    problems.push(
      `${file} is ${(raw / KB).toFixed(2)} kB, over ${(budget('image') / KB).toFixed(2)}: put the original in data/logos/ and run \`pnpm --filter @mm/web logos\`.`,
    );
}

// ── The service worker's precache ──────────────────────────────────────────────────────────
const sw = readFileSync(join(dist, 'sw.js'), 'utf8');
const precached = new Set([...sw.matchAll(/url:"([^"]+)"/g)].map((m) => m[1]));
const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [relative(dist, path)];
  });
const shell = walk(dist).filter(
  (f) => /\.(js|css|html|svg|png|webmanifest)$/.test(f) && f !== 'sw.js' && !/^workbox-/.test(f),
);
for (const f of shell) {
  if (f.startsWith('splash/')) {
    if (precached.has(f)) problems.push(`The precache lists the launch image ${f}.`);
  } else if (!precached.has(f)) {
    problems.push(`The precache misses ${f}.`);
  }
}
for (const url of precached) {
  if (!existsSync(join(dist, url))) problems.push(`The precache lists ${url}, which isn't built.`);
}
const precacheBytes = [...precached]
  .filter((url) => existsSync(join(dist, url)))
  .reduce((sum, url) => sum + statSync(join(dist, url)).size, 0);

// ── Report ───────────────────────────────────────────────────────────────────────────────────
const kb = (n) => (n / KB).toFixed(2).padStart(9);
const over = (r) => r.budget !== null && r.gzip > r.budget;
console.log(`${'file'.padEnd(58)} ${'raw kB'.padStart(9)} ${'gzip kB'.padStart(9)}  budget`);
for (const r of rows.sort((a, b) => a.gzip - b.gzip)) {
  const b = r.budget === null ? '(Recharts)' : `${kb(r.budget).trim()}${over(r) ? '  OVER' : ''}`;
  console.log(`${r.file.padEnd(58)} ${kb(r.raw)} ${kb(r.gzip)}  ${b}`);
  if (over(r))
    problems.push(
      `${r.file} (${r.kind}) is ${kb(r.gzip).trim()} kB gzip, over ${kb(r.budget).trim()}.`,
    );
}
console.log('');
const main = rows.find((r) => r.kind === 'main');
if (main)
  console.log(
    `Main chunk      ${kb(main.raw)} raw ${kb(main.gzip)} gzip   budget ${kb(budget('main')).trim()}`,
  );
console.log(
  `Recharts        ${kb(rechartsRaw)} raw ${kb(rechartsGzip)} gzip   budget ${kb(budget('recharts')).trim()}`,
);
console.log(
  `Images          ${kb(images.reduce((sum, i) => sum + i.raw, 0))} raw (${images.length} files)   budget ${kb(budget('image')).trim()} each`,
);
console.log(
  `Precache        ${kb(precacheBytes)} raw (${precached.size} files)   budget ${kb(budget('precache')).trim()}`,
);
if (rechartsGzip > budget('recharts'))
  problems.push(
    `The Recharts chunks are ${kb(rechartsGzip).trim()} kB gzip together, over ${kb(budget('recharts')).trim()}.`,
  );
if (precacheBytes > budget('precache'))
  problems.push(
    `The precache is ${kb(precacheBytes).trim()} kB, over ${kb(budget('precache')).trim()}.`,
  );

if (problems.length > 0) {
  console.error(`\nSize budget failed (DESIGN.md §24):\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log('\nSize budget: OK');
