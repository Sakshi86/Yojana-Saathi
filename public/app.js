// Yojana Saathi front end: voice flow, parsers, error handling and results.
// Speech uses the browser's built-in Web Speech API, so no API key is needed.
(function () {
  'use strict';
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const $ = (id) => document.getElementById(id);
  const LANGS = [
    { id: 'hi', name: 'हिन्दी', code: 'hi-IN' }, { id: 'en', name: 'English', code: 'en-IN' },
    { id: 'mr', name: 'मराठी', code: 'mr-IN' }, { id: 'ta', name: 'தமிழ்', code: 'ta-IN' },
  ];
  const ORDER = ['state', 'gender', 'age', 'income', 'occ', 'cat'];
  const S = { lang: 'hi', profile: {}, tags: [], hints: [], token: 0, rate: 1, mode: 'start', results: [], shown: 3, cur: 0, micBlocked: false, noCount: {}, rec: null, schemes: [] };

  // ---------- text helpers ----------
  function tr(key, vars) {
    const chain = S.lang === 'mr' ? ['mr', 'hi', 'en'] : S.lang === 'ta' ? ['ta', 'en'] : [S.lang, 'en'];
    let s = key;
    for (const l of chain) { if (I18N[l] && I18N[l][key] !== undefined) { s = I18N[l][key]; break; } }
    return s.replace(/\{(\w+)\}/g, (_, k) => (vars && vars[k] !== undefined ? vars[k] : ''));
  }
  const pick = (obj) => obj[S.lang] || (S.lang === 'mr' ? obj.hi : obj.en) || obj.en;
  const langCode = (id) => LANGS.find((l) => l.id === (id || S.lang)).code;
  const setPrompt = (t) => { $('prompt').textContent = t; };
  const setStatus = (t) => { $('status').textContent = t || ''; };
  const setMic = (on) => $('mic').classList.toggle('listening', !!on);
  const stateName = (id) => { const st = STATES.find((x) => x.id === id); return st ? (S.lang === 'en' || S.lang === 'ta' ? st.en : st.hi) : id; };

  // ---------- speech out ----------
  let voices = [];
  if ('speechSynthesis' in window) { voices = speechSynthesis.getVoices(); speechSynthesis.onvoiceschanged = () => { voices = speechSynthesis.getVoices(); }; }
  function speak(text, langId) {
    return new Promise((resolve) => {
      if (!('speechSynthesis' in window)) return resolve();
      speechSynthesis.cancel();
      const code = langCode(langId);
      const u = new SpeechSynthesisUtterance(text);
      u.lang = code; u.rate = S.rate;
      const v = voices.find((x) => x.lang === code) || voices.find((x) => x.lang.slice(0, 2) === code.slice(0, 2));
      if (v) u.voice = v;
      let done = false, timer;
      const fin = () => { if (!done) { done = true; clearTimeout(timer); resolve(); } };
      u.onend = fin; u.onerror = fin;
      timer = setTimeout(fin, Math.max(2500, text.length * 130) / S.rate);
      speechSynthesis.speak(u);
    });
  }
  const say = (text, langId) => { setStatus(text); return speak(text, langId); };

  // ---------- speech in ----------
  // Resolves { text, conf, reason }. reason: ok | silence | blocked | aborted | error | nomic
  function listen() {
    return new Promise((resolve) => {
      if (!SR || S.micBlocked) return resolve({ text: '', conf: 1, reason: S.micBlocked ? 'blocked' : 'nomic' });
      const rec = new SR();
      S.rec = rec; rec.lang = langCode(); rec.interimResults = true; rec.maxAlternatives = 1;
      let finalText = '', conf = 1, settled = false, silenceTimer;
      const finish = (reason) => {
        if (settled) return; settled = true; clearTimeout(silenceTimer); setMic(false);
        try { rec.stop(); } catch (e) { /* ignore */ }
        if (S.rec === rec) S.rec = null;
        resolve({ text: finalText.trim(), conf, reason });
      };
      rec.onresult = (e) => {
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) { finalText += r[0].transcript + ' '; conf = r[0].confidence || 1; } else interim += r[0].transcript;
        }
        $('transcript').textContent = (finalText + interim).trim(); // live transcript so a helper can check
        if (e.results[e.results.length - 1].isFinal) finish('ok');
      };
      rec.onerror = (e) => {
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { S.micBlocked = true; finish('blocked'); }
        else if (e.error === 'no-speech') finish('silence');
        else if (e.error === 'aborted') finish('aborted');
        else finish('error');
      };
      rec.onend = () => finish(finalText ? 'ok' : 'silence');
      silenceTimer = setTimeout(() => finish('silence'), 8000); // 8 seconds of silence
      $('transcript').textContent = ''; setMic(true);
      try { rec.start(); } catch (e) { finish('error'); }
    });
  }
  function newToken() {
    S.token += 1;
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    if (S.rec) { try { S.rec.abort(); } catch (e) { /* ignore */ } }
    setMic(false);
    return S.token;
  }

  // ---------- parsers (spoken text -> value, or null) ----------
  const has = (s, list) => list.some((w) => s.includes(w));
  const NUM = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  function parseState(t) {
    const s = ' ' + t.toLowerCase() + ' ';
    const hit = STATES.find((st) => s.includes(st.en.toLowerCase()) || s.includes(st.hi) || st.alt.some((a) => s.includes(a)));
    return hit ? hit.id : null;
  }
  function parseGender(t) {
    const s = t.toLowerCase();
    if (/woman|women|female|mahila|aurat|ladki|महिला|औरत|स्त्री|பெண்/.test(s)) return 'F';
    if (/\bman\b|\bmale\b|purush|aadmi|पुरुष|आदमी|ஆண்/.test(s)) return 'M';
    if (/other|अन्य/.test(s)) return 'O';
    return null;
  }
  function parseAge(t) {
    const s = t.toLowerCase();
    const m = s.match(/\d{1,3}/);
    if (m) { const n = parseInt(m[0], 10); return n >= 1 && n <= 110 ? n : null; }
    let total = 0, found = false;
    for (const w of s.split(/[\s-]+/)) { if (NUM[w] !== undefined) { total += NUM[w]; found = true; } }
    return found && total >= 1 && total <= 110 ? total : null;
  }
  function parseIncome(t) {
    const s = t.toLowerCase();
    if (/1\s*(to|-|se)\s*3|ek se teen|एक से तीन|1 से 3|between/.test(s)) return 100000;
    if (/less|under|below|kam|कम/.test(s)) return 0;
    if (/more|above|over|zyada|jyada|ज़्यादा|ज्यादा/.test(s)) return 300000;
    const m = s.match(/(\d+(\.\d+)?)/);
    if (m) { const n = parseFloat(m[1]); return n <= 1 ? 0 : n <= 3 ? 100000 : 300000; }
    return null;
  }
  function parseOcc(t) {
    const s = t.toLowerCase();
    if (has(s, ['farmer', 'kisan', 'kheti', 'किसान', 'खेती', 'शेतकरी', 'விவசாய'])) return 'farmer';
    if (has(s, ['labour', 'mazdoor', 'majdoor', 'daily', 'दिहाड़ी', 'मज़दूर', 'मजदूर', 'कामगार', 'தொழிலாளி'])) return 'labourer';
    if (has(s, ['shop', 'business', 'dukan', 'vendor', 'thela', 'दुकान', 'व्यवसाय', 'व्यापार', 'தொழில்'])) return 'business';
    if (has(s, ['home', 'housewife', 'ghar', 'gharelu', 'गृहिणी', 'घर', 'இல்லத்தரசி'])) return 'homemaker';
    if (has(s, ['student', 'padhai', 'vidyarthi', 'छात्र', 'विद्यार्थी', 'மாணவ'])) return 'student';
    if (has(s, ['other', 'koi nahi', 'अन्य'])) return 'other';
    return null;
  }
  function parseCat(t) {
    const s = ' ' + t.toLowerCase() + ' ';
    if (/\bsc\b|scheduled caste|dalit|अनुसूचित जाति/.test(s)) return 'SC';
    if (/\bst\b|tribal|adivasi|आदिवासी|अनुसूचित जनजाति/.test(s)) return 'ST';
    if (/obc|पिछड़ा|पिछडा/.test(s)) return 'OBC';
    if (/general|jenral|सामान्य/.test(s)) return 'General';
    if (/minority|muslim|christian|sikh|अल्पसंख्यक/.test(s)) return 'Minority';
    if (/skip|nahi|nahin|no|छोड़|नहीं/.test(s)) return 'skip';
    return null;
  }
  function parseYN(t) {
    const s = ' ' + t.toLowerCase() + ' ';
    if (/ no | nahi | nahin | nope |नहीं|नही|नाही|இல்லை/.test(s)) return false;
    if (/ yes | yeah | haan | han | ha | ji | ok | okay | sahi | right | correct | ho | hoy |हाँ|हां|जी|सही|होय|ஆம்/.test(s)) return true;
    return null;
  }
  function parseLang(t) {
    const s = t.toLowerCase();
    if (/hindi|हिन्दी|हिंदी|ஹிந்தி/.test(s)) return 'hi';
    if (/english|अंग्रेज़ी|अंग्रेजी|इंग्लिश|ஆங்கிலம்/.test(s)) return 'en';
    if (/marathi|मराठी|மராத்தி/.test(s)) return 'mr';
    if (/tamil|तमिल|தமிழ்/.test(s)) return 'ta';
    return null;
  }
  function parseCommand(t) {
    const s = ' ' + t.toLowerCase() + ' ';
    if (/repeat|again|dobara|phir se|दोबारा|फिर से|पुन्हा|மீண்டும்/.test(s)) return 'repeat';
    if (/slow|dheere|dhire|धीरे|हळू|மெதுவாக/.test(s)) return 'slow';
    if (/next|agla|aage|अगला|आगे|पुढे|அடுத்து/.test(s)) return 'next';
    if (/apply|how|kaise|कैसे|आवेदन|अर्ज|விண்ணப்ப/.test(s)) return 'apply';
    if (/language|bhasha|भाषा|மொழி/.test(s)) return 'lang';
    const yn = parseYN(t);
    return yn === true ? 'yes' : yn === false ? 'no' : null;
  }
  // The first answer is free speech, e.g. "Main Bihar se hoon, vidhwa hoon, 45 saal" (mixed languages).
  function extractOpen(text) {
    const s = text.toLowerCase();
    const tags = Object.keys(TAG_WORDS).filter((k) => has(s, TAG_WORDS[k]));
    if (tags.includes('girl') && !tags.includes('child')) tags.push('child');
    const hints = S.schemes.filter((x) => (x.syn || []).some((w) => s.includes(w))).map((x) => x.id);
    const out = { tags, hints, state: parseState(text), age: /\d/.test(s) ? parseAge(text) : null };
    if (tags.includes('widow') || tags.includes('pregnant')) out.gender = 'F';
    if (tags.includes('farmer')) out.occ = 'farmer';
    else if (tags.includes('worker')) out.occ = 'labourer';
    else if (tags.includes('business')) out.occ = 'business';
    else if (tags.includes('student')) out.occ = 'student';
    const any = tags.length || hints.length || out.state || out.age;
    return any ? out : null;
  }

  // ---------- steps ----------
  const STEPS = {
    open: { prompt: 'open', parse: extractOpen, label: (v) => [...v.tags.map((t) => tr('tag_' + t)), v.state ? stateName(v.state) : '', v.age ? String(v.age) : ''].filter(Boolean).join(', ') || '...' },
    state: { prompt: 'state', parse: parseState, label: stateName },
    gender: { prompt: 'gender', parse: parseGender, label: (v) => tr(v === 'F' ? 'woman' : v === 'M' ? 'man' : 'other') },
    age: { prompt: 'age', parse: parseAge, label: String },
    income: { prompt: 'income', parse: parseIncome, label: (v) => tr('inc' + (v === 0 ? 0 : v === 100000 ? 1 : 2)) },
    occ: { prompt: 'occ', parse: parseOcc, label: (v) => tr('occ_' + v) },
    cat: { prompt: 'cat', parse: parseCat, label: (v) => (v === 'skip' ? tr('skip') : v) },
  };
  const btn = (label, fn, cls, sub) => {
    const b = document.createElement('button');
    b.className = 'btn ' + (cls || ''); b.type = 'button'; b.textContent = label;
    if (sub) { const sm = document.createElement('small'); sm.textContent = sub; b.appendChild(sm); }
    b.addEventListener('click', fn); return b;
  };
  function opts(nodes, one) {
    const box = $('options'); box.innerHTML = ''; box.className = one ? 'one' : '';
    nodes.forEach((n) => box.appendChild(n));
  }

  function renderOptions(key) {
    const tap = (v) => () => accept(key, v);
    if (key === 'open') {
      const chosen = new Set();
      const label = document.createElement('p'); label.className = 'label'; label.textContent = tr('openhint');
      const chips = Object.keys(TAG_WORDS).map((k) => btn(tr('tag_' + k), function () {
        if (chosen.has(k)) { chosen.delete(k); this.classList.remove('sel'); } else { chosen.add(k); this.classList.add('sel'); }
      }));
      const go = btn(tr('cont'), () => {
        const tags = [...chosen];
        if (tags.includes('girl')) tags.push('child');
        const v = { tags, hints: [] };
        if (tags.includes('widow') || tags.includes('pregnant')) v.gender = 'F';
        if (tags.includes('farmer')) v.occ = 'farmer'; else if (tags.includes('worker')) v.occ = 'labourer'; else if (tags.includes('business')) v.occ = 'business'; else if (tags.includes('student')) v.occ = 'student';
        accept('open', v);
      }, 'primary wide');
      opts([label, ...chips, go]);
    } else if (key === 'state') {
      opts(STATES.map((st) => btn(st.en, tap(st.id), '', st.hi)));
    } else if (key === 'gender') {
      opts([btn(tr('woman'), tap('F')), btn(tr('man'), tap('M')), btn(tr('other'), tap('O'), 'wide')]);
    } else if (key === 'age') {
      const row = document.createElement('div'); row.className = 'age-row';
      const inp = document.createElement('input'); inp.type = 'number'; inp.inputMode = 'numeric'; inp.min = 1; inp.max = 110; inp.setAttribute('aria-label', tr('age'));
      const ok = btn(tr('ok'), () => { const n = parseInt(inp.value, 10); if (n >= 1 && n <= 110) accept('age', n); else inp.focus(); }, 'primary');
      row.appendChild(inp); row.appendChild(ok); opts([row]);
    } else if (key === 'income') {
      opts([btn(tr('inc0'), tap(0)), btn(tr('inc1'), tap(100000)), btn(tr('inc2'), tap(300000), 'wide')]);
    } else if (key === 'occ') {
      opts(['farmer', 'labourer', 'business', 'homemaker', 'student', 'other'].map((o) => btn(tr('occ_' + o), tap(o))));
    } else if (key === 'cat') {
      opts(['SC', 'ST', 'OBC', 'General', 'Minority'].map((c) => btn(c, tap(c))).concat([btn(tr('skip'), tap('skip'), 'warn wide')]));
    }
  }
  const highlightTap = () => { const b = $('options'); b.classList.remove('pulse'); void b.offsetWidth; b.classList.add('pulse'); };

  function commit(key, v) {
    const P = S.profile;
    if (key === 'open') {
      S.tags = v.tags; S.hints = v.hints || [];
      ['state', 'gender', 'age', 'occ'].forEach((k) => { if (v[k]) P[k] = v[k]; });
    } else if (key === 'income') P.incomeMin = v; else P[key] = v;
  }
  const missing = (k) => (k === 'income' ? S.profile.incomeMin === undefined : S.profile[k] === undefined);
  function nextStep() { const k = ORDER.find(missing); if (k) askStep(k); else showResults(); }
  function accept(key, v) { newToken(); commit(key, v); nextStep(); }

  async function askStep(key) {
    const tok = newToken(); S.mode = key; $('cards').innerHTML = ''; $('transcript').textContent = ''; setStatus('');
    renderOptions(key);
    const p = tr(STEPS[key].prompt); setPrompt(p);
    await speak(p); if (tok !== S.token) return;
    await listenForStep(key, tok);
  }
  async function listenForStep(key, tok) {
    let tries = 0;
    while (tries < 2 && tok === S.token) {
      const r = await listen(); if (tok !== S.token) return;
      if (r.reason === 'blocked' || r.reason === 'nomic') { setStatus(tr(r.reason === 'blocked' ? 'micoff' : 'nomic')); break; }
      if (r.text) {
        if (r.conf > 0 && r.conf < 0.5) { tries++; await say(tr('noise')); continue; } // low confidence = noise
        const v = STEPS[key].parse(r.text);
        if (v !== null && v !== undefined) return confirmAnswer(key, v, tok);
        tries++; await say(tr('miss')); continue; // heard but not understood (accent, wrong word)
      }
      tries++; await say(tr(r.reason === 'silence' ? 'silence' : 'noise'));
    }
    if (tok === S.token) { highlightTap(); await say(tr('tap')); } // fall back to tap buttons
  }
  async function confirmAnswer(key, v, tok) {
    S.mode = 'confirm';
    const q = tr('said', { x: STEPS[key].label(v) }); setPrompt(q);
    opts([btn(tr('yes'), () => accept(key, v), 'primary'), btn(tr('no'), () => reject(key))]);
    await speak(q); if (tok !== S.token) return;
    const r = await listen(); if (tok !== S.token) return;
    const yn = r.text ? parseYN(r.text) : null;
    if (yn === true) return accept(key, v);
    if (yn === false) return reject(key);
    highlightTap(); await say(tr('tap'));
  }
  async function reject(key) {
    const tok = newToken(); S.noCount[key] = (S.noCount[key] || 0) + 1;
    await say(tr('retry')); if (tok !== S.token) return;
    if (S.noCount[key] >= 2) { // two wrong confirmations: stop using voice for this question
      S.mode = key; renderOptions(key); setPrompt(tr(STEPS[key].prompt));
      await speak(tr(STEPS[key].prompt)); highlightTap(); return;
    }
    askStep(key);
  }

  // ---------- results ----------
  function cardText(r) {
    const docs = r.docs.map(pick).join(', ');
    return [`${pick(r.name)}. ${tr('youget')}: ${pick(r.benefit)}`, `${tr('youneed')}: ${docs}`, `${tr('goto')}: ${pick(r.apply)}`, tr('confirm')];
  }
  function renderCards() {
    const box = $('cards'); box.innerHTML = '';
    S.results.slice(0, S.shown).forEach((r, i) => {
      const c = document.createElement('div'); c.className = 'card' + (i === S.cur ? ' active' : '');
      c.innerHTML = '<h3></h3><p class="ben"></p><p class="tiny need"></p><ul></ul><p class="tiny where"></p><div class="row"><span class="tiny"></span></div>';
      c.querySelector('h3').textContent = pick(r.name);
      c.querySelector('.ben').textContent = pick(r.benefit);
      c.querySelector('.need').textContent = tr('docs');
      r.docs.forEach((d) => { const li = document.createElement('li'); li.textContent = pick(d); c.querySelector('ul').appendChild(li); });
      c.querySelector('.where').textContent = tr('apply') + ': ' + pick(r.apply);
      const row = c.querySelector('.row'); row.firstChild.textContent = tr('confirm');
      row.appendChild(btn('🔊', () => goRead(i), 'read'));
      box.appendChild(c);
    });
  }
  async function showResults() {
    const tok = newToken(); S.mode = 'results'; setPrompt(tr('results')); opts([]); setStatus('…');
    try {
      const res = await fetch('/api/match', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...S.profile, tags: S.tags, hints: S.hints }) });
      S.results = (await res.json()).results || [];
    } catch (e) { setStatus(tr('neterr')); return; }
    S.shown = Math.min(3, S.results.length); S.cur = 0; setStatus(''); renderCards(); renderResultButtons();
    if (!S.results.length) { await say(tr('nomatch')); return; }
    await speak(tr('results')); if (tok !== S.token) return;
    await readCard(0, tok);
  }
  function renderResultButtons() {
    const list = [btn(tr('next'), () => goRead(S.cur + 1)), btn(tr('repeat'), () => goRead(S.cur)), btn(tr('slower'), () => { S.rate = Math.max(0.5, S.rate * 0.75); goRead(S.cur); }),
      btn(tr('wa'), () => share('wa'), 'primary wide'), btn(tr('sms'), () => share('sms'), 'wide')];
    if (S.results.length > S.shown) list.push(btn(tr('more'), () => { S.shown = Math.min(S.results.length, S.shown + 3); renderCards(); }, 'wide'));
    list.push(btn(tr('language'), startScreen, 'warn'), btn(tr('again'), restart, 'warn'));
    opts(list);
  }
  async function goRead(i) {
    if (!S.results.length) return;
    const tok = newToken(); i = Math.max(0, Math.min(i, S.results.length - 1));
    if (i >= S.shown) { S.shown = Math.min(S.results.length, i + 1); }
    await readCard(i, tok);
  }
  async function readCard(i, tok) {
    S.cur = i; renderCards();
    const lines = cardText(S.results[i]);
    for (const l of lines) { setStatus(l); await speak(l); if (tok !== S.token) return; }
    setStatus('');
    if (i >= S.results.length - 1) return finish(tok);
    return commandLoop(tok);
  }
  async function commandLoop(tok) {
    let misses = 0;
    while (tok === S.token) {
      const r = await listen(); if (tok !== S.token) return;
      const c = r.text ? parseCommand(r.text) : null;
      if (!c) {
        misses++;
        if (misses >= 2 || r.reason === 'blocked' || r.reason === 'nomic') { highlightTap(); await say(tr('tap')); return; }
        await say(tr(r.reason === 'silence' ? 'silence' : 'miss')); continue;
      }
      if (c === 'repeat') return readCard(S.cur, tok);
      if (c === 'slow') { S.rate = Math.max(0.5, S.rate * 0.75); return readCard(S.cur, tok); }
      if (c === 'next') return S.cur + 1 < S.results.length ? readCard(S.cur + 1, tok) : finish(tok);
      if (c === 'apply') { await speak(`${tr('goto')}: ${pick(S.results[S.cur].apply)}`); if (tok !== S.token) return; continue; }
      if (c === 'lang') return startScreen();
      misses++;
    }
  }
  async function finish(tok) {
    await say(tr('anything')); if (tok !== S.token) return;
    const r = await listen(); if (tok !== S.token) return;
    const c = r.text ? parseCommand(r.text) : null;
    if (c === 'yes') return restart();
    if (c === 'repeat') return readCard(S.cur, tok);
    if (c === 'no') return say(tr('bye'));
    highlightTap();
  }
  function share(kind) {
    const body = tr('sharehead') + ':\n\n' + S.results.map((r) => cardText(r).slice(0, 3).join('\n')).join('\n\n') + '\n\n' + tr('confirm');
    const url = kind === 'wa' ? 'https://wa.me/?text=' + encodeURIComponent(body) : 'sms:?&body=' + encodeURIComponent(body);
    window.open(url, '_blank');
  }

  // ---------- start screen ----------
  function restart() { S.profile = {}; S.tags = []; S.hints = []; S.noCount = {}; S.rate = 1; askStep('open'); }
  function setLang(id) { newToken(); S.lang = id; document.documentElement.lang = id; $('title').textContent = tr('title') + ' · Yojana Saathi'; $('tagline').textContent = tr('tagline'); $('note').textContent = tr('disclaimer'); restart(); }
  async function startVoice() {
    const tok = newToken();
    for (const id of ['hi', 'mr', 'ta', 'en']) {
      const text = id === 'en' ? I18N.en.choose : I18N[id].choose;
      setPrompt(text); await speak(text, id); if (tok !== S.token) return;
    }
    S.lang = 'en';
    const r = await listen(); if (tok !== S.token) return;
    const id = r.text ? parseLang(r.text) : null;
    if (id) return setLang(id);
    highlightTap();
  }
  function startScreen() {
    newToken(); S.mode = 'start'; $('cards').innerHTML = ''; $('transcript').textContent = ''; setStatus('');
    S.lang = 'hi'; $('title').textContent = 'योजना साथी · Yojana Saathi'; $('tagline').textContent = tr('tagline'); $('note').textContent = tr('disclaimer');
    if (!SR) $('note').textContent = tr('nomic') + ' ' + tr('disclaimer');
    setPrompt('भाषा चुनें · Choose your language');
    opts([btn('🎤 ' + I18N.hi.start + ' · Start', startVoice, 'primary wide')].concat(LANGS.map((l) => btn(l.name, () => setLang(l.id)))));
  }

  // The microphone button listens again for whatever the screen is asking right now.
  $('mic').addEventListener('click', () => {
    const tok = newToken();
    if (S.mode === 'start') return startVoice();
    if (STEPS[S.mode]) return listenForStep(S.mode, tok);
    if (S.mode === 'results') return commandLoop(tok);
    if (S.mode === 'confirm') return setStatus(tr('tap'));
  });

  fetch('/api/schemes').then((r) => r.json()).then((d) => { S.schemes = d.schemes || []; }).catch(() => {});
  startScreen();
})();
