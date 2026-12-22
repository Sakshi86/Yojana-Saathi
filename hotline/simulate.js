// Try the hotline without a phone or a Twilio account.
// It plays the part of Twilio Conversation Relay: it asks /voice for the TwiML, opens the /relay WebSocket,
// sends what you type as if the caller had said it, and prints what the hotline would say.
//
//   node hotline/simulate.js                  starts the hotline here and lets you type (Node 22+)
//   node hotline/simulate.js http://host:3000 talks to a hotline that is already running
//
// Type a sentence to "say" it, a key like #1 or #* to "press" it, and /quit to hang up.
const readline = require('readline');

async function main() {
  let base = process.argv[2];
  let srv = null;
  if (!base) {
    process.env.HOTLINE_SILENCE_MS = process.env.HOTLINE_SILENCE_MS || '20000';
    srv = require('./server').server;
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${srv.address().port}`;
  }
  if (typeof WebSocket === 'undefined') { console.error('This needs Node 22 or newer (built-in WebSocket).'); process.exit(1); }

  const res = await fetch(base + '/voice', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'CallSid=CAsimulated000001&From=%2B10000000000' });
  const tw = await res.text();
  const url = (tw.match(/ConversationRelay url="([^"]+)"/) || [])[1];
  console.log(`TwiML from /voice points Conversation Relay to ${url}\n`);

  const ws = new WebSocket(url.replace('&amp;', '&'));
  ws.onopen = () => {
    ws.send(JSON.stringify({ type: 'setup', sessionId: 'VXsim', callSid: 'CAsimulated000001', from: '+10000000000', to: '+10000000001', direction: 'inbound' }));
  };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.type === 'text') console.log(`  Saathi (${m.lang}): ${m.token}`);
    else if (m.type === 'language') console.log(`  [switches to ${m.ttsLanguage}]`);
    else if (m.type === 'end') { console.log('  [call ends]', m.handoffData); ws.close(); }
  };
  ws.onclose = () => { if (srv) srv.close(); process.exit(0); };

  const queue = [];
  const send = (msg) => (ws.readyState === 1 ? ws.send(msg) : queue.push(msg));
  ws.addEventListener('open', () => { while (queue.length) ws.send(queue.shift()); });
  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', (line) => {
    const t = line.trim();
    if (!t) return;
    if (t === '/quit') return ws.close();
    if (/^#[0-9*#]$/.test(t)) send(JSON.stringify({ type: 'dtmf', digit: t[1] }));
    else send(JSON.stringify({ type: 'prompt', voicePrompt: t, lang: 'hi-IN', last: true }));
  });
}

main().catch((e) => { console.error(e); process.exit(1); });
