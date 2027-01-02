// Yojana Saathi phone hotline: a Twilio Voice number answered by the same scheme guide as the website.
//
//   POST /voice        Twilio calls this when someone rings the number. It answers with TwiML that connects
//                      the call to Conversation Relay (Twilio does the speech-to-text and text-to-speech).
//   WS   /relay        Conversation Relay sends what the caller said and pressed; we send back what to say.
//   POST /voice/done   Twilio calls this when the conversation ends; we hang up.
//   /voice/call-me     the hotline rings your own phone (see callme.js), for a test call without dialling the US.
//   On start-up        with the Twilio settings in, it points the number at /voice itself (see linknumber.js).
//   Everything else    the Yojana Saathi website, served by ../server.js, so one process runs both.
//
// Run: node hotline/server.js   (Node 18+). Settings are in .env.example. With ANTHROPIC_API_KEY set
// (and npm install done), Claude answers callers; without it, the fixed question flow does.
// Vercel cannot hold WebSocket connections, so the hotline runs on a host that can (Render, Railway, Fly, a VM).
const http = require('http');
const crypto = require('crypto');
const { accept, refuse } = require('./ws');
const { Call } = require('./flow');
const { AiCall, makeClient, MODEL } = require('./claude');
const callMe = require('./callme');
const linkNumber = require('./linknumber');
const { LANG_CODES } = require('./phrases');
const { SCHEMES, DOCS, APPLY } = require('../data/schemes');
const web = require('../server'); // the website's server; we reuse its request handler

const PORT = process.env.PORT || 3000;
const CATALOG = { schemes: SCHEMES, docs: DOCS, apply: APPLY };
// Languages offered in the menu. Twilio has default voices for these six; Bengali (bn) and Gujarati (gu)
// can be added with HOTLINE_LANGS once a voice is picked for them in HOTLINE_VOICES.
const DEFAULT_LANGS = ['hi', 'en', 'mr', 'ta', 'te', 'kn'];
const LANGS = (process.env.HOTLINE_LANGS || DEFAULT_LANGS.join(',')).split(',').map((s) => s.trim()).filter((l) => LANG_CODES[l]);
// Optional voice settings per language, as JSON, for example
// {"bn":{"ttsProvider":"Google","voice":"bn-IN-Standard-A","transcriptionProvider":"Google","speechModel":"long"}}
const VOICES = (() => { try { return JSON.parse(process.env.HOTLINE_VOICES || '{}'); } catch (e) { console.error('HOTLINE_VOICES is not valid JSON'); return {}; } })();
const SILENCE_MS = Number(process.env.HOTLINE_SILENCE_MS || 9000);
// Claude answers callers when ANTHROPIC_API_KEY is set (see claude.js); otherwise the fixed flow does.
const CLIENT = makeClient();
// Words that help speech recognition: scheme and state names.
const HINTS = ['Yojana', 'Aadhaar', 'PM-KISAN', 'Ayushman', 'Ujjwala', 'BPL', 'OBC', 'Bihar', 'Uttar Pradesh', 'Maharashtra', 'Tamil Nadu', 'Telangana', 'Karnataka', 'West Bengal', 'Gujarat'];

// ---------- helpers ----------
const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const attrs = (o) => Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => ` ${k}="${xml(v)}"`).join('');

// The address Twilio uses to reach us. Behind a host's proxy the Host header is the public name.
// PUBLIC_URL wins; Render (RENDER_EXTERNAL_URL) and Koyeb (KOYEB_PUBLIC_DOMAIN) set theirs automatically.
function fixedBase() {
  const koyeb = process.env.KOYEB_PUBLIC_DOMAIN && `https://${process.env.KOYEB_PUBLIC_DOMAIN}`;
  const fixed = process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || koyeb;
  return fixed ? fixed.replace(/\/+$/, '') : '';
}
function baseUrl(req) {
  const fixed = fixedBase();
  if (fixed) return fixed;
  const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
  return `${proto}://${req.headers['x-forwarded-host'] || req.headers.host}`;
}
const wsUrl = (base) => base.replace(/^http/, 'ws') + '/relay';

// Twilio signs every request with the account's auth token. We check it so only Twilio can use the line.
// https://www.twilio.com/docs/usage/webhooks/webhooks-security
function signature(token, url, params) {
  const data = url + Object.keys(params || {}).sort().map((k) => k + params[k]).join('');
  return crypto.createHmac('sha1', token).update(Buffer.from(data, 'utf8')).digest('base64');
}
function signed(req, url, params) {
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!token) return true; // no token set: local testing
  const got = String(req.headers['x-twilio-signature'] || '');
  const want = signature(token, url, params);
  return got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

function readForm(req, max = 1e5) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > max) { reject(new Error('Too large')); req.destroy(); } });
    req.on('end', () => resolve(Object.fromEntries(new URLSearchParams(data))));
    req.on('error', reject);
  });
}

// ---------- TwiML ----------
function twiml(base) {
  const languages = LANGS.filter((l) => l !== 'hi').map((l) => `      <Language${attrs({ code: LANG_CODES[l], ...(VOICES[l] || {}) })}/>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect${attrs({ action: base + '/voice/done' })}>
    <ConversationRelay${attrs({
      url: wsUrl(base), language: 'hi-IN', ...(VOICES.hi || {}),
      interruptible: 'any', interruptSensitivity: 'medium', dtmfDetection: 'true',
      ignoreBackchannel: 'true', hints: HINTS.join(', '),
    })}>
${languages}
    </ConversationRelay>
  </Connect>
</Response>`;
}

// ---------- one call over the WebSocket ----------
// Rough speaking time, so we know when a line has finished before hanging up or waiting for an answer.
const speakMs = (text) => Math.min(30000, 600 + String(text).length * 75);

function handleRelay(ws, opts = {}) {
  const silenceMs = opts.silenceMs || SILENCE_MS;
  const client = opts.client !== undefined ? opts.client : CLIENT;
  let call = null, timer = null, ended = false, sid = '', keys = '', keyTimer = null;
  const clear = () => { if (timer) { clearTimeout(timer); timer = null; } };
  const send = (o) => { if (ws.open !== false) ws.send(JSON.stringify(o)); };

  function hangUp(reason, talk) {
    ended = true;
    // Let the goodbye finish, then hand the call back to Twilio, which hangs up (see /voice/done).
    setTimeout(() => send({ type: 'end', handoffData: JSON.stringify({ reason, ...call.summary() }) }), talk);
    console.log(`[call ${sid}] ended`, JSON.stringify(call.summary()));
  }

  function run(actions) {
    if (ended || !actions || !actions.length) return;
    clear();
    let talk = 0;
    for (const a of actions) {
      if (a.type === 'say') {
        send({ type: 'text', token: a.text, last: true, lang: a.lang, interruptible: true });
        talk += speakMs(a.text);
      } else if (a.type === 'language') {
        send({ type: 'language', ttsLanguage: a.lang, transcriptionLanguage: a.lang });
      } else if (a.type === 'end') {
        return hangUp(a.reason, talk);
      }
    }
    // Wait for an answer. If none comes, gently ask again (and end after a few tries).
    timer = setTimeout(() => run(call.silence()), talk + silenceMs);
  }

  // A caller turn answered by Claude, streamed to Twilio as it is written.
  const io = {
    text: (token, last, lang) => send({ type: 'text', token, last, lang, interruptible: true }),
    language: (lang) => send({ type: 'language', ttsLanguage: lang, transcriptionLanguage: lang }),
  };
  async function aiTurn(input) {
    clear();
    const r = await call.turn(input, io);
    if (ended || r.superseded) return;
    if (r.actions) return run(r.actions); // the API failed: the fixed questions take over
    const talk = speakMs(r.spoken || '');
    if (r.end) return hangUp('done', talk);
    timer = setTimeout(() => run(call.silence()), talk + silenceMs);
  }

  ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch (e) { return; }
    if (m.type === 'setup') {
      sid = String(m.callSid || '').slice(-6); // only the end of the call id goes in logs; never the phone number
      call = client ? new AiCall({ catalog: CATALOG, langs: LANGS, client }) : new Call({ catalog: CATALOG, langs: LANGS });
      console.log(`[call ${sid}] connected${client ? ' (Claude)' : ''}`);
      return run(call.start());
    }
    if (!call || ended) return;
    if (m.type === 'prompt') {
      if (m.last === false) return; // only act on finished sentences
      if (call.active) return aiTurn(m.voicePrompt);
      return run(call.prompt(m.voicePrompt));
    }
    if (m.type === 'dtmf') {
      if (call.active) {
        // Keys come one at a time; wait a moment so a typed age like 4 5 arrives as one turn.
        clear();
        keys += String(m.digit || '');
        if (keyTimer) clearTimeout(keyTimer);
        keyTimer = setTimeout(() => { const k = keys; keys = ''; keyTimer = null; aiTurn(`[The caller pressed ${k} on the keypad]`); }, 1500);
        return;
      }
      const out = call.dtmf(m.digit);
      if (out.length) return run(out);
      clear(); // typing a number: wait for the next key
      timer = setTimeout(() => run(call.silence()), silenceMs);
      return;
    }
    if (m.type === 'interrupt') { // the caller spoke over us; their words arrive as a prompt
      clear();
      if (call.interrupt) call.interrupt(m.utteranceUntilInterrupt);
      return;
    }
    if (m.type === 'error') console.error(`[call ${sid}] relay error:`, m.description);
  });
  ws.on('close', () => { clear(); if (keyTimer) clearTimeout(keyTimer); ended = true; if (call && call.interrupt && call.current) call.current.stop(); });
}

// ---------- HTTP server ----------
const webHandler = web.listeners('request')[0];

const server = http.createServer(async (req, res) => {
  const path = req.url.split('?')[0];
  try {
    if (req.method === 'POST' && (path === '/voice' || path === '/voice/done')) {
      const params = await readForm(req);
      const base = baseUrl(req);
      if (!signed(req, base + req.url, params)) { res.writeHead(403); return res.end('Forbidden'); }
      res.writeHead(200, { 'Content-Type': 'text/xml; charset=utf-8' });
      if (path === '/voice') return res.end(twiml(base));
      if (params.SessionStatus === 'failed') console.error('Conversation Relay failed:', params.ErrorCode, params.ErrorMessage);
      return res.end('<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>');
    }
    if ((req.method === 'GET' || req.method === 'POST') && path === '/voice/call-me') {
      return await callMe.handle(req, res, { base: baseUrl(req), readForm });
    }
    if (req.method === 'GET' && path === '/voice/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: true, languages: LANGS, signatureCheck: !!process.env.TWILIO_AUTH_TOKEN, callMe: callMe.ready(), number: linkNumber.state(), claude: CLIENT ? MODEL : false }));
    }
  } catch (e) {
    res.writeHead(400); return res.end('Bad request');
  }
  return webHandler(req, res);
});

server.on('upgrade', (req, sock) => {
  if (req.url.split('?')[0] !== '/relay') return refuse(sock, 404, 'Not Found');
  if (!signed(req, wsUrl(baseUrl(req)) + req.url.slice('/relay'.length), {})) return refuse(sock, 403, 'Forbidden');
  const ws = accept(req, sock);
  if (ws) handleRelay(ws);
});

if (require.main === module) {
  server.listen(PORT, '0.0.0.0', () => console.log(`Yojana Saathi hotline on http://localhost:${PORT} (Twilio webhook: /voice, relay: /relay). Languages: ${LANGS.join(', ')}. Answered by: ${CLIENT ? MODEL : 'the fixed question flow'}`));
  // Point the Twilio number's "A call comes in" at /voice (see linknumber.js).
  linkNumber.link(fixedBase());
}

module.exports = { server, twiml, signature, handleRelay, linkNumber };
