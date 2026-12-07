import { spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const [number, branch = 'main', ...rest] = process.argv.slice(2);
if (rest.length || !/^[1-9]\d*$/.test(number ?? '') || !['main', 'dev'].includes(branch)) {
  throw new Error('Usage: npm run release -- <pull-request-number> [main|dev]');
}

const repo = 'KimJaeGeun/jlpt-study';
const gh = process.env.GH_EXECUTABLE || 'gh';
const checkName = 'Release checks';
const site = 'https://kimjaegeun.github.io/jlpt-study/' + (branch === 'dev' ? 'dev/' : '');

function call(args, stdio = 'pipe') {
  const result = spawnSync(gh, args, { encoding: 'utf8', stdio });
  if (result.error) throw result.error;
  return result;
}

function run(args, stdio = 'pipe') {
  const result = call(args, stdio);
  if (result.status !== 0) throw new Error(result.stderr?.trim() || `GitHub CLI failed: gh ${args.join(' ')}.`);
  return result.stdout;
}

function pullRequest() {
  return JSON.parse(run(['pr', 'view', number, '--repo', repo, '--json',
    'baseRefName,headRefOid,isCrossRepository,isDraft,mergeCommit,mergeStateStatus,state,url']));
}

function checks() {
  const result = call(['pr', 'checks', number, '--repo', repo, '--json', 'bucket,link,name,state,workflow']);
  if (result.stdout?.trim()) return JSON.parse(result.stdout);
  if (/no checks (?:reported|found)/i.test(result.stderr ?? '')) return [];
  throw new Error(result.stderr?.trim() || 'Could not read PR checks.');
}

async function waitFor(message, check) {
  const deadline = Date.now() + 10 * 60 * 1000;
  while (Date.now() < deadline) {
    const value = check();
    if (value) return value;
    await delay(5000);
  }
  throw new Error(message);
}

async function updateBehindBranch(pr) {
  console.log(`Updating the PR against ${branch}: ${pr.url}`);
  run(['api', '--method', 'PUT', `repos/${repo}/pulls/${number}/update-branch`, '-f', `expected_head_sha=${pr.headRefOid}`]);
  return waitFor(`Timed out updating the PR: ${pr.url}`, () => {
    const updated = pullRequest();
    if (updated.state !== 'OPEN' || updated.baseRefName !== branch) throw new Error(`The PR changed: ${pr.url}`);
    if (updated.headRefOid === pr.headRefOid) return false;
    const { parents } = JSON.parse(run(['api', `repos/${repo}/commits/${updated.headRefOid}`]));
    if (parents.length !== 2 || parents[0].sha !== pr.headRefOid) throw new Error(`Unexpected new PR commit: ${pr.url}`);
    return updated;
  });
}

let initial = pullRequest();
if (initial.baseRefName !== branch || initial.isCrossRepository || initial.isDraft) {
  throw new Error(`Expected a non-draft PR from this repository into ${branch}: ${initial.url}`);
}
if (!['OPEN', 'MERGED'].includes(initial.state)) throw new Error(`PR is closed: ${initial.url}`);

for (let updates = 0; initial.state === 'OPEN'; ) {
  console.log(`Waiting for ${checkName}: ${initial.url}`);
  const result = await waitFor(`Timed out waiting for ${checkName}: ${initial.url}/checks`, () => {
    const current = pullRequest();
    if (current.state === 'MERGED') return 'merged';
    if (current.state !== 'OPEN' || current.headRefOid !== initial.headRefOid || current.baseRefName !== branch) {
      throw new Error(`The PR changed while checks were running: ${initial.url}`);
    }
    if (current.mergeStateStatus === 'DIRTY') throw new Error(`Merge conflict: ${initial.url}`);
    if (current.mergeStateStatus === 'BEHIND') return 'behind';
    const check = checks().find(item => item.name === checkName && item.workflow === 'Validate release PR');
    if (!check || check.bucket === 'pending') return false;
    if (check.state !== 'SUCCESS') throw new Error(`${checkName} ended with ${check.state}: ${check.link}`);
    return 'ready';
  });
  if (result === 'behind' || (result === 'ready' && pullRequest().mergeStateStatus === 'BEHIND')) {
    if (++updates > 2) throw new Error(`${branch} keeps changing; rerun for ${initial.url}`);
    initial = await updateBehindBranch(initial);
    continue;
  }
  if (result === 'ready' && pullRequest().state !== 'MERGED') {
    run(['pr', 'merge', number, '--repo', repo, '--squash', '--match-head-commit', initial.headRefOid], 'inherit');
  }
  break;
}

const merged = pullRequest();
if (merged.state !== 'MERGED' || merged.baseRefName !== branch || merged.headRefOid !== initial.headRefOid || !merged.mergeCommit?.oid) {
  throw new Error(`Could not verify the merged commit: ${initial.url}`);
}
const commit = merged.mergeCommit.oid;
console.log(`Merged ${commit}. Waiting for deployment.`);
const deployment = await waitFor(`No deployment found for ${commit}: https://github.com/${repo}/actions`, () => {
  const result = JSON.parse(run(['run', 'list', '--repo', repo, '--workflow', 'pages.yml', '--branch', branch,
    '--event', 'push', '--commit', commit, '--limit', '1', '--json', 'databaseId,url']));
  return result[0];
});
console.log(`Deployment: ${deployment.url}`);
run(['run', 'watch', String(deployment.databaseId), '--repo', repo, '--interval', '8', '--exit-status'], 'inherit');

const marker = await fetch(new URL(`release.txt?commit=${commit}`, site), {
  signal: AbortSignal.timeout(10000), cache: 'no-store',
});
const published = marker.ok ? (await marker.text()).trim() : '';
if (published !== commit) {
  if (!/^[a-f0-9]{40}$/.test(published)) throw new Error(`Invalid published commit marker: ${site}`);
  const comparison = JSON.parse(run(['api', `repos/${repo}/compare/${commit}...${published}`, '--jq', '.status | tojson']));
  if (comparison !== 'ahead') throw new Error(`Published commit ${published} does not contain ${commit}: ${site}`);
}
console.log(`Verified ${published} on ${site}`);
