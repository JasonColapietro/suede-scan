// Local server and Vercel root entrypoint.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { runTier } from './lib/engine.mjs';
import { handleOperatorAudit, handleTier } from './lib/handler.mjs';

const PORT = process.env.PORT || 3400;
const STUDIO_AUDIT_URL = 'https://suedeai.app/seo-audit?for=owner';
const STUDIO_AUDIT_PATHS = new Set(['/', '/index.html', '/audit', '/audit/']);
const [STYLES_CSS, CLIENT_JS, THEME_TOGGLE_JS, ROBOTS_TXT, LLMS_TXT, LLMS_FULL_TXT, SITEMAP_XML, METHOD_HTML, PRIVACY_HTML, OG_IMAGE_PNG, LOGO_PNG, FAVICON_ICO, AI_INSTRUCTIONS_HTML, INDEXNOW_KEY_TXT] = await Promise.all([
  readFile(new URL('./styles.css', import.meta.url)),
  readFile(new URL('./client.js', import.meta.url)),
  readFile(new URL('./theme-toggle.js', import.meta.url)),
  readFile(new URL('./robots.txt', import.meta.url)),
  readFile(new URL('./llms.txt', import.meta.url)),
  readFile(new URL('./llms-full.txt', import.meta.url)),
  readFile(new URL('./sitemap.xml', import.meta.url)),
  readFile(new URL('./method.html', import.meta.url)),
  readFile(new URL('./privacy.html', import.meta.url)),
  readFile(new URL('./og-suede-audit.png', import.meta.url)),
  readFile(new URL('./suede-ai-logo.png', import.meta.url)),
  readFile(new URL('./favicon.ico', import.meta.url)),
  readFile(new URL('./ai-instructions.html', import.meta.url)),
  // IndexNow key shared across the Suede estate. The body must equal the key.
  readFile(new URL('./4c265a375effa42521f5b88bb3c28501.txt', import.meta.url)),
]);
// Check reference pages. Each file is read through a literal URL so Vercel
// traces it into the function bundle. Unknown /checks/<slug> paths fall
// through to the 404 below.
const CHECK_PAGES = await Promise.all([
  ['/checks', readFile(new URL('./checks/index.html', import.meta.url))],
  ['/checks/page-access', readFile(new URL('./checks/page-access.html', import.meta.url))],
  ['/checks/crawler-access', readFile(new URL('./checks/crawler-access.html', import.meta.url))],
  ['/checks/discovery-files', readFile(new URL('./checks/discovery-files.html', import.meta.url))],
  ['/checks/structured-data', readFile(new URL('./checks/structured-data.html', import.meta.url))],
  ['/checks/metadata', readFile(new URL('./checks/metadata.html', import.meta.url))],
  ['/checks/content-structure', readFile(new URL('./checks/content-structure.html', import.meta.url))],
  ['/checks/retrieval-chunks', readFile(new URL('./checks/retrieval-chunks.html', import.meta.url))],
].map(async ([route, body]) => [route, await body]));
// Notes: articles from Suede, read through literal URLs like the check pages.
const NOTE_PAGES = await Promise.all([
  ['/notes', readFile(new URL('./notes/index.html', import.meta.url))],
  ['/notes/what-an-ai-readiness-score-measures', readFile(new URL('./notes/what-an-ai-readiness-score-measures.html', import.meta.url))],
  ['/notes/five-website-fixes-west-palm-beach-jupiter', readFile(new URL('./notes/five-website-fixes-west-palm-beach-jupiter.html', import.meta.url))],
  ['/notes/manifest-palm-beach-county-ai-deployment-ranking', readFile(new URL('./notes/manifest-palm-beach-county-ai-deployment-ranking.html', import.meta.url))],
  ['/notes/readiness-report-fixes-palm-beach-gardens-dental-law', readFile(new URL('./notes/readiness-report-fixes-palm-beach-gardens-dental-law.html', import.meta.url))],
  ['/notes/structured-data-answer-engines-use-vs-ignore', readFile(new URL('./notes/structured-data-answer-engines-use-vs-ignore.html', import.meta.url))],
].map(async ([route, body]) => [route, await body]));
const STATIC_FILES = new Map([
  ...[...CHECK_PAGES, ...NOTE_PAGES].flatMap(([route, body]) => [
    [route, [body, 'text/html; charset=utf-8']],
    [`${route}/`, [body, 'text/html; charset=utf-8']],
  ]),
  ['/ai-instructions', [AI_INSTRUCTIONS_HTML, 'text/html; charset=utf-8']],
  ['/ai-instructions/', [AI_INSTRUCTIONS_HTML, 'text/html; charset=utf-8']],
  ['/ai-instructions.html', [AI_INSTRUCTIONS_HTML, 'text/html; charset=utf-8']],
  ['/styles.css', [STYLES_CSS, 'text/css; charset=utf-8']],
  ['/client.js', [CLIENT_JS, 'text/javascript; charset=utf-8']],
  ['/theme-toggle.js', [THEME_TOGGLE_JS, 'text/javascript; charset=utf-8']],
  ['/robots.txt', [ROBOTS_TXT, 'text/plain; charset=utf-8']],
  ['/4c265a375effa42521f5b88bb3c28501.txt', [INDEXNOW_KEY_TXT, 'text/plain; charset=utf-8']],
  ['/llms.txt', [LLMS_TXT, 'text/plain; charset=utf-8']],
  ['/llms-full.txt', [LLMS_FULL_TXT, 'text/plain; charset=utf-8']],
  ['/sitemap.xml', [SITEMAP_XML, 'application/xml; charset=utf-8']],
  ['/og-suede-audit.png', [OG_IMAGE_PNG, 'image/png']],
  ['/suede-ai-logo.png', [LOGO_PNG, 'image/png']],
  ['/favicon.ico', [FAVICON_ICO, 'image/x-icon']],
  ['/method', [METHOD_HTML, 'text/html; charset=utf-8']],
  ['/method/', [METHOD_HTML, 'text/html; charset=utf-8']],
  ['/privacy', [PRIVACY_HTML, 'text/html; charset=utf-8']],
  ['/privacy/', [PRIVACY_HTML, 'text/html; charset=utf-8']],
]);

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (req.method === 'POST' && url.pathname === '/api/scan') return await handleTier('scan', req, res, runTier);
    if (req.method === 'POST' && url.pathname === '/api/audit') return await handleTier('audit', req, res, runTier);
    if (req.method === 'POST' && url.pathname === '/api/operator-audit') return await handleOperatorAudit(req, res, runTier);
    const readableMethod = req.method === 'GET' || req.method === 'HEAD';
    const send = (body) => res.end(req.method === 'HEAD' ? undefined : body);
    // The audit UI moved to the Studio's free audit (owner tab). vercel.json
    // carries the same 308s in production; the /api routes above stay live.
    if (readableMethod && (STUDIO_AUDIT_PATHS.has(url.pathname) || url.pathname.startsWith('/report/'))) {
      res.writeHead(308, { location: STUDIO_AUDIT_URL, 'cache-control': 'public, max-age=0, must-revalidate' });
      return res.end();
    }
    if (readableMethod && STATIC_FILES.has(url.pathname)) {
      const [asset, contentType] = STATIC_FILES.get(url.pathname);
      res.writeHead(200, { 'content-type': contentType, 'cache-control': 'no-cache' });
      return send(asset);
    }
    res.writeHead(404, { 'content-type': 'text/plain' });
    send('Not found');
  } catch (e) {
    res.writeHead(500, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: e.message }));
  }
});

server.listen(PORT, () => console.log(`Suede Scan running on http://localhost:${PORT}`));
