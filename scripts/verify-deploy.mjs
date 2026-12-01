import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

export function httpsOrigin(value, name) {
  const url = URL.parse(value ?? '');
  if (!url || url.protocol !== 'https:' || ![url.origin, url.origin + '/'].includes(value)) {
    throw new Error(`${name} must be an HTTPS origin without a path, credentials, query or fragment.`);
  }
  return url.origin;
}

async function retry(check) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await check();
    } catch (error) {
      if (attempt === 6) throw error;
      await delay(5000);
    }
  }
}

function request(url, options = {}) {
  return fetch(url, { redirect: 'error', signal: AbortSignal.timeout(10000), ...options });
}

export async function verifyApi(api, origin) {
  await retry(async () => {
    const url = api + '/api/progress';
    const preflight = await request(url, {
      method: 'OPTIONS',
      headers: { Origin: origin, 'Access-Control-Request-Method': 'PUT', 'Access-Control-Request-Headers': 'authorization,content-type' },
    });
    if (preflight.status !== 204 || preflight.headers.get('access-control-allow-origin') !== origin ||
        !/\bPUT\b/.test(preflight.headers.get('access-control-allow-methods') ?? '') ||
        !/\bauthorization\b/i.test(preflight.headers.get('access-control-allow-headers') ?? '') ||
        !/\bcontent-type\b/i.test(preflight.headers.get('access-control-allow-headers') ?? '')) {
      throw new Error('Worker CORS preflight failed.');
    }
    const unauthorized = await request(url, { headers: { Origin: origin } });
    if (unauthorized.status !== 401 || unauthorized.headers.get('access-control-allow-origin') !== origin ||
        typeof (await unauthorized.json()).error !== 'string') {
      throw new Error('Worker did not return the expected unauthenticated API response.');
    }
    const blocked = await request(url, { headers: { Origin: 'https://jlpt-invalid.example' } });
    if (blocked.status !== 403 || blocked.headers.has('access-control-allow-origin')) {
      throw new Error('Worker did not block a disallowed Origin.');
    }
  });
  console.log('Worker HTTP and CORS checks passed.');
}

async function verifyPage(base, revision, requireNotice) {
  await retry(async () => {
    const root = new URL(base);
    const marker = await request(new URL('release.txt', root), { cache: 'no-store' });
    if (!marker.ok || (await marker.text()).trim() !== revision) throw new Error(`Pages revision mismatch for ${root.pathname}.`);
    const page = await request(root);
    if (!page.ok) throw new Error(`Pages returned ${page.status} for ${root.pathname}.`);
    const html = await page.text();
    const assets = new Set([...html.matchAll(/(?:src|href)=["']((?:\.\/)?(?:assets\/[^"']+|bank-data\.js))["']/g)]
      .map(([, asset]) => asset.replace(/^\.\//, '')));
    if (requireNotice) {
      if (![...assets].some(asset => asset.endsWith('.js'))) throw new Error('Pages entry script was not found.');
      const manifest = await request(new URL('release-assets.txt', root));
      if (!manifest.ok) throw new Error('Pages asset list is unavailable.');
      const entries = (await manifest.text()).trim().split('\n');
      if (!entries.every(asset => /^assets\/[A-Za-z0-9_.-]+$/.test(asset))) throw new Error('Pages asset list is invalid.');
      for (const asset of entries) assets.add(asset);
    }
    for (const asset of assets) {
      if (!(await request(new URL(asset, root))).ok) throw new Error(`Pages asset is unavailable: ${asset}`);
    }
    if (requireNotice && !(await request(new URL('question-bank-notice.txt', root))).ok) {
      throw new Error('Question bank attribution is unavailable.');
    }
  });
  console.log(`Pages checks passed: ${base} (${revision})`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, ...args] = process.argv.slice(2);
  if (command === 'api' && args.length === 2) {
    await verifyApi(httpsOrigin(args[0], 'API URL'), httpsOrigin(args[1], 'PAGE_ORIGIN'));
  } else if (command === 'pages') {
    const vitePreview = args.at(-1) === '--vite-preview';
    if (vitePreview) args.pop();
    const [origin, main, dev] = args;
    if (![2, 3].includes(args.length) || (vitePreview && !dev) || !args.slice(1).every(sha => /^[0-9a-f]{40}$/.test(sha))) {
      throw new Error('Expected the production commit SHA and optionally the dev commit SHA.');
    }
    const base = httpsOrigin(origin, 'PAGE_ORIGIN') + '/jlpt-study/';
    await verifyPage(base, main, true);
    if (dev) await verifyPage(base + 'dev/', dev, vitePreview);
  } else {
    throw new Error('Usage: verify-deploy.mjs api <api-origin> <page-origin> | pages <page-origin> <main-sha> [dev-sha [--vite-preview]]');
  }
}
