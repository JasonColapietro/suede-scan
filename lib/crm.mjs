// Files a verified audit lead in the Suede Agent Studio CRM. On when
// SUEDE_LEAD_INTAKE_SECRET is set (the same value as Studio's
// INTAKE_SEO_SOURCE_SECRET). The inbox email stays the backup.
import { createHash, createHmac } from 'node:crypto';

const HUB = 'https://agents.suedeai.ai/api/intake/events';
const secret = () => process.env.SUEDE_LEAD_INTAKE_SECRET || '';

export const crmConfigured = () => Buffer.byteLength(secret()) >= 32;

/** The browser asked not to be tracked (Global Privacy Control or Do Not Track): the CRM never reports the lead to an ad platform. */
export const trackingDisabled = headers => ['sec-gpc', 'dnt'].some(name => String(headers?.[name] ?? '').trim() === '1');

export function auditLead({ email, host, url, score, grade, optedOut }, at = new Date()) {
  const address = email.trim().toLowerCase();
  const occurredAt = at.toISOString();
  let website = `https://${host}/`;
  try { website = `${new URL(url).origin}/`; } catch { /* The audited host stands in. */ }
  return {
    // One lead per person, site and day: a repeated request is not a second lead.
    id: `audit:${createHash('sha256').update(JSON.stringify([address, host, occurredAt.slice(0, 10)])).digest('hex')}`,
    kind: 'lead',
    property: 'suedeai.agency/audit',
    occurredAt,
    summary: 'Free GEO audit',
    person: { email: address },
    details: {
      website,
      service: 'Free GEO audit',
      note: `Audit score: ${score}${grade ? ` (grade ${grade})` : ''}`,
      email_confirmed: true,
    },
    ...(optedOut ? { trackingDisabled: true } : {}),
  };
}

export async function fileLead(lead, { timeoutMs = 4000 } = {}) {
  const body = JSON.stringify(auditLead(lead));
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac('sha256', secret()).update(`${timestamp}.${body}`).digest('hex');
  const response = await fetch(HUB, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      'Content-Type': 'application/json',
      'x-suede-intake-source': 'seo-site',
      'x-suede-intake-timestamp': timestamp,
      'x-suede-intake-signature': `v1=${signature}`,
    },
    body,
  });
  if (response.status !== 202) throw new Error(`crm ${response.status}`);
}
