// The phone conversation for the Yojana Saathi hotline.
// A pure state machine: it takes what the caller said or pressed and returns what to do next.
// It knows nothing about Twilio, so it can be tested without a phone call (see hotline/test.js).
//
// Actions it returns:
//   { type: 'say', text, lang }   speak this text (lang is a code like 'hi-IN')
//   { type: 'language', lang }    switch speech recognition and the voice to this language
//   { type: 'end', reason }       hang up after the last line has been spoken
//
// It reuses the website's own code: public/parse.js turns speech into answers, public/match.js picks
// the schemes and public/i18n.js holds the questions, so the phone and the app give the same results.

const Parse = require('../public/parse.js');
const { I18N, STATES } = require('../public/i18n.js');
const { matchSchemes } = require('../public/match.js');
const { PHONE, WELCOME, LANG_KEYS, LANG_CODES } = require('./phrases.js');
const { hindiDigits } = require('./numbers.js');

const ORDER = ['state', 'gender', 'age', 'income', 'occ', 'cat'];
const PROMPT = { open: 'open', state: 'state', gender: 'gender', age: 'age', income: 'income', occ: 'occ', cat: 'cat' };
// Keypad choices for questions with a short list of answers.
const KEYPAD = {
  gender: [['1', 'F', 'woman'], ['2', 'M', 'man'], ['3', 'O', 'other']],
  income: [['1', 0, 'inc0'], ['2', 100000, 'inc1'], ['3', 300000, 'inc2']],
  occ: [['1', 'farmer', 'occ_farmer'], ['2', 'labourer', 'occ_labourer'], ['3', 'business', 'occ_business'],
    ['4', 'homemaker', 'occ_homemaker'], ['5', 'student', 'occ_student'], ['6', 'other', 'occ_other']],
  cat: [['1', 'SC', null], ['2', 'ST', null], ['3', 'OBC', null], ['4', 'General', null], ['5', 'Minority', null], ['0', 'skip', 'skip']],
};
const PARSERS = {
  state: Parse.parseState, gender: Parse.parseGender, age: (t) => Parse.parseAge(hindiDigits(t), false),
  income: Parse.parseIncome, occ: Parse.parseOcc, cat: Parse.parseCat,
};
const MAX_SILENCE = 3;

class Call {
  // opts.langs: language ids offered in the menu (default all eight).
  // opts.catalog: { schemes, docs, apply } from data/schemes.js.
  constructor(opts) {
    this.langs = (opts.langs && opts.langs.length ? opts.langs : Object.keys(LANG_KEYS)).filter((l) => LANG_KEYS[l]);
    this.catalog = opts.catalog;
    this.lang = null;
    this.mode = 'lang';
    this.silences = 0;
    this.log = []; // what happened on the call, for the call summary (no audio, no phone numbers)
    this.reset();
  }

  reset() {
    this.profile = {};
    this.tags = [];
    this.hints = [];
    this.misses = {};
    this.lastKey = null;
    this.results = [];
    this.cur = 0;
    this.digits = '';
  }

  // ---------- text helpers ----------
  tr(key, vars) {
    const chain = this.lang === 'mr' ? ['mr', 'hi', 'en'] : this.lang === 'ta' ? ['ta', 'en'] : [this.lang || 'hi', 'en'];
    let s = null;
    for (const l of chain) {
      if (PHONE[l] && PHONE[l][key] !== undefined) { s = PHONE[l][key]; break; }
      if (I18N[l] && I18N[l][key] !== undefined) { s = I18N[l][key]; break; }
    }
    if (s === null) s = key;
    return s.replace(/\{(\w+)\}/g, (_, k) => (vars && vars[k] !== undefined ? vars[k] : ''));
  }
  pick(obj) {
    if (!obj) return '';
    return obj[this.lang] || (this.lang === 'mr' ? obj.hi : obj.en) || obj.en || '';
  }
  code() { return LANG_CODES[this.lang || 'hi']; }
  // Phone voices read "₹6,000" unevenly, so say the word for rupees after the number.
  speakable(text) {
    const word = (PHONE[this.lang] || PHONE.en).rupees;
    return String(text).replace(/₹\s?([\d,]+(?:\.\d+)?)(\s?(?:lakh|crore|लाख|करोड़))?/g, (_, n, unit) => `${n}${unit || ''} ${word}`);
  }
  stop() { return this.lang === 'hi' || this.lang === 'bn' ? '।' : '.'; }
  say(...parts) {
    const text = this.speakable(parts.filter(Boolean).join(' '));
    return { type: 'say', text, lang: this.code() };
  }
  label(key, v) {
    if (key === 'state') {
      const st = STATES.find((x) => x.id === v);
      if (!st) return String(v);
      return st[this.lang] || (this.lang === 'en' || this.lang === 'ta' ? st.en : st.hi);
    }
    if (key === 'age') return `${v} ${this.tr('years')}`;
    if (key === 'cat' && v === 'skip') return '';
    const row = (KEYPAD[key] || []).find((r) => r[1] === v);
    if (row) return row[2] ? this.tr(row[2]) : String(v);
    return String(v);
  }

  // ---------- call start and language menu ----------
  start() {
    this.log.push({ ev: 'start' });
    return [
      { type: 'say', text: WELCOME.hi, lang: LANG_CODES.hi },
      { type: 'say', text: WELCOME.en, lang: LANG_CODES.en },
      ...this.menu(),
    ];
  }
  menu() {
    this.mode = 'lang';
    // Each line is spoken in its own language, so every caller hears their language named in it.
    return this.langs.map((l) => ({ type: 'say', text: PHONE[l].menu, lang: LANG_CODES[l] }));
  }
  chooseLang(l) {
    if (!this.langs.includes(l)) return this.menu();
    this.lang = l;
    this.log.push({ ev: 'lang', lang: l });
    return [{ type: 'language', lang: LANG_CODES[l] }, ...this.ask('open')];
  }

  // ---------- questions ----------
  ask(key, prefix) {
    this.mode = key;
    this.digits = '';
    return [this.say(prefix, this.tr(PROMPT[key]))];
  }
  // A short version used after a miss or a silence: the question again plus the keypad choices.
  askWithKeys(key, lead) {
    this.mode = key;
    this.digits = '';
    const parts = [lead, this.tr(PROMPT[key])];
    if (KEYPAD[key]) parts.push(...KEYPAD[key].map(([d, v, lbl]) => this.tr('press', { x: lbl ? this.tr(lbl) : v, n: d })));
    if (key === 'age') parts.push(this.tr('agekeys'));
    if (key === 'state') parts.push(this.tr('statehint'));
    return [this.say(...parts)];
  }
  missing(k) { return k === 'income' ? this.profile.incomeMin === undefined : this.profile[k] === undefined; }
  next(prefix) {
    const k = ORDER.find((x) => this.missing(x));
    return k ? this.ask(k, prefix) : this.showResults(prefix);
  }
  accept(key, v) {
    this.silences = 0;
    this.log.push({ ev: 'answer', key, v: key === 'open' ? { tags: v.tags } : v });
    if (key === 'open') {
      this.tags = v.tags || [];
      this.hints = v.hints || [];
      for (const k of ['state', 'gender', 'age', 'occ']) if (v[k] !== undefined && v[k] !== null) this.profile[k] = v[k];
      this.lastKey = 'open';
      this.openSet = ['state', 'gender', 'age', 'occ'].filter((k) => v[k] !== undefined && v[k] !== null);
      // Say back what we picked up, so the caller knows they were understood.
      const heard = ['state', 'gender', 'age', 'occ'].filter((k) => v[k] !== undefined && v[k] !== null).map((k) => this.label(k, v[k]));
      return this.next(heard.length ? this.tr('noted', { x: heard.join(', ') }) : null);
    }
    if (key === 'income') this.profile.incomeMin = v; else this.profile[key] = v;
    this.lastKey = key;
    const said = this.label(key, v);
    return this.next(said ? this.tr('noted', { x: said }) : null);
  }
  // The caller said "no" or "wrong" right after we repeated their last answer: ask that question again.
  undo() {
    const k = this.lastKey;
    if (!k) return null;
    if (k === 'open') {
      // Forget everything picked up from the first answer and ask it again.
      for (const f of this.openSet || []) delete this.profile[f];
      this.tags = []; this.hints = []; this.openSet = [];
      this.lastKey = null;
      this.log.push({ ev: 'undo', key: 'open' });
      return this.ask('open', this.tr('fix'));
    }
    if (k === 'income') delete this.profile.incomeMin; else delete this.profile[k];
    this.lastKey = null;
    this.log.push({ ev: 'undo', key: k });
    return this.ask(k, this.tr('fix'));
  }
  miss(key) {
    this.misses[key] = (this.misses[key] || 0) + 1;
    const n = this.misses[key];
    if (key === 'open') return this.next(); // the open question is optional: go on to the questions
    if (key === 'state' && n >= 3) { this.profile.state = null; return this.next(this.tr('skipstate')); }
    if (key === 'cat' && n >= 3) return this.accept('cat', 'skip');
    return this.askWithKeys(key, this.tr('miss'));
  }

  // ---------- results ----------
  showResults(prefix) {
    const c = this.catalog;
    const res = matchSchemes({ ...this.profile, tags: this.tags, hints: this.hints }, c.schemes).slice(0, 8);
    this.results = res.map((x) => ({
      id: x.id, name: x.name, benefit: x.benefit,
      docs: (x.docs || []).map((d) => c.docs[d]).filter(Boolean),
      apply: c.apply[x.apply],
    }));
    this.cur = 0;
    this.log.push({ ev: 'results', ids: this.results.map((r) => r.id) });
    if (!this.results.length) {
      this.mode = 'endq';
      return [this.say(prefix, this.tr('nomatch'), this.tr('portalsay')), this.say(this.tr('anything'), this.tr('endopts'))];
    }
    this.mode = 'results';
    const count = this.results.length === 1 ? this.tr('countone') : this.tr('count', { n: this.results.length });
    return [this.say(prefix, count), ...this.readScheme()];
  }
  readScheme() {
    const r = this.results[this.cur];
    const docs = r.docs.map((d) => this.pick(d)).join(', ');
    return [
      this.say(this.results.length > 1 ? this.tr('num', { n: this.cur + 1 }) : null, `${this.pick(r.name)}${this.stop()}`, `${this.tr('youget')}: ${this.pick(r.benefit)}`),
      this.say(`${this.tr('youneed')}: ${docs}${this.stop()}`, `${this.tr('goto')}: ${this.pick(r.apply)}${this.stop()}`),
      this.say(this.cur < this.results.length - 1 ? this.tr('moreopts') : null),
    ].filter((a) => a.text).concat(this.cur >= this.results.length - 1 ? this.finish() : []);
  }
  finish() {
    this.mode = 'endq';
    return [this.say(this.results.length > 1 ? this.tr('done') : null, this.tr('confirm'), this.tr('portalsay')), this.say(this.tr('anything'), this.tr('endopts'))];
  }
  nextScheme() {
    if (this.cur < this.results.length - 1) { this.cur++; return this.readScheme(); }
    return this.finish();
  }
  bye() {
    this.mode = 'bye';
    this.log.push({ ev: 'end' });
    return [this.say(this.tr('bye')), { type: 'end', reason: 'done' }];
  }
  restart() {
    this.reset();
    this.log.push({ ev: 'restart' });
    return this.ask('open');
  }

  // ---------- input ----------
  // text: what speech recognition heard. Returns a list of actions.
  prompt(text) {
    text = String(text || '').trim();
    if (!text) return [];
    this.silences = 0;
    const m = this.mode;
    if (m === 'bye') return [];

    if (m === 'lang') {
      const l = Parse.parseLang(text);
      return l ? this.chooseLang(l) : this.menu();
    }

    if (m === 'results' || m === 'endq') return this.resultsCommand(text);

    // A question is open. Try the answer first, then the spoken commands.
    if (m === 'open') {
      const v = Parse.extractOpen(text, this.catalog.schemes);
      if (v) return this.accept('open', v);
    } else {
      const v = PARSERS[m](text);
      if (v !== null && v !== undefined) return this.accept(m, v);
    }
    const cmd = Parse.parseCommand(text);
    if (cmd === 'repeat' || cmd === 'slow') return this.ask(m);
    if (cmd === 'restart') return this.restart();
    if (cmd === 'lang') return this.menu();
    if (cmd === 'stop') return this.bye();
    if (cmd === 'no') { const u = this.undo(); if (u) return u; }
    return this.miss(m);
  }

  resultsCommand(text) {
    const cmd = Parse.parseCommand(text);
    if (this.mode === 'endq') {
      if (cmd === 'yes' || cmd === 'restart') return this.restart();
      if (cmd === 'no' || cmd === 'stop') return this.bye();
      if (cmd === 'repeat' && this.results.length) { this.mode = 'results'; return this.readScheme(); }
      if (cmd === 'lang') return this.menu();
      return [this.say(this.tr('miss'), this.tr('endopts'))];
    }
    if (cmd === 'next' || cmd === 'yes') return this.nextScheme();
    if (cmd === 'repeat' || cmd === 'slow' || cmd === 'apply') return this.readScheme();
    if (cmd === 'restart') return this.restart();
    if (cmd === 'lang') return this.menu();
    if (cmd === 'stop' || cmd === 'no') return this.bye();
    return [this.say(this.tr('miss'), this.tr('moreopts'))];
  }

  // A key on the phone's keypad.
  dtmf(d) {
    d = String(d || '');
    this.silences = 0;
    const m = this.mode;
    if (m === 'bye') return [];
    if (m === 'lang') {
      const l = Object.keys(LANG_KEYS).find((k) => LANG_KEYS[k] === d);
      return l ? this.chooseLang(l) : this.menu();
    }
    if (m === 'results') {
      if (d === '1') return this.nextScheme();
      if (d === '2') return this.readScheme();
      if (d === '9') return this.restart();
      if (d === '0') return this.bye();
      return [this.say(this.tr('moreopts'))];
    }
    if (m === 'endq') {
      if (d === '1') return this.restart();
      if (d === '2' || d === '0') return this.bye();
      return [this.say(this.tr('endopts'))];
    }
    if (m === 'age') {
      if (d === '*') { this.digits = ''; return []; }
      if (/\d/.test(d)) this.digits += d;
      // Hash ends the number; three digits is the most an age can have.
      if (d === '#' || this.digits.length === 3) {
        const n = parseInt(this.digits, 10);
        this.digits = '';
        if (n >= 1 && n <= 110) return this.accept('age', n);
        return this.miss('age');
      }
      return [];
    }
    if (KEYPAD[m]) {
      const row = KEYPAD[m].find((r) => r[0] === d);
      return row ? this.accept(m, row[1]) : this.askWithKeys(m, this.tr('miss'));
    }
    if (m === 'open') return this.next(); // any key skips the open question
    if (m === 'state') return this.askWithKeys('state', null);
    return [];
  }

  // No answer for a while. The server calls this after its timer runs out.
  silence() {
    if (this.mode === 'bye') return [];
    // The caller typed an age and paused without pressing hash: take the number.
    if (this.mode === 'age' && this.digits) {
      const n = parseInt(this.digits, 10);
      this.digits = '';
      if (n >= 1 && n <= 110) return this.accept('age', n);
    }
    this.silences++;
    if (this.silences >= MAX_SILENCE) return [this.say(this.tr('still')), ...this.bye()];
    if (this.mode === 'lang') return this.menu();
    if (this.mode === 'results') return [this.say(this.tr('silence'), this.tr('moreopts'))];
    if (this.mode === 'endq') return [this.say(this.tr('silence'), this.tr('endopts'))];
    if (this.mode === 'open') return this.next(this.tr('silence'));
    return this.askWithKeys(this.mode, this.tr('silence'));
  }

  // A short record of the call with no personal details, for the call log.
  summary() {
    return { lang: this.lang, tags: this.tags, results: this.results.map((r) => r.id), steps: this.log.length };
  }
}

module.exports = { Call, ORDER, KEYPAD };
