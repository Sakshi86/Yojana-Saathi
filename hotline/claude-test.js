// Tests for the Claude mode of the hotline: node hotline/claude-test.js
// Uses a fake Claude client that plays back scripted replies, so no API key or network is needed.
const assert = require('assert');
const { AiCall, makeClient, SYSTEM } = require('./claude');
const { handleRelay } = require('./server');
const { SCHEMES, DOCS, APPLY } = require('../data/schemes');

const CATALOG = { schemes: SCHEMES, docs: DOCS, apply: APPLY };
const LANGS = ['hi', 'en', 'mr', 'ta', 'te', 'kn'];
const tick = () => new Promise((r) => setImmediate(r));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// steps: one entry per API call, in order.
//   { text: ['Hello ', 'there'], tools: [{ name, input }], stop: 'end_turn', hang: true, error: Error }
function fakeClient(steps) {
  const calls = [];
  let n = 0;
  const client = {
    beta: {
      messages: {
        stream(params) {
          calls.push(JSON.parse(JSON.stringify(params))); // a copy, since the call keeps adding to its messages
          const step = steps.shift();
          if (!step) throw new Error('no scripted reply left');
          let onText = () => {};
          let aborted = false;
          let fail = null;
          const s = {
            on(ev, cb) { if (ev === 'text') onText = cb; return s; },
            abort() { aborted = true; if (fail) fail(new Error('Request was aborted.')); },
            finalMessage() {
              return new Promise((resolve, reject) => {
                fail = reject;
                (async () => {
                  if (step.error) return reject(step.error);
                  for (const t of step.text || []) { await tick(); if (aborted) return; onText(t); }
                  if (step.hang) return; // waits until aborted
                  await tick();
                  if (aborted) return;
                  const content = [];
                  if ((step.text || []).length) content.push({ type: 'text', text: step.text.join('') });
                  for (const t of step.tools || []) content.push({ type: 'tool_use', id: `toolu_${++n}`, name: t.name, input: t.input });
                  resolve({ role: 'assistant', content, stop_reason: step.stop || ((step.tools || []).length ? 'tool_use' : 'end_turn') });
                })();
              });
            },
          };
          return s;
        },
      },
    },
  };
  return { client, calls };
}

function fakeIo() {
  const io = { tokens: [], langs: [] };
  io.text = (token, last, lang) => io.tokens.push({ token, last, lang });
  io.language = (lang) => io.langs.push(lang);
  return io;
}

// A call that has gone past the language menu (English), ready for Claude.
function englishCall(steps) {
  const f = fakeClient(steps);
  const c = new AiCall({ catalog: CATALOG, langs: LANGS, client: f.client });
  c.start();
  c.dtmf('2');
  return { c, calls: f.calls };
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('without ANTHROPIC_API_KEY there is no client, so the fixed flow runs', () => {
  const saved = process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  assert.strictEqual(makeClient(), null);
  if (saved !== undefined) process.env.ANTHROPIC_API_KEY = saved;
});

test('the recorded menu plays first, and Claude takes over once a language is chosen', () => {
  const { c } = englishCall([]);
  assert.strictEqual(c.active, true);
  assert.strictEqual(c.lang, 'en');
  assert(/English/.test(c.notes[0]) && /asked/.test(c.notes[0]), 'Claude is told what the recorded voice asked');
});

test('Claude finds schemes with the matcher before naming one, and the reply streams word by word', async () => {
  const { c, calls } = englishCall([
    { tools: [{ name: 'find_schemes', input: { state: 'bihar', gender: 'F', age: 45, needs: ['widow'] } }] },
    { text: ['You may qualify for ', 'the Indira Gandhi widow pension.'] },
  ]);
  const io = fakeIo();
  const r = await c.turn('My husband died last year. I am 45 and live in Bihar.', io);
  assert.strictEqual(r.end, false);
  assert(/widow pension/.test(r.spoken));
  assert.deepStrictEqual(io.tokens.map((t) => t.last), [false, false, true], 'words go out as they arrive, then the end of the reply');
  assert(io.tokens.every((t) => t.lang === 'en-IN'));

  const p = calls[0];
  assert.strictEqual(p.model, 'claude-opus-5-6');
  assert.deepStrictEqual(p.output_config, { effort: 'low' });
  assert.strictEqual(p.fallbacks, 'default');
  assert(p.betas.includes('server-side-fallback-2026-07-01'));
  assert.deepStrictEqual(p.cache_control, { type: 'ephemeral' });
  assert.strictEqual(p.system, SYSTEM);
  assert.deepStrictEqual(p.tools.map((t) => t.name), ['find_schemes', 'scheme_details', 'set_language', 'end_call']);
  assert(p.tools.every((t) => t.eager_input_streaming === true));
  assert.strictEqual(p.messages.length, 1);
  assert(/Call started/.test(p.messages[0].content) && /Bihar/.test(p.messages[0].content));

  const second = calls[1].messages;
  assert.deepStrictEqual(second.map((m) => m.role), ['user', 'assistant', 'user']);
  assert.strictEqual(second[1].content[0].type, 'tool_use');
  const result = second[2].content[0];
  assert.strictEqual(result.tool_use_id, second[1].content[0].id);
  assert(!result.is_error);
  const out = JSON.parse(result.content);
  assert.strictEqual(out.schemes[0].id, 'ignwps');
  assert(out.schemes[0].documents.length && out.schemes[0].where_to_apply, 'the best fit comes with documents and where to apply');
  assert(!/₹/.test(result.content), 'amounts are given the way the voice can say them');
  assert.deepStrictEqual(c.messages.map((m) => m.role), ['user', 'assistant', 'user', 'assistant']);
  assert(c.summary().results.includes('ignwps'));
});

test('a tool input outside the allowed values is sent back as an error, not run', async () => {
  const { c, calls } = englishCall([
    { tools: [{ name: 'find_schemes', input: { state: 'atlantis', age: 'old' } }] },
    { text: ['Which state do you live in?'] },
  ]);
  await c.turn('I need help', fakeIo());
  const result = calls[1].messages[2].content[0];
  assert.strictEqual(result.is_error, true);
  assert.deepStrictEqual(c.found, []);
});

test('scheme_details finds a scheme by the name a caller says, and refuses unknown names', async () => {
  const { c, calls } = englishCall([
    { tools: [{ name: 'scheme_details', input: { scheme: 'PM Kisan' } }, { name: 'scheme_details', input: { scheme: 'Free Car Yojana' } }] },
    { text: ['PM Kisan gives farmers money every year.'] },
  ]);
  await c.turn('Tell me about PM Kisan', fakeIo());
  const [a, b] = calls[1].messages[2].content.map((x) => JSON.parse(x.content));
  assert.strictEqual(a.id, 'pm-kisan');
  assert(a.documents.length);
  assert(/No scheme/.test(b.error));
});

test('set_language switches the voice and recognition, and the reply uses the new language', async () => {
  const { c } = englishCall([
    { tools: [{ name: 'set_language', input: { language: 'hi' } }] },
    { text: ['जी, बताइए।'] },
  ]);
  const io = fakeIo();
  await c.turn('Hindi mein baat kijiye', io);
  assert.deepStrictEqual(io.langs, ['hi-IN']);
  assert.strictEqual(c.lang, 'hi');
  assert(io.tokens.every((t) => t.lang === 'hi-IN'));
});

test('end_call ends the call after the goodbye', async () => {
  const { c, calls } = englishCall([{ text: ['Thank you for calling. Goodbye.'], tools: [{ name: 'end_call', input: {} }] }]);
  const r = await c.turn('That is all, thank you', fakeIo());
  assert.strictEqual(r.end, true);
  assert(/Goodbye/.test(r.spoken));
  assert.strictEqual(calls.length, 1, 'no further request after hanging up');
});

test('if the Claude API fails, the caller moves to the step-by-step questions', async () => {
  const { c } = englishCall([{ error: Object.assign(new Error('Overloaded'), { status: 529 }) }]);
  const r = await c.turn('I need a pension', fakeIo());
  assert(r.actions.some((a) => a.type === 'say' && /trouble/.test(a.text)));
  assert.strictEqual(c.active, false);
  const next = c.prompt('I need a pension');
  assert(next.length, 'the fixed flow answers from here');
  assert.strictEqual(c.active, false, 'Claude does not take over again on this call');
});

test('a refusal with nothing said also moves the caller to the step-by-step questions', async () => {
  const { c } = englishCall([{ stop: 'refusal' }]);
  const r = await c.turn('hello', fakeIo());
  assert(r.actions && r.actions.length);
});

test('when the caller interrupts, the reply stops and Claude is told what they heard', async () => {
  const { c, calls } = englishCall([
    { text: ['Let me tell you ', 'about three schemes'], hang: true },
    { text: ['Sorry, go ahead.'] },
  ]);
  const io = fakeIo();
  const first = c.turn('What can I get?', io);
  while (!io.tokens.length) await tick();
  c.interrupt('Let me tell you');
  const r = await first;
  assert(!r.superseded);
  assert.deepStrictEqual(c.messages.map((m) => m.role), ['user'], 'the cut-off reply is not added, and nothing earlier changes');
  await c.turn('Wait, I live in Uttar Pradesh', fakeIo());
  const sent = calls[1].messages;
  assert.deepStrictEqual(sent.map((m) => m.role), ['user', 'user']);
  assert(/They heard only: "Let me tell you"/.test(sent[1].content) && /Uttar Pradesh/.test(sent[1].content));
});

test('a new caller turn stops the one still being answered', async () => {
  const { c } = englishCall([
    { text: ['Thinking '], hang: true },
    { text: ['Here is the answer.'] },
  ]);
  const io = fakeIo();
  const first = c.turn('first question', io);
  while (!io.tokens.length) await tick();
  const second = c.turn('second question', fakeIo());
  assert.deepStrictEqual(await first, { superseded: true });
  assert(/answer/.test((await second).spoken));
});

test('silence while Claude is active gets a gentle prompt, and three in a row end the call', () => {
  const { c } = englishCall([]);
  assert(c.silence().some((a) => a.type === 'say'));
  c.silence();
  assert(c.silence().some((a) => a.type === 'end'));
});

test('over the relay socket, Claude\'s words stream to Twilio and keypad digits arrive as one turn', async () => {
  const f = fakeClient([
    { text: ['Hello, ', 'which state are you in?'] },
    { text: ['Thank you.'] },
  ]);
  const sent = [];
  const handlers = {};
  const ws = { open: true, on: (e, cb) => { handlers[e] = cb; }, send: (s) => sent.push(JSON.parse(s)) };
  const log = console.log; console.log = () => {};
  try {
    handleRelay(ws, { client: f.client, silenceMs: 60000 });
    handlers.message(JSON.stringify({ type: 'setup', callSid: 'CA123456' }));
    handlers.message(JSON.stringify({ type: 'dtmf', digit: '2' }));
    assert(sent.some((m) => m.type === 'language' && m.ttsLanguage === 'en-IN'));
    const before = sent.length;
    handlers.message(JSON.stringify({ type: 'prompt', voicePrompt: 'I am a widow', last: true }));
    await wait(30);
    const streamed = sent.slice(before).filter((m) => m.type === 'text');
    assert.deepStrictEqual(streamed.map((m) => [m.token, m.last]), [['Hello, ', false], ['which state are you in?', false], ['', true]]);
    assert(streamed.every((m) => m.lang === 'en-IN' && m.interruptible));

    handlers.message(JSON.stringify({ type: 'dtmf', digit: '4' }));
    handlers.message(JSON.stringify({ type: 'dtmf', digit: '5' }));
    await wait(1700);
    const last = f.calls[1].messages;
    assert(/pressed 45 on the keypad/.test(last[last.length - 1].content));
  } finally {
    handlers.close();
    console.log = log;
  }
});

(async () => {
  for (const [name, fn] of tests) {
    await fn();
    console.log('ok -', name);
  }
  console.log(`All ${tests.length} Claude hotline tests passed.`);
})().catch((e) => { console.error(e); process.exit(1); });
