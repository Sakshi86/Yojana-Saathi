// Point the hotline number at this server, so nobody has to find the webhook field in Twilio's console.
//
// When the server starts with TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_NUMBER set, and it knows its own
// public address (PUBLIC_URL, or RENDER_EXTERNAL_URL which Render sets itself), it asks Twilio's API for that number
// and, if "A call comes in" is not already this server's /voice with POST, sets it. It changes nothing else on the
// number (no messaging, no other numbers), and does nothing if the settings or the public address are missing.
// Set LINK_NUMBER=off to stop it. /voice/health shows the result as "number".
const API = () => process.env.TWILIO_API_BASE || 'https://api.twilio.com';

let status = 'not set up';
const state = () => status;

async function twilio(path, opts = {}) {
  const sid = process.env.TWILIO_ACCOUNT_SID, token = process.env.TWILIO_AUTH_TOKEN;
  const r = await fetch(`${API()}/2010-04-01/Accounts/${encodeURIComponent(sid)}${path}`, {
    ...opts,
    headers: { Authorization: 'Basic ' + Buffer.from(`${sid}:${token}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.message || `HTTP ${r.status}`), { code: data.code || r.status });
  return data;
}

// base: this server's public address, like https://yojana-saathi-hotline.onrender.com
async function link(base) {
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, TWILIO_NUMBER: number } = process.env;
  if (String(process.env.LINK_NUMBER || '').toLowerCase() === 'off') return (status = 'off');
  if (!sid || !token || !number) return (status = 'not set up');
  if (!/^https:\/\//.test(base || '') || /localhost|127\.0\.0\.1/.test(base)) return (status = 'no public address');
  const want = base.replace(/\/+$/, '') + '/voice';
  try {
    const list = await twilio(`/IncomingPhoneNumbers.json?PhoneNumber=${encodeURIComponent(number)}`);
    const n = (list.incoming_phone_numbers || [])[0];
    if (!n) { console.error(`Link number: ${number} is not in this Twilio account`); return (status = 'number not found in this Twilio account'); }
    if (n.trunk_sid) { console.error('Link number: the number is on a SIP trunk; not changed'); return (status = 'number is on a SIP trunk, not changed'); }
    if (n.voice_url === want && String(n.voice_method).toUpperCase() === 'POST' && !n.voice_application_sid) {
      console.log('Link number: already pointed at /voice');
      return (status = 'linked');
    }
    // A TwiML App on the number overrides VoiceUrl, so clear it in the same change.
    const body = new URLSearchParams({ VoiceUrl: want, VoiceMethod: 'POST' });
    if (n.voice_application_sid) body.set('VoiceApplicationSid', '');
    await twilio(`/IncomingPhoneNumbers/${encodeURIComponent(n.sid)}.json`, { method: 'POST', body });
    console.log(`Link number: "A call comes in" now goes to ${want} (POST)`);
    return (status = 'linked');
  } catch (e) {
    console.error('Link number failed:', e.code, e.message);
    return (status = e.code === 20003 || e.code === 401 ? 'Twilio refused the SID or token' : `failed (error ${e.code})`);
  }
}

module.exports = { link, state };
