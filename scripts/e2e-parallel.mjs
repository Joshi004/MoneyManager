/**
 * The full end-to-end suite in independent groups, each with its own ports, servers and fresh
 * database, at the same time: `pnpm test:e2e:parallel` (or only some: `… lists pages`). Inside a
 * group the files run in order.
 * Every spec must be in exactly one group; a new one that isn't stops the run.
 */
import { spawn } from 'node:child_process';
import {
  createWriteStream,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';

const GROUPS = {
  // The owner's first steps and the specs that use those accounts; Stats imports its own history.
  basics: ['01', '02', '03', '04', '05', '06', '08', '10'],
  // One story: last month's close, the history import, the portfolio and their month-end prices.
  months: ['07', '09', '11', '12', '13', '14', '15', '16', '29', '30', '31'],
  // Each of these sets up its own data. Keep the groups about equally long.
  pages: ['17', '18', '19', '20', '21', '22', '23', '24', '25'],
  lists: ['26', '27', '28', '32', '33', '34'],
  offline: ['37'],
  sync: ['38', '39', '40'],
  imports: ['35', '36', '41'],
  // Phase 15: a balance per person or company.
  owed: ['42', '43', '44'],
};

const specs = readdirSync('e2e').filter((name) => name.endsWith('.spec.ts'));
const listed = Object.values(GROUPS).flat();
const problems = [
  ...specs.filter((name) => listed.filter((n) => name.startsWith(`${n}-`)).length !== 1),
  ...listed.filter((n) => !specs.some((name) => name.startsWith(`${n}-`))),
];
if (problems.length > 0) {
  console.error(`Put each spec in one group of scripts/e2e-parallel.mjs: ${problems.join(', ')}`);
  process.exit(1);
}

mkdirSync('test-results/logs', { recursive: true });

// The ports are fixed, so a second run waits for the first. A lock left by a killed run is taken over.
const LOCK = 'test-results/e2e.lock';
const holder = () => {
  try {
    const pid = Number(readFileSync(LOCK, 'utf8'));
    process.kill(pid, 0);
    return pid;
  } catch {
    return null;
  }
};
for (let told = false; ; await new Promise((r) => setTimeout(r, 1000))) {
  try {
    writeFileSync(LOCK, String(process.pid), { flag: 'wx' });
    break;
  } catch {
    const pid = holder();
    if (pid === null) rmSync(LOCK, { force: true });
    else if (!told) console.log(`Another end-to-end run is going (process ${pid}); waiting…`);
    told ||= pid !== null;
  }
}
process.on('exit', () => rmSync(LOCK, { force: true }));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(1));

/** Up once its API answers: wrangler picks some ports itself, and two starting together can clash. */
async function untilUp(port, isOver) {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline && !isOver()) {
    if (
      await fetch(`http://localhost:${port}/api/health`).then(
        () => true,
        () => false,
      )
    )
      return;
    await new Promise((r) => setTimeout(r, 250));
  }
}
const started = Date.now();
const only = process.argv.slice(2);
if (only.some((name) => !(name in GROUPS))) {
  console.error(`Groups: ${Object.keys(GROUPS).join(', ')}`);
  process.exit(1);
}

const runs = [];
for (const [i, [group, numbers]] of Object.entries(GROUPS).entries()) {
  if (only.length > 0 && !only.includes(group)) continue;
  const port = 8801 + i;
  let over = false;
  runs.push(run(group, numbers, port, 5201 + i).finally(() => (over = true)));
  await untilUp(port, () => over);
}
const results = await Promise.all(runs);
console.log('Logs: test-results/logs/<group>.log');
process.exitCode = results.every((code) => code === 0) ? 0 : 1;

function run(group, numbers, apiPort, webPort) {
  return new Promise((resolve) => {
    const files = specs.filter((name) => numbers.some((n) => name.startsWith(`${n}-`)));
    const child = spawn(
      'pnpm',
      ['exec', 'playwright', 'test', ...files.map((name) => `e2e/${name}`)],
      {
        env: {
          ...process.env,
          E2E_GROUP: group,
          E2E_API_PORT: String(apiPort),
          E2E_WEB_PORT: String(webPort),
          E2E_STATE: `e2e-state-${group}`,
        },
      },
    );
    let text = '';
    const log = createWriteStream(`test-results/logs/${group}.log`);
    for (const stream of [child.stdout, child.stderr]) {
      stream.on('data', (chunk) => {
        text += chunk;
        log.write(chunk);
      });
    }
    child.on('close', (code) => {
      log.end();
      const seconds = Math.round((Date.now() - started) / 1000);
      const summary = text.match(/^ +\d+ (passed|failed|flaky|skipped|did not run).*$/gm) ?? [];
      console.log(`${group}: exit ${code}, ${seconds} s,${summary.join(' ·')}`);
      for (const line of new Set(text.match(/^ +✘.*$/gm) ?? [])) console.log(line);
      resolve(code ?? 1);
    });
  });
}
