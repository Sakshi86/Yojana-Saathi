// "Call me": the hotline rings one phone number (yours) and runs the same call as when someone rings in.
// Useful for a test call from India without paying for an international call: Twilio pays from your credit.
//
//   GET  /voice/call-me   a small page with a box for the call-me key and a Call me button
//   POST /voice/call-me   checks the key, then asks Twilio to ring CALL_ME_TO from TWILIO_NUMBER
//
// It only ever rings CALL_ME_TO, never a number sent in the request, so nobody can use it to ring other people.
// Settings: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_NUMBER (the hotline number), CALL_ME_TO (your phone,
// with country code, like +9198...), CALL_ME_KEY (a word only you know). It is off until all five are set.
const crypto = require('crypto');

const GAP_MS = 60 * 1000; // at most one call a minute
let lastCall = 0;

const settings = () => ({
  sid: process.env.TWILIO_ACCOUNT_SID, token: process.env.TWILIO_AUTH_TOKEN, from: process.env.TWILIO_NUMBER,
  to: process.env.CALL_ME_TO, key: process.env.CALL_ME_KEY,
});
const ready = () => Object.values(settings()).every(Boolean);

function sameKey(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function page(message) {
  const off = ready() ? '' : '<p><b>Call me is off.</b> Add TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_NUMBER, CALL_ME_TO and CALL_ME_KEY on the server.</p>';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Yojana Saathi: call me</title>
<style>body{font-family:system-ui,sans-serif;max-width:28rem;margin:3rem auto;padding:0 1rem;line-height:1.5}input,button{font-size:1.1rem;padding:.6rem;width:100%;box-sizing:border-box;margin:.4rem 0}button{background:#0a7d3e;color:#fff;border:0;border-radius:.4rem}</style>
</head><body><h1>Yojana Saathi hotline</h1><p>The hotline will ring your phone and start a call.</p>${off}
${message ? `<p><b>${esc(message)}</b></p>` : ''}
<form method="post" action="/voice/call-me"><label>Call-me key<input name="key" type="password" autocomplete="current-password" required></label><button type="submit">Call me</button></form>
</body></html>`;
}

// Asks Twilio to place the call. apiBase is only changed by the tests.
async function placeCall(base, apiBase = process.env.TWILIO_API_BASE || 'https://api.twilio.com') {
  const s = settings();
  const body = new URLSearchParams({ To: s.to, From: s.from, Url: base + '/voice', Method: 'POST' });
  const r = await fetch(`${apiBase}/2010-04-01/Accounts/${encodeURIComponent(s.sid)}/Calls.json`, {
    method: 'POST', body,
    headers: { Authorization: 'Basic ' + Buffer.from(`${s.sid}:${s.token}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    console.error('Call me failed:', r.status, data.code, data.message);
    // 21215: the country is not switched on in Twilio's Voice geographic permissions.
    if (data.code === 21215 || data.code === 13227) return { ok: false, message: 'Twilio blocked the call. In Twilio, open Voice > Settings > Geo permissions and switch on India.' };
    return { ok: false, message: `Twilio refused the call (error ${data.code || r.status}).` };
  }
  console.log(`[call ${String(data.sid || '').slice(-6)}] call-me placed`);
  return { ok: true, message: 'Calling you now. Pick up in a few seconds.' };
}

async function handle(req, res, { base, readForm }) {
  const html = (status, msg) => { res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(page(msg)); };
  if (req.method === 'GET') return html(200, '');
  if (!ready()) return html(503, 'Call me is not set up yet.');
  const form = await readForm(req, 2000);
  if (!form.key || !sameKey(form.key, process.env.CALL_ME_KEY)) return html(403, 'That key is not right.');
  if (Date.now() - lastCall < GAP_MS) return html(429, 'A call was just placed. Try again in a minute.');
  lastCall = Date.now();
  const out = await placeCall(base);
  if (!out.ok) lastCall = 0;
  return html(out.ok ? 200 : 502, out.message);
}

module.exports = { handle, ready, _reset: () => { lastCall = 0; } };
