// Tests for the phone hotline: node hotline/test.js
// Part 1 walks through calls with the conversation code alone. Part 2 starts the real server and talks to it
// the way Twilio Conversation Relay does (TwiML, signed webhooks, the WebSocket messages). No account needed.
const assert = require('assert');
const { Call } = require('./flow');
const { SCHEMES, DOCS, APPLY } = require('../data/schemes');

const CATALOG = { schemes: SCHEMES, docs: DOCS, apply: APPLY };
const newCall = () => new Call({ catalog: CATALOG, langs: ['hi', 'en', 'mr', 'ta', 'te', 'kn'] });
const said = (acts) => acts.filter((a) => a.type === 'say').map((a) => a.text).join(' | ');
let n = 0;
const check = (name, fn) => { fn(); n++; console.log('ok -', name); };

// ---------- Part 1: the conversation ----------
check('menu lists each language in its own voice', () => {
  const c = newCall();
  const a = c.start();
  assert(a.some((x) => x.lang === 'ta-IN' && /4/.test(x.text)));
  assert(!a.some((x) => x.lang === 'bn-IN'), 'Bengali is not offered unless set up');
});

check('Hindi widow from Bihar gets the widow pension, with keypad answers', () => {
  const c = newCall(); c.start();
  let a = c.dtmf('1');
  assert.deepStrictEqual(a[0], { type: 'language', lang: 'hi-IN' });
  a = c.prompt('मैं बिहार से हूँ, विधवा हूँ, 45 साल');
  assert(/बिहार/.test(said(a)) && /45 साल/.test(said(a)), 'repeats what it heard');
  assert.strictEqual(c.mode, 'income', 'state, gender and age came from the first answer');
  c.dtmf('1'); // under 1 lakh
  c.dtmf('4'); // homemaker
  a = c.dtmf('0'); // skip category
  assert.strictEqual(c.results[0].id, 'ignwps');
  assert(/इंदिरा गांधी विधवा पेंशन/.test(said(a)));
  assert(/आधार कार्ड/.test(said(a)), 'reads the documents');
});

check('saying "no" right after an answer asks that question again', () => {
  const c = newCall(); c.start(); c.prompt('English'); c.prompt('I need help');
  c.prompt('Bihar');
  let a = c.prompt('no, that is wrong');
  assert.strictEqual(c.mode, 'state');
  assert(/Sorry/.test(said(a)));
  a = c.prompt('Uttar Pradesh');
  assert.strictEqual(c.profile.state, 'uttar pradesh');
});

check('a missed answer brings the keypad choices', () => {
  const c = newCall(); c.start(); c.dtmf('2'); c.dtmf('5'); // skip the open question
  c.prompt('Bihar');
  const a = c.prompt('banana');
  assert(/press 1/.test(said(a)) && /Woman/.test(said(a)));
  c.dtmf('2');
  assert.strictEqual(c.profile.gender, 'M');
});

check('age can be typed on the keypad with hash', () => {
  const c = newCall(); c.start(); c.dtmf('2'); c.prompt('I need a pension'); c.prompt('Delhi'); c.prompt('woman');
  assert.strictEqual(c.mode, 'age');
  assert.deepStrictEqual(c.dtmf('6'), []);
  c.dtmf('7'); c.dtmf('#');
  assert.strictEqual(c.profile.age, 67);
});

check('Hindi number words and a typed age without hash are understood', () => {
  const c = newCall(); c.start(); c.dtmf('1'); c.prompt('पेंशन चाहिए'); c.prompt('बिहार'); c.prompt('पुरुष');
  c.prompt('मेरी उम्र पैंसठ साल है');
  assert.strictEqual(c.profile.age, 65);
  const d = newCall(); d.start(); d.dtmf('1'); d.dtmf('0'); d.prompt('बिहार'); d.prompt('महिला');
  d.dtmf('1'); d.dtmf('7');
  d.silence();
  assert.strictEqual(d.profile.age, 17);
});

check('state is skipped after three misses, national schemes still match', () => {
  const c = newCall(); c.start(); c.dtmf('2'); c.dtmf('0');
  c.prompt('hmm'); c.prompt('what'); const a = c.prompt('no idea');
  assert.strictEqual(c.profile.state, null);
  assert(/national schemes/.test(said(a)));
});

check('rupee amounts are spoken as words', () => {
  const c = newCall(); c.start(); c.dtmf('2');
  c.prompt('I am a farmer from Telangana, 34 years old'); c.prompt('man'); c.prompt('two lakh');
  const a = c.prompt('general');
  assert(/6,000 rupees/.test(said(a)) && !/₹/.test(said(a)));
});

check('results: next, repeat, then end the call', () => {
  const c = newCall(); c.start(); c.dtmf('2');
  c.prompt('I am a farmer from Telangana, 34 years old'); c.prompt('man'); c.prompt('two lakh'); c.prompt('skip');
  assert.strictEqual(c.mode, 'results');
  const first = c.cur;
  c.prompt('next'); assert.strictEqual(c.cur, first + 1);
  c.prompt('repeat'); assert.strictEqual(c.cur, first + 1);
  const a = c.dtmf('0');
  assert.strictEqual(a[a.length - 1].type, 'end');
});

check('after the last scheme the caller can start again', () => {
  const c = newCall(); c.start(); c.dtmf('2');
  c.prompt('I am a widow from Bihar, 45 years'); c.dtmf('1'); c.dtmf('4'); c.dtmf('0');
  assert.strictEqual(c.mode, 'endq');
  const a = c.prompt('yes');
  assert.strictEqual(c.mode, 'open');
  assert(/what help/.test(said(a)));
  assert.deepStrictEqual(c.profile, {});
});

check('silence: asks again, then ends politely', () => {
  const c = newCall(); c.start(); c.dtmf('2'); c.dtmf('0');
  assert(/Take your time/.test(said(c.silence())));
  c.silence();
  const a = c.silence();
  assert.strictEqual(a[a.length - 1].type, 'end');
});

check('Tamil caller hears Tamil questions', () => {
  const c = newCall(); c.start();
  const a = c.prompt('தமிழ்');
  assert.strictEqual(a[0].lang, 'ta-IN');
  assert(/[\u0B80-\u0BFF]/.test(said(a)));
});

check('"change language" goes back to the menu', () => {
  const c = newCall(); c.start(); c.dtmf('2'); c.dtmf('0');
  c.prompt('change language');
  assert.strictEqual(c.mode, 'lang');
});

// ---------- Part 2: the server, as Twilio would use it ----------
async function serverTests() {
  process.env.TWILIO_AUTH_TOKEN = 'test-token';
  process.env.PUBLIC_URL = 'https://hotline.example.org';
  process.env.HOTLINE_SILENCE_MS = '300';
  const { server, signature } = require('./server');
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const local = `http://127.0.0.1:${server.address().port}`;
  const form = { CallSid: 'CA0000000000000000000000000000test', From: '+10000000000' };
  const body = new URLSearchParams(form).toString();

  // Unsigned requests are refused.
  let r = await fetch(local + '/voice', { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
  assert.strictEqual(r.status, 403); n++; console.log('ok - unsigned webhook is refused');

  // Signed requests get TwiML that connects Conversation Relay.
  const sig = signature('test-token', 'https://hotline.example.org/voice', form);
  r = await fetch(local + '/voice', { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Twilio-Signature': sig } });
  const tw = await r.text();
  assert.strictEqual(r.status, 200);
  assert(/<Connect action="https:\/\/hotline.example.org\/voice\/done">/.test(tw));
  assert(/<ConversationRelay url="wss:\/\/hotline.example.org\/relay" language="hi-IN"/.test(tw));
  assert(/dtmfDetection="true"/.test(tw) && /<Language code="ta-IN"\/>/.test(tw));
  n++; console.log('ok - signed webhook returns Conversation Relay TwiML');

  // The website still works on the same server.
  r = await fetch(local + '/api/meta');
  assert.strictEqual(r.status, 200); n++; console.log('ok - website API still served');

  // WebSocket without Twilio's signature is refused.
  await new Promise((resolve) => {
    const bad = new WebSocket(local.replace('http', 'ws') + '/relay');
    bad.onerror = () => resolve(); bad.onopen = () => { throw new Error('should be refused'); };
  });
  n++; console.log('ok - unsigned WebSocket is refused');

  // A full call over the WebSocket, signed like Twilio signs it.
  const wsSig = signature('test-token', 'wss://hotline.example.org/relay', {});
  const ws = new WebSocket(local.replace('http', 'ws') + '/relay', { headers: { 'X-Twilio-Signature': wsSig } });
  const got = [];
  const waitFor = (pred, ms = 3000) => new Promise((resolve, reject) => {
    const t0 = Date.now();
    (function poll() { const i = got.findIndex(pred); if (i >= 0) return resolve(got.splice(0, i + 1)); if (Date.now() - t0 > ms) return reject(new Error('timeout; got ' + JSON.stringify(got))); setTimeout(poll, 20); })();
  });
  ws.onmessage = (e) => got.push(JSON.parse(e.data));
  await new Promise((res) => { ws.onopen = res; });
  ws.send(JSON.stringify({ type: 'setup', callSid: form.CallSid, from: form.From }));
  await waitFor((m) => m.type === 'text' && m.lang === 'kn-IN');
  ws.send(JSON.stringify({ type: 'dtmf', digit: '2' }));
  const sw = await waitFor((m) => m.type === 'text');
  assert(sw.some((m) => m.type === 'language' && m.ttsLanguage === 'en-IN' && m.transcriptionLanguage === 'en-IN'));
  ws.send(JSON.stringify({ type: 'interrupt', utteranceUntilInterrupt: 'Tell me', durationUntilInterruptMs: 400 }));
  ws.send(JSON.stringify({ type: 'prompt', voicePrompt: 'I am a widow from Bihar, 45 years', lang: 'en-IN', last: true }));
  const q = await waitFor((m) => m.type === 'text');
  assert(/family income/.test(q[q.length - 1].token) && q[q.length - 1].last === true && q[q.length - 1].interruptible === true);
  n++; console.log('ok - Conversation Relay messages: setup, dtmf, language switch, interrupt, prompt');

  // Stay quiet: the silence timer asks again.
  const s = await waitFor((m) => m.type === 'text' && /Take your time/.test(m.token), 15000);
  assert(s.length); n++; console.log('ok - silence timer asks again');

  ws.send(JSON.stringify({ type: 'prompt', voicePrompt: 'stop', last: true }));
  const end = await waitFor((m) => m.type === 'end', 8000);
  const hand = JSON.parse(end[end.length - 1].handoffData);
  assert.strictEqual(hand.reason, 'done');
  assert(!JSON.stringify(hand).includes('+1000'), 'no phone number in the hand-off');
  n++; console.log('ok - call ends with an end message and no phone number');
  ws.close();

  const doneSig = signature('test-token', 'https://hotline.example.org/voice/done', { SessionStatus: 'ended' });
  r = await fetch(local + '/voice/done', { method: 'POST', body: 'SessionStatus=ended', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Twilio-Signature': doneSig } });
  assert(/<Hangup\/>/.test(await r.text())); n++; console.log('ok - /voice/done hangs up');

  // "Call me": off until set up, needs the key, rings only CALL_ME_TO through Twilio's API.
  const http = require('http');
  const seen = [];
  const api = http.createServer((q, s2) => { let d = ''; q.on('data', (c) => { d += c; }); q.on('end', () => { seen.push({ url: q.url, auth: q.headers.authorization, form: Object.fromEntries(new URLSearchParams(d)) }); s2.writeHead(201, { 'Content-Type': 'application/json' }); s2.end('{"sid":"CA00000000000000000000000000call"}'); }); });
  await new Promise((res2) => api.listen(0, '127.0.0.1', res2));
  r = await fetch(local + '/voice/call-me', { method: 'POST', body: 'key=x', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
  assert.strictEqual(r.status, 503); n++; console.log('ok - call me is off until set up');
  Object.assign(process.env, { TWILIO_ACCOUNT_SID: 'ACtest', TWILIO_NUMBER: '+12765550100', CALL_ME_TO: '+919800000000', CALL_ME_KEY: 'mango', TWILIO_API_BASE: `http://127.0.0.1:${api.address().port}` });
  r = await fetch(local + '/voice/call-me');
  assert(r.status === 200 && /Call me<\/button>/.test(await r.text())); n++; console.log('ok - call me page shows');
  r = await fetch(local + '/voice/call-me', { method: 'POST', body: 'key=wrong&To=%2B15550000000', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
  assert.strictEqual(r.status, 403); assert.strictEqual(seen.length, 0); n++; console.log('ok - wrong key places no call');
  r = await fetch(local + '/voice/call-me', { method: 'POST', body: 'key=mango&To=%2B15550000000', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(seen.length, 1);
  assert.strictEqual(seen[0].url, '/2010-04-01/Accounts/ACtest/Calls.json');
  assert.strictEqual(seen[0].form.To, '+919800000000', 'rings only CALL_ME_TO, never a number from the request');
  assert.strictEqual(seen[0].form.From, '+12765550100');
  assert.strictEqual(seen[0].form.Url, 'https://hotline.example.org/voice');
  assert.strictEqual(seen[0].auth, 'Basic ' + Buffer.from('ACtest:test-token').toString('base64'));
  n++; console.log('ok - right key rings your phone with the hotline call');
  r = await fetch(local + '/voice/call-me', { method: 'POST', body: 'key=mango', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
  assert.strictEqual(r.status, 429); assert.strictEqual(seen.length, 1); n++; console.log('ok - at most one call a minute');
  api.close();

  // Link number: points the number's "A call comes in" at /voice through Twilio's API, only when needed.
  const { linkNumber } = require('./server');
  const nums = { voice_url: '', voice_method: 'GET', voice_application_sid: 'APold', trunk_sid: null };
  const calls = [];
  const napi = http.createServer((q, s2) => { let d = ''; q.on('data', (c) => { d += c; }); q.on('end', () => {
    calls.push({ method: q.method, url: q.url, auth: q.headers.authorization, form: Object.fromEntries(new URLSearchParams(d)) });
    s2.writeHead(200, { 'Content-Type': 'application/json' });
    if (q.method === 'GET') return s2.end(JSON.stringify({ incoming_phone_numbers: q.url.includes(encodeURIComponent('+12765550100')) ? [{ sid: 'PNtest', ...nums }] : [] }));
    Object.assign(nums, { voice_url: calls[calls.length - 1].form.VoiceUrl, voice_method: calls[calls.length - 1].form.VoiceMethod, voice_application_sid: 'VoiceApplicationSid' in calls[calls.length - 1].form ? calls[calls.length - 1].form.VoiceApplicationSid : nums.voice_application_sid });
    s2.end('{}'); }); });
  await new Promise((res2) => napi.listen(0, '127.0.0.1', res2));
  process.env.TWILIO_API_BASE = `http://127.0.0.1:${napi.address().port}`;
  assert.strictEqual(await linkNumber.link('http://localhost:3000'), 'no public address'); assert.strictEqual(calls.length, 0);
  n++; console.log('ok - link number does nothing without a public https address');
  assert.strictEqual(await linkNumber.link('https://hotline.example.org'), 'linked');
  assert.strictEqual(calls.length, 2);
  assert.strictEqual(calls[0].url, '/2010-04-01/Accounts/ACtest/IncomingPhoneNumbers.json?PhoneNumber=%2B12765550100');
  assert.strictEqual(calls[1].url, '/2010-04-01/Accounts/ACtest/IncomingPhoneNumbers/PNtest.json');
  assert.deepStrictEqual(calls[1].form, { VoiceUrl: 'https://hotline.example.org/voice', VoiceMethod: 'POST', VoiceApplicationSid: '' });
  assert.strictEqual(calls[1].auth, 'Basic ' + Buffer.from('ACtest:test-token').toString('base64'));
  n++; console.log('ok - link number sets "A call comes in" to /voice with POST');
  assert.strictEqual(await linkNumber.link('https://hotline.example.org/'), 'linked'); assert.strictEqual(calls.length, 3, 'no change when already linked');
  n++; console.log('ok - link number changes nothing when already linked');
  r = await fetch(local + '/voice/health'); assert.strictEqual((await r.json()).number, 'linked');
  n++; console.log('ok - health shows the number is linked');
  process.env.TWILIO_NUMBER = '+12765550199';
  assert(/not found/.test(await linkNumber.link('https://hotline.example.org'))); n++; console.log('ok - link number reports a number not in the account');
  process.env.LINK_NUMBER = 'off';
  assert.strictEqual(await linkNumber.link('https://hotline.example.org'), 'off'); delete process.env.LINK_NUMBER; process.env.TWILIO_NUMBER = '+12765550100';
  n++; console.log('ok - LINK_NUMBER=off turns it off');
  napi.close();
  server.close();
}

if (typeof WebSocket === 'undefined') {
  console.log(`All ${n} conversation tests passed. Server tests skipped: they need Node 22+ (built-in WebSocket).`);
} else {
  serverTests().then(() => { console.log(`All ${n} hotline tests passed.`); process.exit(0); })
    .catch((e) => { console.error(e); process.exit(1); });
}
