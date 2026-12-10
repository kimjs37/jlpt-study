import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { httpsOrigin, verifyApi } from './verify-deploy.mjs';

const args = process.argv.slice(2);
if (args.length && (args.length !== 1 || args[0] !== '--dry-run')) throw new Error('Expected only --dry-run.');
const dryRun = args.length === 1;
const backendDir = fileURLToPath(new URL('../BE/', import.meta.url));
const env = process.env;
function setting(name, pattern) {
  const value = env[name] ?? '';
  if (!pattern.test(value)) throw new Error(`Missing or invalid ${name}.`);
  return value;
}

const account = setting('CLOUDFLARE_ACCOUNT_ID', /^[a-f0-9]{32}$/);
const database = setting('D1_DATABASE_ID', /^(?!00000000-0000-0000-0000-000000000000$)[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
const databaseName = setting('D1_DATABASE_NAME', /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,62}$/);
const worker = setting('WORKER_NAME', /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/);
const origin = httpsOrigin(env.PAGE_ORIGIN, 'PAGE_ORIGIN');
const target = env.JLPT_DEPLOY_TARGET ?? 'production';
if (target !== 'production' && target !== 'development') throw new Error('Invalid JLPT_DEPLOY_TARGET.');
const development = target === 'development';
const apiSetting = development ? 'JLPT_PREVIEW_API_URL' : 'JLPT_PRODUCTION_API_URL';
const api = httpsOrigin(env[apiSetting], apiSetting);
if (development) {
  const productionApi = httpsOrigin(env.JLPT_PROTECTED_API_URL, 'JLPT_PROTECTED_API_URL');
  const productionDatabase = setting('JLPT_PROTECTED_D1_ID', /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
  const productionWorker = new URL(productionApi).hostname.split('.')[0];
  if (api === productionApi || worker === productionWorker || database === productionDatabase) {
    throw new Error('Development must use a Worker and D1 database separate from production.');
  }
}
const token = env.CLOUDFLARE_API_TOKEN;
if (!dryRun && !token?.trim()) throw new Error('Missing CLOUDFLARE_API_TOKEN.');

const template = readFileSync(join(backendDir, 'wrangler.toml'), 'utf8');
function configure(key, value, source) {
  const field = new RegExp(`^${key} = "[^"]*"$`, 'gm');
  if ([...source.matchAll(field)].length !== 1) throw new Error(`Expected one ${key} in wrangler.toml.`);
  return source.replace(field, () => `${key} = ${JSON.stringify(value)}`);
}

const configured = Object.entries({ name: worker, database_id: database, database_name: databaseName, PAGE_ORIGIN: origin })
  .reduce((config, [key, value]) => configure(key, value, config), template);
const cfg = join(backendDir, `wrangler.deploy-${process.pid}.toml`);
const temp = mkdtempSync(join(tmpdir(), 'jlpt-deploy-'));

function wrangler(commands, capture = false) {
  try {
    return execFileSync(join(backendDir, 'node_modules/.bin/wrangler'), [...commands, '--config', cfg], {
      cwd: backendDir,
      env: { ...env, CI: 'true', WRANGLER_SEND_METRICS: 'false', WRANGLER_LOG_PATH: join(temp, 'wrangler.log') },
      encoding: 'utf8',
      stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    });
  } catch (error) {
    throw new Error(`Wrangler ${commands.slice(0, 3).join(' ')} failed (exit ${error.status ?? 'unknown'}).`);
  }
}

async function cloudflare(path) {
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(15000),
  });
  const result = await response.json();
  if (!response.ok || !result.success) throw new Error(`Could not verify Cloudflare resource: ${path} (HTTP ${response.status}).`);
  return result.result;
}

async function workerDatabase(name) {
  const { bindings } = await cloudflare(`workers/scripts/${name}/settings`);
  const binding = bindings?.find(item => item.type === 'd1' && item.name === 'DB');
  const id = binding?.database_id ?? binding?.id;
  if (!id) throw new Error(`Could not verify the DB binding for Worker ${name}.`);
  return id;
}

function query(location, sql) {
  const result = JSON.parse(wrangler([
    'd1', 'execute', 'DB', ...location, '--json', '--command',
    sql,
  ], true));
  if (result.length !== 1 || !result[0].success || !Array.isArray(result[0].results)) throw new Error('Unable to read the D1 schema.');
  return result[0].results;
}

function schema(location) {
  const rows = query(location, "SELECT type, name, sql FROM sqlite_schema WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' AND name <> 'd1_migrations'");
  return new Map(rows.map(({ type, name, sql }) => [name, {
    type, sql: sql.toLowerCase().replace(/\bif\s+not\s+exists\b/g, '').replace(/[\s"`]/g, '').replace(/;$/, ''),
  }]));
}

function checkSchema(expected, actual, requireAll) {
  for (const [name, definition] of expected) {
    const table = actual.get(name);
    if ((!table && requireAll) || (table && (table.type !== definition.type || table.sql !== definition.sql))) {
      throw new Error(`D1 schema mismatch for ${name}; review the database before continuing.`);
    }
  }
}

// Rebuild exactly the migration prefix recorded by D1 before comparing schemas.
function checkBeforeMigration(location, expected) {
  const actual = schema(location);
  const hasHistory = query(location, "SELECT name FROM sqlite_schema WHERE type = 'table' AND name = 'd1_migrations'").length;
  const applied = hasHistory ? query(location, 'SELECT name FROM d1_migrations ORDER BY id').map(row => row.name) : [];
  const directory = join(backendDir, 'migrations');
  const files = readdirSync(directory).filter(name => name.endsWith('.sql')).sort();
  if (applied.some((name, index) => name !== files[index])) throw new Error('Unexpected D1 migration history.');
  if (files.length === applied.length) {
    checkSchema(expected, actual, true);
    return;
  }
  const baseline = ['--local', '--persist-to', join(temp, 'baseline')];
  for (const name of applied) {
    wrangler(['d1', 'execute', 'DB', ...baseline, '--file', join(directory, name)], true);
  }
  const prior = schema(baseline);
  checkSchema(prior, actual, true);
  // Also check any existing objects introduced by pending migrations.
  checkSchema(new Map([...expected].filter(([name]) => !prior.has(name))), actual, false);
}

try {
  writeFileSync(cfg, `account_id = "${account}"\nworkers_dev = true\n${configured}`, { flag: 'wx' });
  wrangler(['deploy', '--dry-run', '--outdir', join(temp, 'bundle')]);
  const local = ['--local', '--persist-to', join(temp, 'd1')];
  wrangler(['d1', 'migrations', 'apply', 'DB', ...local]);
  const expected = schema(local);
  if (!expected.has('account_study_progress') || !expected.has('account_study_daily')) {
    throw new Error('Expected account progress and daily study schema was not generated.');
  }
  if (!expected.has('suggestions') || !expected.has('suggestion_image_chunks')) {
    throw new Error('Expected suggestion and attachment schema was not generated.');
  }
  if (!dryRun) {
    const remote = await cloudflare(`d1/database/${database}`);
    if (remote.uuid !== database || remote.name !== databaseName) throw new Error('Configured D1 ID and name differ from the account resource.');
    const { subdomain } = await cloudflare('workers/subdomain');
    if (!subdomain || api !== `https://${worker}.${subdomain}.workers.dev`) {
      throw new Error(`${apiSetting} does not match the configured account and Worker name.`);
    }
    if (development && await workerDatabase(worker) !== database) {
      throw new Error('The existing development Worker is bound to a different D1 database.');
    }
    checkBeforeMigration(['--remote'], expected);
    const { bookmark } = JSON.parse(wrangler(['d1', 'time-travel', 'info', 'DB', '--json'], true));
    if (!bookmark) throw new Error('D1 Time Travel did not return a recovery bookmark.');
    console.log(`D1 recovery bookmark before migrations: ${bookmark}`);
    wrangler(['d1', 'migrations', 'apply', 'DB', '--remote']);
    checkSchema(expected, schema(['--remote']), true);
    wrangler(['deploy']);
    if (await workerDatabase(worker) !== database) throw new Error('The deployed Worker has an unexpected D1 binding.');
    await verifyApi(api, origin);
  }
} finally {
  rmSync(cfg, { force: true });
  rmSync(temp, { force: true, recursive: true });
}
