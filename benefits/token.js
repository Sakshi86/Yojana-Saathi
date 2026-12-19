// Small encrypted, signed tokens for the consent flow (AES-256-GCM, Node's built-in crypto).
// They let the flow run with no database, so it works the same under `node server.js` and on Vercel.
// The browser only carries them: it cannot read or change what is inside.
const crypto = require('crypto');

const SAMPLE_SECRET = 'yojana-saathi-sample-records-only'; // used only while the sample provider is active

function secret(isSample) {
  const s = process.env.CONSENT_SECRET;
  if (s && s.length >= 16) return s;
  if (isSample) return SAMPLE_SECRET;
  const e = new Error('CONSENT_SECRET (16+ characters) must be set before a real document provider is used.');
  e.status = 500; throw e;
}

const key = (isSample) => crypto.createHash('sha256').update(secret(isSample)).digest();
const b64 = (buf) => buf.toString('base64url');

// kind: 'request' | 'grant'. ttlSec: how long it stays valid.
function seal(kind, payload, ttlSec, isSample) {
  const body = JSON.stringify({ ...payload, k: kind, exp: Math.floor(Date.now() / 1000) + ttlSec });
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(isSample), iv);
  const enc = Buffer.concat([c.update(body, 'utf8'), c.final()]);
  return [b64(iv), b64(enc), b64(c.getAuthTag())].join('.');
}

// Returns the payload, or throws an error with status 400 (bad) or 410 (expired).
function open(kind, token, isSample) {
  const bad = (msg, status) => { const e = new Error(msg); e.status = status || 400; return e; };
  if (typeof token !== 'string' || token.length > 4000) throw bad('Missing or invalid token');
  const parts = token.split('.');
  if (parts.length !== 3) throw bad('Missing or invalid token');
  let payload;
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', key(isSample), Buffer.from(parts[0], 'base64url'));
    d.setAuthTag(Buffer.from(parts[2], 'base64url'));
    payload = JSON.parse(Buffer.concat([d.update(Buffer.from(parts[1], 'base64url')), d.final()]).toString('utf8'));
  } catch (e) { throw bad('Missing or invalid token'); }
  if (payload.k !== kind) throw bad('Wrong kind of token');
  if (payload.exp < Date.now() / 1000) throw bad('This consent has expired. Please ask the family for consent again.', 410);
  return payload;
}

module.exports = { seal, open };
