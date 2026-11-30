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

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === 'GET' && req.url === '/health') return sendJson(res, 200, { ok: true });

    if (req.method === 'GET' && req.url === '/api/meta') {
      return sendJson(res, 200, {
        schemeCount: SCHEMES.length,
        // Keys for optional features. The app still works when these are not set.
        features: { whatsappAgent: !!process.env.TWILIO_AUTH_TOKEN, cloudSpeech: !!process.env.SARVAM_API_KEY },
      });
    }

    if (req.method === 'POST' && req.url === '/api/match') {
      const profile = await readBody(req);
      const results = matchSchemes(profile, SCHEMES).slice(0, 8).map((s) => ({
        id: s.id, name: s.name, benefit: s.benefit, deadline: s.deadline,
        docs: (s.docs || []).map((d) => DOCS[d]),
        apply: APPLY[s.apply],
      }));
      return sendJson(res, 200, { count: results.length, results });
    }

    if (req.method === 'GET' && req.url === '/api/schemes') {
      return sendJson(res, 200, { count: SCHEMES.length, schemes: SCHEMES });
    }

    if (req.method === 'POST' && req.url === '/api/whatsapp') {
      // Placeholder for the WhatsApp agent (Twilio webhook). Needs keys, so it reports "not set".
      if (!process.env.TWILIO_AUTH_TOKEN) return sendJson(res, 200, { configured: false, message: 'Key not set: add TWILIO_AUTH_TOKEN to enable the WhatsApp agent.' });
      return sendJson(res, 501, { configured: true, message: 'WhatsApp agent is planned for the full build.' });
    }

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
