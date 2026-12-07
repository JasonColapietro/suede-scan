import assert from 'node:assert/strict';
import { access, readdir, readFile } from 'node:fs/promises';
import test from 'node:test';

test('keeps the canonical audit intent on the root URL', async () => {
  const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
  const optimize = config.redirects.filter((entry) => entry.has?.some((h) => h.type === 'host' && h.value === 'optimize.suedeai.ai'));
  for (const source of ['/', '/audit', '/audit/']) {
    const rule = optimize.find((entry) => entry.source === source);
    assert.equal(rule?.destination, 'https://suedeai.agency/audit', source);
    assert.equal(rule.statusCode, 301, source);
  }

  const sitemap = await readFile(new URL('../sitemap.xml', import.meta.url), 'utf8');
  assert.match(sitemap, /<loc>https:\/\/optimize\.suedeai\.ai\/<\/loc>/);
  assert.doesNotMatch(sitemap, /optimize\.suedeai\.ai\/audit/);
});

test('traces every public asset into the Vercel root function', async () => {
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  const server = await readFile(new URL('../server.mjs', import.meta.url), 'utf8');

  assert.equal(pkg.scripts.dev, 'node server.mjs');
  await access(new URL('../server.mjs', import.meta.url));

  for (const asset of ['index.html', 'styles.css', 'client.js', 'robots.txt', 'llms.txt', 'llms-full.txt', 'sitemap.xml']) {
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

const A = 'https://suedeai.agency';
const OLD_TO_NEW = [
  ['/', '/audit'], ['/audit', '/audit'], ['/audit/', '/audit'],
  ['/report/:domain', '/audit/report/:domain'],
  ['/method', '/audit/method'], ['/checks', '/audit/checks'],
  ['/checks/page-access', '/audit/checks/page-access'],
  ['/checks/crawler-access', '/audit/checks/crawler-access'],
  ['/checks/discovery-files', '/audit/checks/discovery-files'],
  ['/checks/structured-data', '/audit/checks/structured-data'],
  ['/checks/metadata', '/audit/checks/metadata'],
  ['/checks/content-structure', '/audit/checks/content-structure'],
  ['/checks/retrieval-chunks', '/audit/checks/retrieval-chunks'],
  ['/notes', '/field-notes'],
  ['/notes/what-an-ai-readiness-score-measures', '/field-notes/what-an-ai-readiness-score-measures'],
  ['/notes/five-website-fixes-west-palm-beach-jupiter', '/field-notes/five-website-fixes-west-palm-beach-jupiter'],
  ['/notes/manifest-palm-beach-county-ai-deployment-ranking', '/field-notes/manifest-palm-beach-county-ai-deployment-ranking'],
  ['/notes/readiness-report-fixes-palm-beach-gardens-dental-law', '/field-notes/readiness-report-fixes-palm-beach-gardens-dental-law'],
  ['/notes/structured-data-answer-engines-use-vs-ignore', '/field-notes/structured-data-answer-engines-use-vs-ignore'],
  ['/privacy', '/audit/privacy'],
  ['/ai-instructions', '/audit/ai-instructions'],
  ['/ai-instructions.html', '/audit/ai-instructions'],
  ['/llms.txt', '/llms.txt'], ['/llms-full.txt', '/llms.txt'], ['/sitemap.xml', '/sitemap.xml'],
];

test('301s every old optimize URL once to its agency page and keeps the API answering', async () => {
  const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
  for (const host of ['optimize.suedeai.ai', 'suede-scan-lemon.vercel.app']) {
    const rules = config.redirects.filter((entry) => entry.has?.some((h) => h.type === 'host' && h.value === host));
    // Every rule is host-scoped, a real 301 (not 308), and lands on suedeai.agency.
    for (const rule of rules) {
      assert.deepEqual(rule.has, [{ type: 'host', value: host }]);
      assert.equal(rule.statusCode, 301, rule.source);
      assert.equal(rule.permanent, undefined, rule.source);
      assert.ok(rule.destination.startsWith(`${A}/`), rule.source);
      assert.ok(!rule.destination.includes('optimize.suedeai.ai'), rule.source);
    }
    // One decision per old URL, in map order, with the catch-all last.
    assert.deepEqual(
      rules.slice(0, -1).map((r) => [r.source, r.destination]),
      OLD_TO_NEW.map(([from, to]) => [from, A + to]),
      host,
    );
    const catchAll = rules.at(-1);
    assert.equal(catchAll.destination, `${A}/audit`);
    const pattern = new RegExp(`^/(${catchAll.source.slice('/:path('.length, -1)})$`);
    for (const path of ['/old-page', '/checks/unknown', '/some/deep/path.html']) {
      assert.match(path, pattern, path);
    }
    for (const path of ['/api/scan', '/api/audit', '/api/operator-audit', '/api', '/api/']) {
      assert.doesNotMatch(path, pattern, path);
    }
    // Pages that have a mapped rule never fall to the catch-all by accident
    // and no rule sends anything to the agency home page.
    assert.ok(!rules.some((r) => r.destination === `${A}/`));
  }
  // optimize keeps robots.txt so crawlers can follow the 301s.
  const optimizeCatchAll = config.redirects.filter((e) => e.has?.[0]?.value === 'optimize.suedeai.ai').at(-1);
  const optimizePattern = new RegExp(`^/(${optimizeCatchAll.source.slice('/:path('.length, -1)})$`);
  assert.doesNotMatch('/robots.txt', optimizePattern);
  // The only hostless rule is the legacy .html fold, after every host rule, so it never preempts the map.
  const hostless = config.redirects.filter((entry) => !entry.has);
  assert.deepEqual(hostless.map((e) => e.source), ['/ai-instructions.html']);
  assert.equal(config.redirects.at(-1), hostless[0]);
});
