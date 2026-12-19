// Yojana Saathi: dependency-free Node server (no npm install needed).
// Serves the voice web app and a small JSON API. No secret keys are required.
// Optional: set WISPR_API_KEY to use Wispr Flow for speech-to-text (see /api/transcribe).
const http = require('http');
const fs = require('fs');
const path = require('path');
const { SCHEMES, DOCS, APPLY } = require('./data/schemes');
const { matchSchemes } = require('./match');
const benefits = require('./benefits/api');

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.ico': 'image/x-icon',
};

function sendJson(res, code, obj) {
  res.writeHead(code, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

function readBody(req, max = 1e5) {
  // On Vercel the body is already read and parsed into req.body.
  if (req.body !== undefined) {
    return Promise.resolve(typeof req.body === 'string' ? (req.body ? JSON.parse(req.body) : {}) : (req.body == null ? {} : req.body));
  }
  return new Promise((resolve, reject) => {
    let data = '', tooBig = false;
    req.on('data', (c) => { if (tooBig) return; data += c; if (data.length > max) { tooBig = true; data = ''; } });
    req.on('end', () => {
      if (tooBig) { const e = new Error('Too large'); e.status = 413; return reject(e); }
      try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(e); }
    });
    req.on('error', reject);
  });
}

function serveStatic(req, res) {
  const urlPath = decodeURIComponent(req.url.split('?')[0]);
  const rel = (urlPath === '/' || urlPath === '/home.html') ? 'index.html' : urlPath.replace(/^\/+/, '');
  const file = path.join(PUBLIC, rel);
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(buf);
  });
}

// The API routes. Used by the local server below and by the Vercel functions in api/.
// route: 'health' | 'meta' | 'match' | 'schemes' | 'whatsapp' | 'benefits:<action>'. Returns false if the route/method is not known.
async function api(route, req, res) {
  // Document fetch and application packs (benefits/api.js handles its own errors).
  if (route.startsWith('benefits:')) return benefits.api(route.slice(9), req, res, { readBody, sendJson });
  try {
    if (route === 'health' && req.method === 'GET') return sendJson(res, 200, { ok: true }), true;

    if (route === 'meta' && req.method === 'GET') {
      return sendJson(res, 200, {
        schemeCount: SCHEMES.length,
        // Keys for optional features. The app still works when these are not set.
        features: { whatsappAgent: !!process.env.TWILIO_AUTH_TOKEN, cloudSpeech: !!process.env.SARVAM_API_KEY, wisprFlow: !!process.env.WISPR_API_KEY },
      }), true;
    }

    if (route === 'match' && req.method === 'POST') {
      const profile = await readBody(req);
      const results = matchSchemes(profile, SCHEMES).slice(0, 8).map((s) => ({
        id: s.id, name: s.name, benefit: s.benefit, deadline: s.deadline,
        docs: (s.docs || []).map((d) => ({ id: d, ...DOCS[d] })),
        apply: APPLY[s.apply],
      }));
      return sendJson(res, 200, { count: results.length, results }), true;
    }

    if (route === 'schemes' && req.method === 'GET') {
      // The app saves this so it can match schemes offline (docs and apply are the lookup tables).
      return sendJson(res, 200, { count: SCHEMES.length, schemes: SCHEMES, docs: DOCS, apply: APPLY }), true;
    }

    if (route === 'transcribe' && req.method === 'POST') {
      // Speech-to-text with Wispr Flow. The browser sends 16 kHz WAV audio as base64; the key stays on the server.
      if (!process.env.WISPR_API_KEY) return sendJson(res, 200, { configured: false, message: 'Key not set: add WISPR_API_KEY to use Wispr Flow.' }), true;
      const body = await readBody(req, 4e6); // about 2 minutes of 16 kHz audio; the app sends a few seconds
      if (typeof body.audio !== 'string' || !body.audio) return sendJson(res, 400, { error: 'No audio' }), true;
      return sendJson(res, ...(await wisprTranscribe(body.audio, body.lang))), true;
    }

    if (route === 'whatsapp' && req.method === 'POST') {
      // Placeholder for the WhatsApp agent (Twilio webhook). Needs keys, so it reports "not set".
      if (!process.env.TWILIO_AUTH_TOKEN) return sendJson(res, 200, { configured: false, message: 'Key not set: add TWILIO_AUTH_TOKEN to enable the WhatsApp agent.' }), true;
      return sendJson(res, 501, { configured: true, message: 'WhatsApp agent is planned for the full build.' }), true;
    }
    return false;
  } catch (e) {
    if (e && e.status === 413) sendJson(res, 413, { error: 'Too large' });
    else sendJson(res, 400, { error: 'Bad request' });
    return true;
  }
}

// Words Wispr Flow should expect: scheme names, states and common answers.
const WISPR_WORDS = [...new Set([
  'Yojana', 'Aadhaar', 'lakh', 'BPL', 'SC', 'ST', 'OBC', 'vidhwa', 'kisan', 'mazdoor', 'Anganwadi', 'Panchayat',
  ...SCHEMES.map((s) => s.name.en.replace(/\s*\(.*\)/, '')),
  'Bihar', 'Uttar Pradesh', 'Madhya Pradesh', 'Maharashtra', 'Tamil Nadu', 'West Bengal', 'Telangana', 'Rajasthan',
  'Gujarat', 'Odisha', 'Karnataka', 'Andhra Pradesh', 'Kerala', 'Jharkhand', 'Chhattisgarh', 'Punjab', 'Haryana', 'Assam', 'Delhi', 'Uttarakhand',
])];
const WISPR_LANGS = ['hi', 'en', 'mr', 'ta'];

// Returns [httpStatus, json] for the browser.
async function wisprTranscribe(audio, lang) {
  const payload = {
    audio,
    context: { app: { name: 'Yojana Saathi', type: 'ai' }, dictionary_context: WISPR_WORDS },
  };
  // One language forces transcription into it; none (the language question) lets Flow detect it.
  if (WISPR_LANGS.includes(lang)) payload.language = [lang];
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch(process.env.WISPR_API_URL || 'https://platform-api.wisprflow.ai/api/v1/dash/api', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + process.env.WISPR_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      console.error('Wispr Flow error', r.status, JSON.stringify(data).slice(0, 300));
      return [502, { configured: true, error: 'Speech service error ' + r.status }];
    }
    return [200, { configured: true, text: String(data.text || '').trim(), language: data.detected_language || null }];
  } catch (e) {
    console.error('Wispr Flow request failed:', e.message);
    return [502, { configured: true, error: 'Speech service unreachable' }];
  } finally {
    clearTimeout(timer);
  }
}

// Vercel function helper: run one route, or answer 405 for the wrong method.
const route = (name) => async (req, res) => {
  if (!(await api(name, req, res))) { res.statusCode = 405; res.end('Method not allowed'); }
};

const ROUTES = { '/health': 'health', '/api/meta': 'meta', '/api/match': 'match', '/api/schemes': 'schemes', '/api/whatsapp': 'whatsapp', '/api/transcribe': 'transcribe' };
const server = http.createServer(async (req, res) => {
  try {
    const urlPath = req.url.split('?')[0];
    const action = urlPath.startsWith('/api/benefits/') ? urlPath.slice(14) : '';
    const name = ROUTES[urlPath] || (benefits.ACTIONS.includes(action) ? 'benefits:' + action : undefined);
    if (name && (await api(name, req, res))) return;
    if (req.method === 'GET') return serveStatic(req, res);
    res.writeHead(405); res.end('Method not allowed');
  } catch (e) {
    sendJson(res, 400, { error: 'Bad request' });
  }
});

if (require.main === module) {
  server.listen(PORT, '0.0.0.0', () => console.log(`Yojana Saathi running on http://localhost:${PORT}`));
}
module.exports = server;
module.exports.api = api;
module.exports.route = route;
