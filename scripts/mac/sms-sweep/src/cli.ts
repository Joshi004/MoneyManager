/**
 * `pnpm sms:sweep`: the Mac SMS sweep console (Phase 10b, SPEC §6.7 channel 2, v0.29).
 *
 * Run by hand, whenever the owner chooses. It asks how many days back to scan, reads the received
 * SMS of those days from the Messages database, applies the iPhone Shortcut's filter, shows the
 * counts (and the list, if asked), and after a confirm sends them to the Inbox. The server skips
 * the ones it already has; the rest wait in the Inbox for review. Nothing runs on a schedule.
 *
 * Usage: pnpm sms:sweep [--db <file>] [--config <file>]
 *   --db      the Messages database (default ~/Library/Messages/chat.db); for tests
 *   --config  the settings file (default ~/Library/Application Support/MoneyManager/sms-sweep.json)
 *
 * The terminal app needs Full Disk Access. Guide: docs/setup/mac-sms-sweep.md.
 */
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { createInterface, type Interface } from 'node:readline';
import { parseArgs } from 'node:util';
import { CONFIG_PATH, loadConfig, saveConfig, type SweepConfig } from './config';
import { loadFilter } from './filter';
import {
  forgetToken,
  promptAndSaveSecret,
  readClientId,
  readToken,
  saveClientId,
} from './keychain';
import { canReadMessagesDb, MessagesDbError, readMessages, type ReadResult } from './messages';
import {
  chunk,
  defaultDays,
  formatLocal,
  isLocalServer,
  MAX_DAYS,
  normalizeServerUrl,
  parseDays,
  prepare,
  sendAll,
  sinceMidnight,
  type Candidate,
  type SendOutcome,
  type ServiceToken,
} from './sweep';

const { values: args } = parseArgs({
  options: { db: { type: 'string' }, config: { type: 'string' } },
});
const fromCaller = (p: string) => resolve(process.env.INIT_CWD ?? process.cwd(), p);
const DB_PATH = args.db ? fromCaller(args.db) : `${homedir()}/Library/Messages/chat.db`;
const CONFIG = args.config ? fromCaller(args.config) : CONFIG_PATH;
const GUIDE = 'docs/setup/mac-sms-sweep.md';

const tildify = (p: string) => (p.startsWith(homedir()) ? `~${p.slice(homedir().length)}` : p);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ── The terminal ────────────────────────────────────────────────────────────

/**
 * Line input that keeps every answer: readline drops lines that arrive while no question is
 * waiting, which happens with piped answers. `release` hands the terminal to another program.
 */
class Terminal {
  private rl!: Interface;
  private readonly lines: string[] = [];
  private waiter: ((line: string | null) => void) | null = null;
  private ended = false;
  private suspended = false;
  private readonly tty = Boolean(process.stdin.isTTY);

  constructor() {
    this.open();
  }

  private open() {
    this.rl = createInterface({ input: process.stdin, output: process.stdout, terminal: this.tty });
    this.rl.on('line', (line) => this.push(line));
    this.rl.on('close', () => {
      if (!this.suspended) this.finish();
    });
    this.rl.on('SIGINT', () => {
      process.stdout.write('\n');
      process.exit(130);
    });
  }

  private push(line: string) {
    const waiter = this.waiter;
    this.waiter = null;
    if (waiter) waiter(line);
    else this.lines.push(line);
  }

  private finish() {
    this.ended = true;
    const waiter = this.waiter;
    this.waiter = null;
    waiter?.(null);
  }

  say(text = '') {
    process.stdout.write(`${text}\n`);
  }

  /** The next answer, or null at the end of input (Ctrl+D). */
  async ask(question: string): Promise<string | null> {
    if (this.tty) {
      this.rl.setPrompt(question);
      this.rl.prompt();
    } else {
      process.stdout.write(question);
    }
    const queued = this.lines.shift();
    const answer =
      queued !== undefined
        ? queued
        : this.ended
          ? null
          : await new Promise<string | null>((done) => (this.waiter = done));
    if (!this.tty) process.stdout.write(`${answer ?? ''}\n`); // echo piped answers
    return answer;
  }

  /** y or n; Enter takes the default; null at the end of input. */
  async confirm(question: string, byDefault: boolean): Promise<boolean | null> {
    for (;;) {
      const answer = await this.ask(question);
      if (answer === null) return null;
      const a = answer.trim().toLowerCase();
      if (a === '') return byDefault;
      if (a === 'y' || a === 'yes') return true;
      if (a === 'n' || a === 'no') return false;
      this.say('Type y or n.');
    }
  }

  /** Runs `fn` with the terminal released (normal line mode), e.g. for a hidden prompt. */
  release<T>(fn: () => T): T {
    this.suspended = true;
    this.rl.close();
    try {
      return fn();
    } finally {
      this.suspended = false;
      this.open();
    }
  }

  close() {
    this.suspended = true;
    this.rl.close();
  }
}

// ── Screens ─────────────────────────────────────────────────────────────────

function terminalApp(): string {
  switch (process.env.TERM_PROGRAM) {
    case 'Apple_Terminal':
      return 'Terminal';
    case 'iTerm.app':
      return 'iTerm';
    case 'vscode':
      return 'Cursor (or VS Code)';
    default:
      return 'the terminal app you use';
  }
}

function sayFullDiskAccess(t: Terminal) {
  t.say(`Can't read ${tildify(DB_PATH)}.`);
  t.say(
    `Give Full Disk Access to ${terminalApp()}: System Settings › Privacy & Security › Full Disk Access › +.`,
  );
  t.say(`Then quit and reopen it, and run pnpm sms:sweep again. See ${GUIDE}.`);
}

function daysAgo(iso: string): string {
  const days = defaultDays(iso);
  return days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
}

function header(t: Terminal, config: SweepConfig) {
  const server = config.serverUrl;
  const local = server ? isLocalServer(server) : false;
  const token = readToken();
  const clientId = token?.clientId ?? readClientId();
  const shown = clientId ? `Client ID ${clientId.slice(0, 6)}…` : '';
  const tokenLine = token
    ? `in Keychain (${shown})${local ? '; not needed for local dev' : ''}`
    : clientId
      ? `${shown} only: the secret is missing (choose 2)`
      : local
        ? 'not needed for local dev'
        : 'not set (choose 2)';
  const last = config.lastScan;

  t.say();
  t.say('MoneyManager · Mac SMS sweep');
  t.say(`Server     ${server ?? 'not set (choose 4)'}`);
  t.say(`Token      ${tokenLine}`);
  t.say(
    `Messages   ${tildify(DB_PATH)} ${canReadMessagesDb(DB_PATH) ? '✓ readable' : "✗ can't be read: Full Disk Access (choose 1 for steps)"}`,
  );
  t.say(
    `Last scan  ${
      last
        ? `${formatLocal(Date.parse(last.at))} (${daysAgo(last.at)}), ${plural(last.days, 'day')} back: ${last.added} new, ${last.duplicates} already in the app`
        : 'never'
    }`,
  );
  t.say();
  t.say('  1  Scan for missed bank SMS');
  t.say('  2  Set or replace the service token');
  t.say('  3  Forget the service token');
  t.say('  4  Change the server address');
  t.say('  q  Quit');
}

/** Asks for the app's address and saves it. */
async function chooseServer(t: Terminal, config: SweepConfig): Promise<SweepConfig> {
  t.say(
    "The app's address, e.g. https://money-manager.<subdomain>.workers.dev, or http://localhost:8787 for pnpm dev.",
  );
  const current = config.serverUrl;
  for (;;) {
    const answer = await t.ask(
      current ? `Server address [${current}]: ` : 'Server address (empty to cancel): ',
    );
    if (answer === null || answer.trim() === '') {
      if (!current) t.say('Not set.');
      return config;
    }
    const serverUrl = normalizeServerUrl(answer);
    if (!serverUrl) {
      t.say('Use an https:// address, or http://localhost:8787 for local dev.');
      continue;
    }
    const next = { ...config, serverUrl };
    saveConfig(next, CONFIG);
    t.say(`Saved: ${serverUrl}`);
    return next;
  }
}

/** Stores the service token in the Keychain. True when both parts were saved. */
async function setToken(t: Terminal): Promise<boolean> {
  t.say(
    `The Cloudflare Access service token: its Client ID and Client Secret are in your password manager (${GUIDE}).`,
  );
  const answer = await t.ask('Client ID (ends in .access; empty to cancel): ');
  const clientId = answer?.trim() ?? '';
  if (!clientId) {
    t.say('Not changed.');
    return false;
  }
  if (/\s/.test(clientId)) {
    t.say('A Client ID has no spaces. Not changed.');
    return false;
  }
  if (!clientId.endsWith('.access')) t.say('Note: Cloudflare Client IDs usually end in ".access".');
  if (!saveClientId(clientId)) {
    t.say("The Keychain didn't save the Client ID. Not changed.");
    return false;
  }
  t.say(
    'Now the Client Secret. macOS asks for it twice and shows nothing while you type or paste.',
  );
  const saved = t.release(() => promptAndSaveSecret());
  t.say(
    saved
      ? 'Saved in your login Keychain (money-manager-inbox).'
      : "The secret wasn't saved (both entries must match). Choose 2 to try again.",
  );
  return saved;
}

async function forget(t: Terminal) {
  const sure = await t.confirm('Remove the service token from the Keychain? [y/N] ', false);
  if (!sure) return;
  t.say(forgetToken() ? 'Removed.' : 'There was no token in the Keychain.');
}

function sayList(t: Terminal, candidates: readonly Candidate[]) {
  const width = process.stdout.columns ?? 100;
  for (const { message } of candidates) {
    const start = `  ${formatLocal(message.ms).padEnd(12)}  ${(message.sender || '?').padEnd(12)}  `;
    const text = message.text.replace(/\s+/g, ' ');
    const room = Math.max(width - start.length - 1, 20);
    t.say(start + (text.length > room ? `${text.slice(0, room - 1)}…` : text));
  }
}

function sayStopped(t: Terminal, outcome: SendOutcome, local: boolean) {
  const error = outcome.error;
  if (!error) return;
  t.say(`Stopped: ${error.message}.`);
  if (outcome.sentBatches > 0) {
    t.say(
      `Before it stopped: ${outcome.added} new, ${outcome.duplicates} already in the app. Scanning again is safe.`,
    );
  }
  if (error.kind === 'token') t.say('Choose 2 to set or replace the service token.');
  if (error.kind === 'refused' && /not allowed/i.test(error.message)) {
    t.say(
      "The Worker's INBOX_CLIENT_ID doesn't match this Client ID. Set it again: pnpm wrangler secret put INBOX_CLIENT_ID",
    );
  }
  if (error.kind === 'network') {
    t.say(
      local ? 'Is pnpm dev running?' : 'Check the address (choose 4) and the internet connection.',
    );
  }
  if (error.kind === 'invalid' || error.kind === 'server') {
    t.say("The Worker's log may say more: pnpm logs");
  }
}

/** Scan, show, confirm, send. Returns the settings with the last scan recorded. */
async function scan(t: Terminal, start: SweepConfig): Promise<SweepConfig> {
  let config = start;
  if (!config.serverUrl) config = await chooseServer(t, config);
  const serverUrl = config.serverUrl;
  if (!serverUrl) return config;
  const local = isLocalServer(serverUrl);

  let token: ServiceToken | null = null;
  if (!local) {
    token = readToken();
    if (!token) {
      t.say('The app accepts messages only with the service token. Set it first.');
      if (!(await setToken(t))) return config;
      token = readToken();
      if (!token) return config;
    }
  }
  if (!canReadMessagesDb(DB_PATH)) {
    sayFullDiskAccess(t);
    return config;
  }

  const suggested = defaultDays(config.lastScan?.at);
  let days: number | null = null;
  while (days === null) {
    const answer = await t.ask(`How many days back? (0 = today only) [${suggested}] `);
    if (answer === null) return config;
    days = parseDays(answer, suggested);
    if (days === null) t.say(`Type a whole number of days, from 0 to ${MAX_DAYS}.`);
  }

  const since = sinceMidnight(days);
  t.say(`Scanning since ${formatLocal(since.getTime(), true)} …`);
  let read: ReadResult;
  try {
    read = readMessages(DB_PATH, since.getTime());
  } catch (err) {
    if (!(err instanceof MessagesDbError)) throw err;
    sayFullDiskAccess(t);
    return config;
  }
  const prepared = prepare(read.messages, loadFilter());
  const count = prepared.toSend.length;
  t.say(
    `  ${read.messages.length} received SMS → ${count} pass the filter ` +
      `(${prepared.filteredOut} without a money word, or a one-time code, future debit or mandate)`,
  );
  const leftOut = [
    read.inGroups ? `${read.inGroups} in group chats` : '',
    read.withoutText ? `${read.withoutText} without text` : '',
  ].filter(Boolean);
  if (leftOut.length) t.say(`  Left out: ${leftOut.join(', ')}`);
  for (const { message, reason } of prepared.skipped) {
    t.say(`  Skipped ${formatLocal(message.ms)} ${message.sender || '?'}: ${reason}`);
  }
  if (read.messages.length === 0) {
    t.say(
      `  No SMS reached this Mac in these days. Is Text Message Forwarding (or Messages in iCloud) on? See ${GUIDE}.`,
    );
  }

  const record = (sent: number, added: number, duplicates: number): SweepConfig => {
    const next: SweepConfig = {
      ...config,
      lastScan: { at: new Date().toISOString(), days: days ?? 0, sent, added, duplicates },
    };
    saveConfig(next, CONFIG);
    return next;
  };

  if (count === 0) {
    t.say('Nothing to send.');
    return record(0, 0, 0);
  }
  const list = await t.confirm('List them? [y/N] ', false);
  if (list === null) return config;
  if (list) sayList(t, prepared.toSend);
  const send = await t.confirm(
    `Send ${plural(count, 'message')} to the Inbox at ${new URL(serverUrl).host}? [Y/n] `,
    true,
  );
  if (!send) {
    t.say('Nothing sent.');
    return config;
  }

  const batches = chunk(prepared.toSend.map((c) => c.payload));
  const outcome = await sendAll(
    serverUrl,
    token,
    batches,
    fetch,
    batches.length > 1 ? (done, total) => t.say(`  batch ${done} of ${total} sent`) : undefined,
  );
  if (outcome.error) {
    sayStopped(t, outcome, local);
    return config;
  }
  t.say(`Sent: ${outcome.added} new, ${outcome.duplicates} already in the app.`);
  if (outcome.added > 0) t.say(`Review them in the Inbox: ${serverUrl}/inbox`);
  return record(count, outcome.added, outcome.duplicates);
}

// ── Main ────────────────────────────────────────────────────────────────────

async function main() {
  if (process.platform !== 'darwin') {
    console.error(
      "The SMS sweep reads the Mac's Messages database and Keychain: run it on the Mac.",
    );
    process.exit(1);
  }
  const t = new Terminal();
  let config = loadConfig(CONFIG);
  try {
    if (!config.serverUrl) {
      t.say('MoneyManager · Mac SMS sweep: first run.');
      config = await chooseServer(t, config);
    }
    for (;;) {
      header(t, config);
      const answer = await t.ask('Choose [1]: ');
      if (answer === null) break;
      const choice = answer.trim().toLowerCase() || '1';
      if (choice === 'q' || choice === 'quit' || choice === 'exit') break;
      if (choice === '1') config = await scan(t, config);
      else if (choice === '2') await setToken(t);
      else if (choice === '3') await forget(t);
      else if (choice === '4') config = await chooseServer(t, config);
      else t.say('Choose 1, 2, 3, 4 or q.');
    }
  } finally {
    t.close();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
