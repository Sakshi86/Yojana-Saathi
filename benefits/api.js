// JSON routes for document fetch and application packs, under /api/benefits/*.
// Flow: operator starts a consent request -> the citizen opens the consent screen, signs in with their own
// mobile and one-time code, and ticks which records to share -> the operator's screen receives a short-lived
// grant -> records are fetched fresh for each pack and never written to disk or a database.
const crypto = require('crypto');
const { provider } = require('./providers');
const { seal, open } = require('./token');
const { DOC_TYPES, DOC_IDS, t } = require('./doc-types');
const { PILOT_STATE, PILOT_SCHEMES } = require('./pilot');
const { buildProfile, SAID_CHOICES, SAID_TEXT } = require('./profile');
const { buildPacks } = require('./pack');
const { SCHEMES } = require('../data/schemes');

const REQUEST_TTL = 15 * 60; // the consent screen must be finished within 15 minutes
const GRANT_TTL = 30 * 60;   // the operator can fetch and build packs for 30 minutes after consent

const PURPOSE = t(
  'To check which government schemes you qualify for and fill in your application forms. Your records are read once for this, shown to the operator, and not kept by Yojana Saathi.',
  'यह देखने के लिए कि आपको कौन सी सरकारी योजनाएँ मिल सकती हैं, और आपके आवेदन फ़ॉर्म भरने के लिए। आपके रिकॉर्ड इसी काम के लिए एक बार पढ़े जाते हैं, ऑपरेटर को दिखाए जाते हैं, और योजना साथी उन्हें नहीं रखता।'
);

const clip = (s, n) => (typeof s === 'string' ? s.replace(/[<>]/g, '').trim().slice(0, n) : '');
const docList = (ids) => ids.map((id) => ({ id, label: DOC_TYPES[id].label, issuer: DOC_TYPES[id].issuer }));
const fail = (status, message) => { const e = new Error(message); e.status = status; return e; };

// Who fetched what, when. No document contents. A real deployment writes these to an append-only store.
function audit(event, info) {
  const entry = { event, at: new Date().toISOString(), ...info };
  if (!process.env.BENEFITS_AUDIT_QUIET) console.log('[benefits-audit] ' + JSON.stringify(entry));
  return entry;
}

async function fetchRecords(prov, grant) {
  const records = {};
  for (const type of grant.docs) {
    const doc = await prov.fetchDocument(grant.session, type);
    if (doc) records[type] = doc;
  }
  return records;
}

async function handle(action, body, method) {
  const prov = provider();
  const sample = !!prov.isSample;

  if (action === 'meta' && method === 'GET') {
    return {
      provider: { name: prov.name, sample },
      state: PILOT_STATE,
      schemes: PILOT_SCHEMES.map((p) => { const s = SCHEMES.find((x) => x.id === p.id); return { id: s.id, name: s.name, benefit: s.benefit }; }),
      docTypes: docList(DOC_IDS),
      said: { choices: SAID_CHOICES, text: SAID_TEXT },
      limits: { requestMinutes: REQUEST_TTL / 60, grantMinutes: GRANT_TTL / 60 },
    };
  }
  if (method !== 'POST') return null;

  if (action === 'consent-start') {
    const docs = (Array.isArray(body.docs) ? body.docs : []).filter((d) => DOC_IDS.includes(d));
    if (!docs.length) throw fail(400, 'Choose at least one record to ask for.');
    const operator = { name: clip(body.operator && body.operator.name, 60), org: clip(body.operator && body.operator.org, 80) };
    if (!operator.name) throw fail(400, 'Add your name first, so the family knows who is asking.');
    const consentId = crypto.randomBytes(6).toString('hex');
    const request = seal('request', { cid: consentId, docs: [...new Set(docs)], op: operator }, REQUEST_TTL, sample);
    audit('consent-requested', { consentId, operator: operator.org || operator.name, docs });
    return { consentId, request, consentUrl: '/consent.html#req=' + request, expiresInMinutes: REQUEST_TTL / 60 };
  }

  if (action === 'consent-request') {
    const req = open('request', body.request, sample);
    return {
      consentId: req.cid, operator: req.op, purpose: PURPOSE, docs: docList(req.docs),
      provider: { name: prov.name, sample, signIn: prov.signIn },
      sampleAccounts: sample ? prov.sampleAccounts() : [],
      expiresAt: new Date(req.exp * 1000).toISOString(),
    };
  }

  if (action === 'consent-signin') {
    open('request', body.request, sample);
    return { otpSent: true, ...(await prov.sendOtp(body.mobile)) };
  }

  if (action === 'consent-approve') {
    const req = open('request', body.request, sample);
    const allow = (Array.isArray(body.allow) ? body.allow : []).filter((d) => req.docs.includes(d));
    if (body.decision === 'deny' || !allow.length) {
      audit('consent-denied', { consentId: req.cid });
      return { denied: true, returnUrl: '/operator.html#denied=' + req.cid };
    }
    const session = await prov.verifyOtp(body.mobile, body.otp);
    const inLocker = await prov.listDocuments(session);
    const docs = allow.filter((d) => inLocker.includes(d));
    const notInLocker = allow.filter((d) => !inLocker.includes(d));
    const grant = seal('grant', { cid: req.cid, docs, notInLocker, session, op: req.op }, GRANT_TTL, sample);
    audit('consent-given', { consentId: req.cid, operator: req.op.org || req.op.name, allowed: docs, notInLocker });
    return { granted: true, consentId: req.cid, docs: docList(docs), notInLocker: docList(notInLocker), returnUrl: '/operator.html#grant=' + grant };
  }

  if (action === 'fetch' || action === 'pack') {
    const grant = open('grant', body.grant, sample);
    const records = await fetchRecords(prov, grant);
    const fields = {}; Object.keys(records).forEach((k) => { fields[k] = records[k].fields; });
    const types = Object.keys(records);
    const profile = buildProfile(fields, action === 'pack' ? body.said : null);
    const entry = audit(action === 'pack' ? 'pack-built' : 'records-fetched', { consentId: grant.cid, operator: grant.op.org || grant.op.name, docs: types });
    const out = {
      consentId: grant.cid, sample, expiresAt: new Date(grant.exp * 1000).toISOString(),
      fetched: docList(types), notInLocker: docList(grant.notInLocker || []),
      person: { name: profile.name || null, age: profile.age == null ? null : profile.age, district: profile.district || null },
      audit: entry,
    };
    if (action === 'fetch') {
      out.records = types.map((k) => ({ type: k, label: DOC_TYPES[k].label, issuer: DOC_TYPES[k].issuer, uri: records[k].uri, sample: !!records[k].sample, fields: records[k].fields }));
    } else {
      out.packs = buildPacks(profile, types);
    }
    return out;
  }
  return null;
}

// (req, res) adapter. readBody and sendJson come from server.js so the limits and headers match the rest of the API.
async function api(action, req, res, { readBody, sendJson }) {
  try {
    const body = req.method === 'POST' ? await readBody(req, 2e4) : {};
    const out = await handle(action, body || {}, req.method);
    if (!out) return false;
    sendJson(res, 200, out);
  } catch (e) {
    const status = e && e.status ? e.status : 400;
    sendJson(res, status, { error: status >= 500 && status !== 501 ? 'Something went wrong' : (e.message || 'Bad request') });
    if (status >= 500) console.error('benefits', action, e && e.message);
  }
  return true;
}

const ACTIONS = ['meta', 'consent-start', 'consent-request', 'consent-signin', 'consent-approve', 'fetch', 'pack'];

module.exports = { api, handle, ACTIONS, PURPOSE };
