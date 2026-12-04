import assert from 'node:assert/strict';
import { access, readdir, readFile } from 'node:fs/promises';
import test from 'node:test';

const STUDIO_AUDIT = 'https://suedeai.app/seo-audit?for=owner';

test('sends the audit UI to the Studio free audit in one 308 and keeps the API and reference pages', async () => {
  const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
  for (const source of ['/', '/index.html', '/report/:path*', '/audit', '/audit/']) {
    const rule = config.redirects.find((entry) => entry.source === source && !entry.has);
    assert.deepEqual(rule, { source, destination: STUDIO_AUDIT, permanent: true }, source);
  }
  // Those and the old .html alias are the only host-wide redirects, so the API,
  // the check reference, method, notes and privacy pages keep answering 200.
  assert.deepEqual(
    config.redirects.filter((entry) => !entry.has).map((entry) => entry.source),
    ['/', '/index.html', '/report/:path*', '/audit', '/audit/', '/ai-instructions.html'],
  );
  assert.ok(!(config.rewrites ?? []).some((entry) => entry.destination === '/index.html'));

  const sitemap = await readFile(new URL('../sitemap.xml', import.meta.url), 'utf8');
  assert.doesNotMatch(sitemap, /<loc>https:\/\/optimize\.suedeai\.ai\/<\/loc>/);
  assert.doesNotMatch(sitemap, /optimize\.suedeai\.ai\/(audit|report|index\.html)/);
  assert.match(sitemap, /<loc>https:\/\/optimize\.suedeai\.ai\/checks<\/loc>/);

  const server = await readFile(new URL('../server.mjs', import.meta.url), 'utf8');
  assert.ok(server.includes(`const STUDIO_AUDIT_URL = '${STUDIO_AUDIT}';`));
  assert.match(server, /res\.writeHead\(308, \{ location: STUDIO_AUDIT_URL/);
});

test('traces every public asset into the Vercel root function', async () => {
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  const server = await readFile(new URL('../server.mjs', import.meta.url), 'utf8');

  assert.equal(pkg.scripts.dev, 'node server.mjs');
  await access(new URL('../server.mjs', import.meta.url));

  for (const asset of ['styles.css', 'client.js', 'robots.txt', 'llms.txt', 'llms-full.txt', 'sitemap.xml']) {
    const body = await readFile(new URL(`../${asset}`, import.meta.url), 'utf8');
    assert.ok(body.length > 20, `${asset} should be a non-empty production asset`);
    assert.match(server, new RegExp(`new URL\\('\\./${asset.replace('.', '\\.')}\\', import\\.meta\\.url\\)`));
  }

  const ogImage = await readFile(new URL('../og-suede-audit.png', import.meta.url));
  assert.deepEqual(ogImage.subarray(0, 8), Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'));
  assert.equal(ogImage.readUInt32BE(16), 1200);
  assert.equal(ogImage.readUInt32BE(20), 630);
  assert.ok(ogImage.byteLength < 250_000, 'OG image should stay compressed below 250 KB');
  assert.match(server, /new URL\('\.\/og-suede-audit\.png', import\.meta\.url\)/);
  assert.match(server, /\['\/og-suede-audit\.png', \[OG_IMAGE_PNG, 'image\/png'\]\]/);
});

test('serves HEAD requests through the same public routes as GET', async () => {
  const server = await readFile(new URL('../server.mjs', import.meta.url), 'utf8');

  assert.match(server, /req\.method === 'GET' \|\| req\.method === 'HEAD'/);
  assert.match(server, /req\.method === 'HEAD' \? undefined : body/);
});

test('ships the authenticated operator endpoint through Vercel and the local server', async () => {
  const operatorApi = await readFile(new URL('../api/operator-audit.mjs', import.meta.url), 'utf8');
  const server = await readFile(new URL('../server.mjs', import.meta.url), 'utf8');

  assert.match(operatorApi, /handleOperatorAudit/);
  assert.match(server, /\/api\/operator-audit/);
});

test('uses one local 1200x630 social card across every public audit document', async () => {
  const imageUrl = 'https://optimize.suedeai.ai/og-suede-audit.png';

  const checkPages = (await readdir(new URL('../checks/', import.meta.url)))
    .filter((name) => name.endsWith('.html'))
    .map((name) => `checks/${name}`);
  for (const page of ['index.html', 'method.html', 'privacy.html', ...checkPages]) {
    const html = await readFile(new URL(`../${page}`, import.meta.url), 'utf8');

    assert.match(html, new RegExp(`<meta property="og:image" content="${imageUrl.replaceAll('.', '\\.')}">`));
    assert.match(html, /<meta property="og:image:width" content="1200">/);
    assert.match(html, /<meta property="og:image:height" content="630">/);
    assert.match(html, /<meta property="og:image:type" content="image\/png">/);
    // One image, one description of it. The homepage used to call the same file
    // "Approved Suede mark" while the other two called it the logo.
    assert.match(html, /<meta property="og:image:alt" content="Suede logo">/);
    assert.match(html, new RegExp(`<meta name="twitter:image" content="${imageUrl.replaceAll('.', '\\.')}">`));
    // The mark is served from this host. It used to be hotlinked from
    // raw.githubusercontent.com, pinned to a commit SHA.
    assert.match(html, /<link rel="icon" href="\/favicon\.ico" sizes="any">/);
    assert.doesNotMatch(html, /<link rel="icon"[^>]*suede-ai-logo\.png/);
    assert.match(html, /<img src="\/suede-ai-logo\.png" alt="" width="36" height="36">/);
    assert.ok(!html.includes('raw.githubusercontent.com'), `${page} still hotlinks GitHub raw`);
  }
});

test('serves the shared IndexNow key at the site root, body exactly the key', async () => {
  const key = '4c265a375effa42521f5b88bb3c28501';
  const body = await readFile(new URL(`../${key}.txt`, import.meta.url), 'utf8');
  assert.equal(body, key);
  const server = await readFile(new URL('../server.mjs', import.meta.url), 'utf8');
  assert.match(server, new RegExp(`new URL\\('\\./${key}\\.txt', import\\.meta\\.url\\)`));
  assert.ok(server.includes(`['/${key}.txt', [INDEXNOW_KEY_TXT, 'text/plain; charset=utf-8']]`));
});

test('sends the project alias to optimize.suedeai.ai and keeps its API answering', async () => {
  const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
  const alias = 'suede-scan-lemon.vercel.app';
  const rules = config.redirects.filter((entry) => entry.has?.some((h) => h.type === 'host' && h.value === alias));
  assert.deepEqual(rules, [
    { source: '/:path((?!api/).*)', has: [{ type: 'host', value: alias }], destination: 'https://optimize.suedeai.ai/:path', permanent: true },
  ]);
  // The catch-all's own pattern: pages match, /api/* does not.
  const pattern = new RegExp(`^/(${rules[0].source.slice('/:path('.length, -1)})$`);
  for (const path of ['/method', '/checks/crawler-access', '/robots.txt']) {
    assert.match(path, pattern, path);
  }
  for (const path of ['/api/scan', '/api/audit', '/api/operator-audit']) {
    assert.doesNotMatch(path, pattern, path);
  }
  // optimize.suedeai.ai itself carries no host redirect.
  assert.ok(!config.redirects.some((entry) => entry.has?.some((h) => h.value === 'optimize.suedeai.ai')));
});
