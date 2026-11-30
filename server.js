// Yojana Saathi: dependency-free Node server (no npm install needed).
// Serves the voice web app and a small JSON API. No secret keys are required.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { SCHEMES, DOCS, APPLY } = require('./data/schemes');
const { matchSchemes } = require('./match');

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
};

function sendJson(res, code, obj) {
  res.writeHead(code, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

function readBody(req) {
  // On Vercel the body is already read and parsed into req.body.
  if (req.body !== undefined) {
    return Promise.resolve(typeof req.body === 'string' ? (req.body ? JSON.parse(req.body) : {}) : (req.body == null ? {} : req.body));
  }
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 1e5) req.destroy(); });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

function serveStatic(req, res) {
  const urlPath = decodeURIComponent(req.url.split('?')[0]);
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const file = path.join(PUBLIC, rel);
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(buf);
  });
}

// The API routes. Used by the local server below and by the Vercel functions in api/.
// route: 'health' | 'meta' | 'match' | 'schemes' | 'whatsapp'. Returns false if the route/method is not known.
async function api(route, req, res) {
  try {
    if (route === 'health' && req.method === 'GET') return sendJson(res, 200, { ok: true }), true;

    if (route === 'meta' && req.method === 'GET') {
      return sendJson(res, 200, {
        schemeCount: SCHEMES.length,
        // Keys for optional features. The app still works when these are not set.
        features: { whatsappAgent: !!process.env.TWILIO_AUTH_TOKEN, cloudSpeech: !!process.env.SARVAM_API_KEY },
      }), true;
    }

    if (route === 'match' && req.method === 'POST') {
      const profile = await readBody(req);
      const results = matchSchemes(profile, SCHEMES).slice(0, 8).map((s) => ({
        id: s.id, name: s.name, benefit: s.benefit, deadline: s.deadline,
        docs: (s.docs || []).map((d) => DOCS[d]),
        apply: APPLY[s.apply],
      }));
      return sendJson(res, 200, { count: results.length, results }), true;
    }

    if (route === 'schemes' && req.method === 'GET') {
      return sendJson(res, 200, { count: SCHEMES.length, schemes: SCHEMES }), true;
    }

    if (route === 'whatsapp' && req.method === 'POST') {
      // Placeholder for the WhatsApp agent (Twilio webhook). Needs keys, so it reports "not set".
      if (!process.env.TWILIO_AUTH_TOKEN) return sendJson(res, 200, { configured: false, message: 'Key not set: add TWILIO_AUTH_TOKEN to enable the WhatsApp agent.' }), true;
      return sendJson(res, 501, { configured: true, message: 'WhatsApp agent is planned for the full build.' }), true;
    }
    return false;
  } catch (e) {
    sendJson(res, 400, { error: 'Bad request' });
    return true;
  }
}

// Vercel function helper: run one route, or answer 405 for the wrong method.
const route = (name) => async (req, res) => {
  if (!(await api(name, req, res))) { res.statusCode = 405; res.end('Method not allowed'); }
};

const ROUTES = { '/health': 'health', '/api/meta': 'meta', '/api/match': 'match', '/api/schemes': 'schemes', '/api/whatsapp': 'whatsapp' };
const server = http.createServer(async (req, res) => {
  try {
    const name = ROUTES[req.url.split('?')[0]];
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
