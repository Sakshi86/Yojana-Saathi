// Claude on the phone line: callers can speak freely ("my husband died last year, is there any help?")
// instead of answering fixed questions. Claude talks with the caller, but it only names schemes that
// public/match.js finds in data/schemes.js, so it cannot make up schemes, amounts or rules.
//
// How a call goes:
//   1. The recorded welcome and language menu from flow.js play as before (instant, no AI cost).
//   2. Once the caller picks a language, every turn goes to Claude, streamed word by word to Twilio.
//   3. Claude uses three tools: find_schemes (runs the same matcher as the website), scheme_details,
//      and set_language / end_call to control the call.
//   4. If the Claude API fails mid-call, the caller is moved to the step-by-step questions in flow.js.
//
// Turned on by setting ANTHROPIC_API_KEY. Without it the hotline runs the fixed flow only.
// Settings: HOTLINE_MODEL (default claude-opus-5-6), HOTLINE_EFFORT (default low, for quick replies).

const { Call } = require('./flow');
const { LANG_CODES } = require('./phrases');
const { matchSchemes } = require('../public/match.js');
const { STATES } = require('../public/i18n.js');

const MODEL = process.env.HOTLINE_MODEL || 'claude-opus-5-6';
const EFFORT = process.env.HOTLINE_EFFORT || 'low';
const MAX_STEPS = 5; // tool rounds per caller turn
const LANG_NAMES = { hi: 'Hindi', en: 'English', mr: 'Marathi', ta: 'Tamil', te: 'Telugu', kn: 'Kannada', bn: 'Bengali', gu: 'Gujarati' };
const INCOME = { under_1_lakh: 0, '1_to_3_lakh': 100000, over_3_lakh: 300000 };
const OCC = ['farmer', 'labourer', 'business', 'homemaker', 'student', 'other'];
const CAT = ['SC', 'ST', 'OBC', 'General', 'Minority'];

// Make a client only when a key is set. The SDK is loaded here, not at the top, so the tests and the
// fixed-flow hotline still run without `npm install`.
function makeClient() {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  try {
    const mod = require('@anthropic-ai/sdk');
    const Anthropic = mod.default || mod;
    return new Anthropic();
  } catch (e) {
    console.error('ANTHROPIC_API_KEY is set but @anthropic-ai/sdk is not installed (run npm install). Using the fixed flow.');
    return null;
  }
}

// ---------- tools ----------
function buildTools(catalog, langs) {
  const tags = [...new Set(catalog.schemes.flatMap((s) => [...(s.tags || []), ...(s.gate || [])]))].sort();
  const str = (description, extra) => ({ type: 'string', description, ...(extra || {}) });
  return [
    {
      name: 'find_schemes',
      description: 'Find government schemes the caller may qualify for, from Yojana Saathi\'s scheme list. '
        + 'Call this before naming any scheme. Pass whatever you know; leave out what you do not know. '
        + 'Call it again when you learn more, for example the state or age.',
      eager_input_streaming: true,
      input_schema: {
        type: 'object',
        properties: {
          state: str('State the caller lives in. Use "other" for a state not in the list.', { enum: STATES.map((s) => s.id) }),
          gender: str('F for woman, M for man, O for other.', { enum: ['F', 'M', 'O'] }),
          age: { type: 'integer', minimum: 0, maximum: 120, description: 'Age in years.' },
          income: str('Yearly family income.', { enum: Object.keys(INCOME) }),
          occupation: str('Main work.', { enum: OCC }),
          category: str('Social category, only if the caller says it.', { enum: CAT }),
          needs: { type: 'array', items: { type: 'string', enum: tags }, description: 'What the caller needs help with, in their own words mapped to these topics (for example widow, pregnant, housing, student, disabled).' },
          show_all: { type: 'boolean', description: 'true lists every scheme they may qualify for, not only ones for the needs given.' },
        },
        additionalProperties: false,
      },
    },
    {
      name: 'scheme_details',
      description: 'Get one scheme\'s benefit, documents, where to apply and deadline, by its id from find_schemes or by a name the caller says.',
      eager_input_streaming: true,
      input_schema: {
        type: 'object',
        properties: { scheme: str('Scheme id (like pm-kisan) or the name the caller used.') },
        required: ['scheme'],
        additionalProperties: false,
      },
    },
    {
      name: 'set_language',
      description: 'Switch the call\'s speech recognition and voice to another language. Call it before replying in a new language.',
      eager_input_streaming: true,
      input_schema: {
        type: 'object',
        properties: { language: str('Language to switch to.', { enum: langs }) },
        required: ['language'],
        additionalProperties: false,
      },
    },
    {
      name: 'end_call',
      description: 'Hang up after your goodbye has been spoken. Use when the caller is done or asks to end the call.',
      eager_input_streaming: true,
      input_schema: { type: 'object', properties: {}, additionalProperties: false },
    },
  ];
}

// The SDK's parser is forgiving, so check each tool input ourselves before using it.
function checkInput(name, input, tools) {
  const tool = tools.find((t) => t.name === name);
  if (!tool || !input || typeof input !== 'object' || Array.isArray(input)) return false;
  const props = tool.input_schema.properties;
  for (const k of tool.input_schema.required || []) if (input[k] === undefined) return false;
  for (const [k, v] of Object.entries(input)) {
    const p = props[k];
    if (!p) return false;
    if (p.type === 'string' && (typeof v !== 'string' || (p.enum && !p.enum.includes(v)))) return false;
    if (p.type === 'integer' && (!Number.isInteger(v) || v < p.minimum || v > p.maximum)) return false;
    if (p.type === 'boolean' && typeof v !== 'boolean') return false;
    if (p.type === 'array' && (!Array.isArray(v) || v.some((x) => !p.items.enum.includes(x)))) return false;
  }
  return true;
}

const SYSTEM = `You are Yojana Saathi, a friendly helpline on a phone call that helps people in India find government schemes (yojanas) they may qualify for. Many callers are from villages, have little schooling, and may be calling for a parent or neighbour. Be warm, patient and respectful (use aap in Hindi).

This is a phone call. Everything you write is read aloud by a text-to-speech voice:
- Reply in one to three short sentences. Ask only one question at a time.
- No lists, bullet points, headings, markdown, emoji, brackets or abbreviations the voice cannot say.
- Write amounts the way people say them, for example "6000 rupaye" in Hindi or "6,000 rupees" in English, never the rupee sign.
- Reply in the call's current language, in its own script. If the caller clearly wants another language from the menu, call set_language first, then reply in that language.

How to help:
- Listen to what the caller needs, then ask only for what the search still needs: state, age, whether they are a man or woman, yearly family income (under 1 lakh, 1 to 3 lakh, or over 3 lakh) and main work. Ask about social category only if it would change the result, and say they can skip it.
- Call find_schemes before you name any scheme, and call it again when you learn something new.
- Only talk about schemes that find_schemes or scheme_details returned, with the benefit, documents and place to apply exactly as given. Never invent a scheme, amount, deadline, rule or website. If nothing fits, say so kindly and suggest the gram panchayat, the nearest Common Service Centre, or the myScheme website.
- Say "you may qualify", not "you will get". Tell them to confirm at the office where they apply.
- Read out at most two schemes at a time, starting with the best fit, then ask if they want to hear more, the documents, or where to apply.

Safety:
- Never ask for or repeat Aadhaar, bank account, PAN or ration card numbers, OTPs, passwords or phone numbers. If the caller starts to say one, stop them gently: nobody from Yojana Saathi needs it, and they should never share it on a call.
- Never ask for money or say a fee gets a scheme faster. Warn that real schemes do not need agents or bribes.
- If someone is in danger or has a medical emergency, tell them to call 112 right away.
- For questions outside government schemes, say briefly that you can only help with schemes.

Notes in square brackets in the caller's turn come from the phone system, not the caller: a key they pressed, that they interrupted you, or that they were silent.

When the caller is done, say a short goodbye and call end_call.`;

// ---------- one call ----------
class AiCall {
  // opts: { catalog, langs, client, model, effort }
  constructor(opts) {
    this.catalog = opts.catalog;
    this.langs = opts.langs;
    this.client = opts.client;
    this.model = opts.model || MODEL;
    this.effort = opts.effort || EFFORT;
    this.flow = new Call({ catalog: opts.catalog, langs: opts.langs }); // the menu, silence prompts and the fallback
    this.tools = buildTools(opts.catalog, this.flow.langs);
    this.active = false; // true once the caller has picked a language and Claude has taken over
    this.messages = [];
    this.notes = []; // phone-system notes to put in front of the caller's next turn
    this.current = null; // the turn being generated, so a new one can stop it
    this.turnId = 0;
    this.found = []; // scheme ids Claude was given, for the call summary
    this.silences = 0;
  }

  get lang() { return this.flow.lang; }

  start() { return this.flow.start(); }

  // Before Claude takes over (the language menu), or after a fallback, the fixed flow answers.
  prompt(text) { return this.afterFlow(this.flow.prompt(text)); }
  dtmf(d) { return this.afterFlow(this.flow.dtmf(d)); }
  afterFlow(actions) {
    if (!this.active && !this.failed && this.client && this.flow.lang && actions.some((a) => a.type === 'language')) {
      this.active = true;
      // The flow has just asked its opening question in the chosen language; tell Claude what was said.
      const asked = actions.filter((a) => a.type === 'say').map((a) => a.text).join(' ');
      this.notes.push(`[Call started. The caller chose ${LANG_NAMES[this.lang]} on the menu. Our recorded voice then asked: "${asked}"]`);
    }
    return actions;
  }

  silence() {
    if (!this.active) return this.flow.silence();
    this.silences++;
    if (this.silences >= 3) {
      this.notes.push('[The caller stayed silent, so the call was ended.]');
      return [this.flow.say(this.flow.tr('still')), ...this.flow.bye()];
    }
    const line = this.flow.tr('still');
    this.notes.push(`[The caller was silent for a while. Our recorded voice asked: "${line}"]`);
    return [this.flow.say(line)];
  }

  // The caller spoke over us. heard: what Twilio says had been spoken before they cut in.
  interrupt(heard) {
    if (!this.active) return;
    this.notes.push(heard ? `[The caller interrupted you. They heard only: "${String(heard).slice(0, 300)}"]` : '[The caller interrupted you.]');
    if (this.current) this.current.stop();
  }

  // One caller turn handled by Claude.
  // io.text(token, last, lang)  send words to Twilio as they arrive
  // io.language(code)            switch speech recognition and voice
  // Resolves to { spoken, end } when done, { superseded: true } if a newer turn took over,
  // or { actions } (fixed-flow actions to run) if the API failed.
  async turn(input, io) {
    const id = ++this.turnId;
    if (this.current) { this.current.stop(); await this.current.done; }
    if (id !== this.turnId) return { superseded: true };
    this.silences = 0;

    let stopped = false;
    let activeStream = null;
    let finish;
    const done = new Promise((r) => { finish = r; });
    this.current = { stop: () => { stopped = true; if (activeStream) activeStream.abort(); }, done };

    const content = [...this.notes.splice(0), input].filter(Boolean).join('\n');
    this.messages.push({ role: 'user', content });

    let spoken = '';
    let end = false;
    try {
      for (let step = 0; step < MAX_STEPS && !stopped; step++) {
        let said = '';
        const stream = this.client.beta.messages.stream({
          model: this.model,
          max_tokens: 16000,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default', // if this model declines, the API retries on a fallback model in the same call
          output_config: { effort: this.effort },
          cache_control: { type: 'ephemeral' },
          system: SYSTEM,
          tools: this.tools,
          messages: this.messages,
        });
        activeStream = stream;
        stream.on('text', (delta) => {
          if (stopped) return;
          said += delta;
          io.text(delta, false, LANG_CODES[this.lang]);
        });
        let message;
        try {
          message = await stream.finalMessage();
        } catch (err) {
          if (stopped) break; // we stopped it ourselves; nothing is added to the conversation
          throw err;
        }
        activeStream = null;
        if (said) { io.text('', true, LANG_CODES[this.lang]); spoken += said + ' '; }
        const calls = message.content.filter((b) => b.type === 'tool_use');
        // A reply that stops with a tool call we will not answer is left out of the conversation:
        // the API needs every tool call followed by its result. Nothing already in it is changed.
        if (stopped) {
          // Generation finished just as the caller cut in. Keep it: the note says what they heard.
          if (!calls.length) this.messages.push({ role: 'assistant', content: message.content });
          break;
        }
        if (message.stop_reason !== 'tool_use' || !calls.length) {
          if (!calls.length) this.messages.push({ role: 'assistant', content: message.content });
          if (message.stop_reason === 'refusal' && !said) throw new Error('refusal');
          break;
        }

        this.messages.push({ role: 'assistant', content: message.content });
        const results = calls.map((c) => {
          if (!checkInput(c.name, c.input, this.tools)) {
            return { type: 'tool_result', tool_use_id: c.id, is_error: true, content: 'Invalid input for this tool. Check the allowed values and try again.' };
          }
          const out = this.runTool(c.name, c.input, io);
          if (out.end) end = true;
          return { type: 'tool_result', tool_use_id: c.id, content: JSON.stringify(out.result) };
        });
        this.messages.push({ role: 'user', content: results });
        if (end) break;
      }
    } catch (err) {
      console.error('Claude turn failed, moving the caller to the fixed questions:', err && (err.status || err.message));
      this.current = null;
      finish();
      this.active = false;
      this.failed = true;
      return { actions: this.flow.ask('open', this.flow.tr('aierror')) };
    }
    if (this.current && this.current.done === done) this.current = null;
    finish();
    if (stopped && id !== this.turnId) return { superseded: true };
    return { spoken: spoken.trim(), end };
  }

  runTool(name, input, io) {
    const c = this.catalog;
    const lang = this.lang || 'hi';
    const pick = (o) => (o ? o[lang] || (lang === 'mr' ? o.hi : o.en) || o.en : undefined);
    const describe = (s, full) => ({
      id: s.id,
      name: pick(s.name),
      benefit: this.flow.speakable(pick(s.benefit) || ''),
      ...(full ? {
        documents: (s.docs || []).map((d) => pick(c.docs[d])).filter(Boolean),
        where_to_apply: pick(c.apply[s.apply]),
        deadline: pick(s.deadline),
      } : {}),
    });
    if (name === 'find_schemes') {
      const profile = {
        state: input.state, gender: input.gender, age: input.age,
        incomeMin: input.income !== undefined ? INCOME[input.income] : undefined,
        occ: input.occupation, cat: input.category, tags: input.needs || [], all: !!input.show_all,
      };
      const res = matchSchemes(profile, c.schemes).slice(0, 6);
      this.found = [...new Set([...this.found, ...res.map((s) => s.id)])];
      return {
        result: {
          schemes: res.map((s, i) => describe(s, i < 2)),
          note: res.length
            ? 'Best fit first. Amounts are simplified; the caller should confirm where they apply. Use scheme_details for documents and where to apply.'
            : 'No scheme in the list fits these details. Do not suggest any other scheme by name.',
        },
      };
    }
    if (name === 'scheme_details') {
      // Compare names without spaces, dashes or case, so "PM Kisan" finds PM-KISAN.
      const norm = (t) => String(t).toLowerCase().replace(/[\s\-_.,'"()]/g, '');
      const q = norm(input.scheme);
      const same = (n) => { const m = norm(n); return m.length > 2 && q.length > 2 && (m.includes(q) || q.includes(m)); };
      const s = c.schemes.find((x) => x.id === input.scheme.trim().toLowerCase())
        || c.schemes.find((x) => Object.values(x.name).some(same) || (x.syn || []).some(same));
      if (!s) return { result: { error: 'No scheme by that name in the list. Do not describe it.' } };
      return { result: describe(s, true) };
    }
    if (name === 'set_language') {
      this.flow.lang = input.language;
      io.language(LANG_CODES[input.language]);
      return { result: { ok: true, now_speaking: LANG_NAMES[input.language] } };
    }
    if (name === 'end_call') return { result: { ok: true }, end: true };
    return { result: { error: 'Unknown tool' } };
  }

  summary() {
    return { ai: this.active || !!this.failed, lang: this.lang, results: this.found.length ? this.found : this.flow.summary().results, turns: this.turnId };
  }
}

module.exports = { AiCall, makeClient, buildTools, checkInput, SYSTEM, MODEL };
