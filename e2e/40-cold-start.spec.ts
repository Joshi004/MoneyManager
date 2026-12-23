/**
 * Offline cold start (Phase 13e, SPEC §7.4) on a real build with its service worker: the app was
 * opened once with a connection; then the server is stopped, the browser is closed and started
 * again, and the app opens, shows its transactions, takes an entry and sends it exactly once when
 * the server is back. The dev server of the other specs has no service worker, so this one makes
 * its own build in a temporary folder and serves it on a free port, against the same test API.
 *
 * `setOffline` alone would prove little: requests made by the service worker may not be covered.
 * The browser only ever talks to the preview server, so stopping that takes the network away.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { inboxItem, pickCategory, reviewForm } from './helpers';
import { addExpense, banner, openSync, row, syncEntry } from './offline';

const WEB = resolve('apps/web');
const VITE = join(WEB, 'node_modules/vite/bin/vite.js');
const API_PORT = process.env.E2E_API_PORT ?? '8799';

const freePort = () =>
  new Promise<number>((done, fail) => {
    const server = createServer();
    server.on('error', fail);
    server.listen(0, () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => done(port));
    });
  });

function vite(...args: string[]): ChildProcess {
  return spawn(process.execPath, [VITE, ...args], {
    cwd: WEB,
    env: { ...process.env, NODE_ENV: 'production', API_PORT },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
}
const exit = (child: ChildProcess) =>
  new Promise<number | null>((done) => {
    if (child.exitCode !== null || child.signalCode !== null) done(child.exitCode);
    else child.on('exit', done);
  });

let folder = '';
let port = 0;
let server: ChildProcess | null = null;
const reachable = () =>
  fetch(`http://localhost:${port}/`).then(
    (r) => r.ok,
    () => false,
  );
async function startServer() {
  server = vite(
    'preview',
    '--outDir',
    join(folder, 'dist'),
    '--port',
    String(port),
    '--strictPort',
  );
  await expect.poll(reachable, { timeout: 15_000 }).toBe(true);
}
async function stopServer() {
  if (!server) return;
  server.kill();
  await exit(server);
  server = null;
  expect(await reachable()).toBe(false);
}

test.beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), 'mm-cold-start-'));
  port = await freePort();
  const build = vite('build', '--outDir', join(folder, 'dist'), '--logLevel', 'error');
  expect(await exit(build)).toBe(0);
});
test.afterAll(async () => {
  await stopServer();
  if (folder) rmSync(folder, { recursive: true, force: true });
});

/** The app as a phone has it: its own profile, which stays when the browser is closed. */
async function launch(offline: boolean) {
  const context = await chromium.launchPersistentContext(join(folder, 'profile'), {
    channel: 'chrome',
    baseURL: `http://localhost:${port}`,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    timezoneId: 'Asia/Kolkata',
  });
  await context.setOffline(offline);
  const page = context.pages()[0] ?? (await context.newPage());
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return { context, page, errors };
}

/** What the app keeps of the server's answers on the device (data/persist.ts), as text. */
const kept = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string>((done, fail) => {
        const open = indexedDB.open('money-manager');
        open.onerror = () => fail(open.error!);
        open.onsuccess = () => {
          const names = [...open.result.objectStoreNames];
          if (names.length === 0) return done('');
          const get = open.result.transaction(names[0]!).objectStore(names[0]!).getAll();
          get.onerror = () => fail(get.error!);
          // One text: the whole cache.
          get.onsuccess = () => done(get.result.join('\n'));
          open.result.close();
        };
      }),
  );

const DAY = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  year: '2-digit',
});
/** Today as a bank writes it: 24-DEC-26. */
const BANK_DAY = DAY.format(new Date()).replace('Sept', 'Sep').replaceAll(' ', '-').toUpperCase();
const YMD = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

test('opened once, the app starts without a network, and an entry made then is recorded once', async ({
  request,
}) => {
  test.slow(); // A build, four browser starts and two server starts.
  // First in the account sheet, which opens at half height, whatever other specs left behind.
  const BANK = 'E2E AAA Cold bank';
  const account = await request.post('/api/accounts', {
    data: {
      name: BANK,
      type: 'bank',
      institution: 'HDFC Bank',
      last4: '7740',
      currency: 'INR',
      openingBalance: 0,
      openingDate: `${YMD.slice(0, 7)}-01`,
    },
  });
  expect(account.status(), await account.text()).toBe(201);
  const { id } = (await account.json()) as { id: string };
  const categories = (await (await request.get('/api/categories')).json()) as {
    id: string;
    name: string;
  }[];
  const known = await request.post('/api/transactions', {
    data: {
      type: 'expense',
      accountId: id,
      amount: 58_00,
      categoryId: categories.find((c) => c.name === 'Food')!.id,
      date: YMD,
      merchant: 'E2E COLD KNOWN',
    },
  });
  expect(known.status(), await known.text()).toBe(201);
  const message = await request.post('/api/inbox', {
    data: {
      messages: [
        {
          channel: 'paste',
          sender: 'HDFCBK',
          body: `UPDATE: INR 64.00 debited from HDFC Bank XX7740 on ${BANK_DAY}. Info: UPI-611111111140-E2E COLD KNOWN. Avl bal:INR 5,000.00`,
        },
      ],
    },
  });
  expect(message.status(), await message.text()).toBe(201);
  const amounts = async () => {
    const res = await request.get(`/api/transactions?accountId=${id}`);
    return ((await res.json()) as { amount: number }[]).map((t) => t.amount).sort((a, b) => a - b);
  };

  // Once with a connection, on Home only: the service worker stores the app's files, and the app
  // its offline copy.
  await startServer();
  let app: { context: BrowserContext; page: Page; errors: string[] } = await launch(false);
  try {
    await app.page.goto('/');
    await app.page.evaluate(async () => void (await navigator.serviceWorker.ready));
    const has = async (...texts: string[]) => {
      const held = await kept(app.page);
      return texts.filter((t) => !held.includes(t));
    };
    // The transactions of the last months, the known one among them, and the message.
    await expect
      .poll(() => has('window', '"merchant":"E2E COLD KNOWN"', 'INR 64.00'), { timeout: 15_000 })
      .toEqual([]);
    expect(app.errors).toEqual([]);
    await app.context.close();

    // Started where the server can't be reached, though the device says it is online: a month never
    // opened comes from the device, and the failed refreshes leave what the device has in place.
    await stopServer();
    app = await launch(false);
    let { page } = app;
    await page.goto('/transactions');
    await expect(row(page, 'E2E COLD KNOWN')).toHaveCount(1);
    await expect(banner(page)).toContainText("Couldn't refresh");
    const failed = Date.now();
    await expect
      .poll(async () => Number(/"timestamp":(\d+)/.exec(await kept(page))?.[1]))
      .toBeGreaterThan(failed);
    await app.context.close();

    // Started again without a network at all.
    app = await launch(true);
    ({ page } = app);
    await page.goto('/');
    await expect(page.getByTestId('budget-summary')).toBeVisible();
    const main = page.getByRole('navigation', { name: 'Main' });
    await main.getByRole('link', { name: 'Transactions' }).click();
    await expect(row(page, 'E2E COLD KNOWN')).toHaveCount(1);
    await expect(banner(page)).toHaveText(/^Offline · updated /);
    await addExpense(page, BANK, '42', 'E2E COLD ENTRY');
    await expect(row(page, 'E2E COLD ENTRY')).toHaveCount(1);
    await expect(banner(page)).toHaveText('Offline · 1 waiting');

    // Code that loads when needed is on the device too: ⌘K, the sync sheet, an Inbox item's form.
    await page.keyboard.press('ControlOrMeta+k');
    await expect(page.getByRole('combobox', { name: 'Go to' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('combobox', { name: 'Go to' })).toBeHidden();
    const sheet = await openSync(page);
    await expect(syncEntry(sheet, 'E2E COLD ENTRY')).toContainText('New');
    await sheet.getByRole('button', { name: 'Close' }).click();
    await expect(sheet).toBeHidden();
    await main.getByRole('link', { name: 'Inbox' }).click();
    await inboxItem(page, 'E2E COLD KNOWN').getByTestId('inbox-row').click();
    const form = reviewForm(page);
    await pickCategory(page, 'Food');
    await form.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(form).toBeHidden();
    await expect(banner(page)).toHaveText('Offline · 2 waiting');
    expect(app.errors).toEqual([]);
    await app.context.close();

    // Started again, the server still out of reach: both entries are there.
    app = await launch(false);
    ({ page } = app);
    const posts: string[] = [];
    app.context.on('response', (r) => {
      if (r.request().method() === 'POST' && r.url().includes('/api/'))
        posts.push(`${new URL(r.url()).pathname} ${r.status()}`);
    });
    await page.goto('/transactions');
    await expect(row(page, 'E2E COLD ENTRY')).toHaveCount(1);
    // By its reference: other specs' amounts may contain 64.
    await expect(row(page, '611111111140')).toHaveCount(1);
    await expect(banner(page)).toContainText('2 waiting');
    expect(await amounts()).toEqual([58_00]);

    // The server is back: sent by itself, each once.
    await startServer();
    await expect.poll(amounts, { timeout: 15_000 }).toEqual([42_00, 58_00, 64_00]);
    await expect(banner(page)).toBeHidden();
    await page.waitForLoadState('networkidle');
    expect(posts.sort()).toEqual(['/api/inbox/confirm 201', '/api/transactions 201']);
    await expect(row(page, 'E2E COLD ENTRY')).toHaveCount(1);
    expect(app.errors).toEqual([]);
  } finally {
    await app.context.close();
  }
});
