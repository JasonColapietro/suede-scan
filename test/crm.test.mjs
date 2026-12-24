// A verified audit lead is filed in the CRM as well as emailed. Own process, so env stays local.
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';

process.env.AUDIT_GATE_SECRET = 'handler-secret';
process.env.RESEND_API_KEY = 're_test_key';
const SECRET = process.env.SUEDE_LEAD_INTAKE_SECRET = 'synthetic-lead-secret-for-tests-only-32';
const { handleTier } = await import('../lib/handler.mjs');
const { auditLead, crmConfigured } = await import('../lib/crm.mjs');

let ip = 60;
async function run({ hub = 202, headers = {} } = {}) {
  const mail = [], crm = [], address = `203.0.113.${ip++}`;
  global.fetch = async (url, options) => {
    if (url === 'https://agents.suedeai.ai/api/intake/events') { crm.push(options); return { status: hub, ok: hub < 300 }; }
    mail.push(JSON.parse(options.body)); return { ok: true, status: 200, text: async () => '' };
  };
  const post = async body => {
    const res = { setHeader() {}, end(value) { this.body = JSON.parse(value); } };
    await handleTier('audit', { method: 'POST', body, headers: { 'sec-fetch-site': 'same-origin', 'x-forwarded-for': address, ...headers }, socket: {} }, res,
      async () => ({ host: 'corp.com', url: 'https://corp.com/x?y=1', score: 71, grade: 'B', elapsedMs: 5 }));
    return res;
  };
  const email = `Buyer${ip}@corp.com`;
  const first = await post({ url: 'corp.com', email });
  const beforeCode = crm.length;
  const second = await post({ url: 'corp.com', email, token: first.body.token, code: mail[0].subject.slice(0, 6) });
  return { mail, crm, beforeCode, second };
}

test('files the lead only after the code is confirmed, with a valid signature', async () => {
  const { crm, mail, beforeCode, second } = await run();
  assert.equal(beforeCode, 0);
  assert.equal(second.statusCode, 200);
  assert.equal(mail.length, 2);
  assert.equal(crm.length, 1);
  const { headers, body } = crm[0], event = JSON.parse(body);
  assert.equal(headers['x-suede-intake-signature'], `v1=${createHmac('sha256', SECRET).update(`${headers['x-suede-intake-timestamp']}.${body}`).digest('hex')}`);
  assert.equal(event.property, 'suedeai.agency/audit');
  assert.match(event.person.email, /^buyer\d+@corp\.com$/);
  assert.deepEqual(event.details, { website: 'https://corp.com/', service: 'Free GEO audit', note: 'Audit score: 71 (grade B)', email_confirmed: true });
});

test('a CRM outage still delivers the report and the email', async () => {
  const { second, mail } = await run({ hub: 503 });
  assert.equal(second.statusCode, 200);
  assert.equal(second.body.score, 71);
  assert.equal(mail.length, 2);
});

test('the same person, site and day is one lead, and no secret means off', () => {
  const lead = { email: 'A@corp.com', host: 'corp.com', url: 'https://corp.com/', score: 1 };
  const day = new Date('2026-12-24T01:00:00Z');
  assert.equal(auditLead(lead, day).id, auditLead({ ...lead, email: 'a@corp.com', score: 9 }, new Date('2026-12-24T20:00:00Z')).id);
  delete process.env.SUEDE_LEAD_INTAKE_SECRET;
  assert.equal(crmConfigured(), false);
});

test('a browser that asked not to be tracked is flagged for the CRM, and only then', async () => {
  process.env.SUEDE_LEAD_INTAKE_SECRET = SECRET;
  const flag = async headers => JSON.parse((await run({ headers })).crm[0].body).trackingDisabled;
  assert.equal(await flag({ 'sec-gpc': '1' }), true);
  assert.equal(await flag({ dnt: '1' }), true);
  assert.equal(await flag({ dnt: '0' }), undefined);
});
