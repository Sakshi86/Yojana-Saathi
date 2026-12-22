// Yojana Saathi front end: voice flow, parsers, error handling and results.
// Speech uses the browser's built-in Web Speech API, so no API key is needed.
// If the server has a Wispr Flow key (WISPR_API_KEY), listening uses Wispr Flow instead, which also works outside Chrome.
(function () {
  'use strict';
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const $ = (id) => document.getElementById(id);
  const LANGS = [
    { id: 'hi', name: 'हिन्दी', code: 'hi-IN' }, { id: 'en', name: 'English', code: 'en-IN' },
    { id: 'mr', name: 'मराठी', code: 'mr-IN' }, { id: 'ta', name: 'தமிழ்', code: 'ta-IN' },
    { id: 'te', name: 'తెలుగు', code: 'te-IN' }, { id: 'bn', name: 'বাংলা', code: 'bn-IN' }, { id: 'gu', name: 'ગુજરાતી', code: 'gu-IN' }, { id: 'kn', name: 'ಕನ್ನಡ', code: 'kn-IN' },
  ];
  const ORDER = ['state', 'gender', 'age', 'income', 'occ', 'cat'];
  // Small helper to remember things on this phone (language, text size, ticked documents).
  const store = {
    get(k, d) { try { const v = localStorage.getItem('ys.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('ys.' + k, JSON.stringify(v)); } catch (e) { /* storage can be blocked */ } },
  };
  const S = { catalog: null, lang: 'hi', profile: {}, tags: [], hints: [], token: 0, rate: 1, mode: 'start', results: [], shown: 3, cur: 0, micBlocked: false, noCount: {}, rec: null, schemes: [], engine: 'browser', wisprFails: 0 };

  // ---------- progress through the questions ----------
  const STEP_TOTAL = 7; // the open question plus six answers
  const stepsEl = document.getElementById('steps');
  for (let i = 0; i < STEP_TOTAL; i++) stepsEl.appendChild(document.createElement('span'));
  const setProgress = (n) => [...stepsEl.children].forEach((s, i) => { s.className = i < n ? 'done' : i === n ? 'now' : ''; });
  const mainEl = document.querySelector('main');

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
  // The round orb: red and pulsing = listening, green and rippling = the app is talking. A line under it says "Speak now".
  const setMic = (on) => {
    $('mic').classList.toggle('listening', !!on);
    const h = $('speakhint'); h.hidden = !on;
    if (on) h.textContent = (S.mode === 'start' ? I18N.hi.speaknow + ' · ' + I18N.en.speaknow : tr('speaknow')); // language not chosen yet: show both
  };
  const setSpeaking = (on) => { $('mic').classList.toggle('speaking', !!on); };
  const stateName = (id) => { const st = STATES.find((x) => x.id === id); return st ? (st[S.lang] || (S.lang === 'en' || S.lang === 'ta' ? st.en : st.hi)) : id; };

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
      const fin = () => { if (!done) { done = true; clearTimeout(timer); setSpeaking(false); resolve(); } };
      u.onend = fin; u.onerror = fin;
      setSpeaking(true);
      timer = setTimeout(fin, Math.max(2500, text.length * 130) / S.rate);
      speechSynthesis.speak(u);
    });
  }
  const say = (text, langId) => { setStatus(text); return speak(text, langId); };

  // ---------- speech in ----------
  // Resolves { text, conf, reason }. reason: ok | silence | blocked | aborted | error | nomic
  async function listen() {
    if (S.engine === 'wispr' && !S.micBlocked && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      const r = await listenWispr();
      if (r) return r;
      S.engine = 'browser'; // Wispr Flow is not set up: use the browser's speech recognition from now on
    }
    return listenBrowser();
  }

  // ---------- Wispr Flow (optional) ----------
  // Records one answer, stops after about 1 second of quiet, and sends 16 kHz WAV audio to /api/transcribe.
  // The server holds the API key. Returns null if Wispr Flow is not available, so the browser engine is used.
  async function listenWispr() {
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
    } catch (e) {
      if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) { S.micBlocked = true; return { text: '', conf: 1, reason: 'blocked' }; }
      return null;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = new AC();
    if (ctx.state === 'suspended') { try { await ctx.resume(); } catch (e) { /* ignore */ } }
    const src = ctx.createMediaStreamSource(stream);
    const proc = ctx.createScriptProcessor(4096, 1, 1);
    const chunks = [];
    let heard = false, quietMs = 0, totalMs = 0, settled = false, floor = 0, n = 0;
    $('transcript').textContent = ''; setMic(true);
    return new Promise((resolve) => {
      const handle = { abort: () => stop('aborted') };
      S.rec = handle;
      async function stop(reason) {
        if (settled) return; settled = true;
        try { proc.disconnect(); src.disconnect(); } catch (e) { /* ignore */ }
        stream.getTracks().forEach((t) => t.stop());
        const rate = ctx.sampleRate; ctx.close().catch(() => {});
        setMic(false); if (S.rec === handle) S.rec = null;
        if (reason !== 'ok') return resolve({ text: '', conf: 1, reason });
        $('transcript').textContent = tr('listening');
        try {
          const res = await fetch('/api/transcribe', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            // The language question is asked before a language is chosen, so let Wispr Flow detect it there.
            body: JSON.stringify({ audio: wavBase64(chunks, rate), lang: S.mode === 'start' ? null : S.lang }),
          });
          const d = await res.json().catch(() => ({}));
          if (d.configured === false) return resolve(null);
          if (!res.ok) throw new Error(d.error || res.status);
          S.wisprFails = 0;
          $('transcript').textContent = d.text || '';
          resolve({ text: d.text || '', conf: 1, reason: d.text ? 'ok' : 'silence' });
        } catch (e) {
          $('transcript').textContent = '';
          // Two failures in a row (service down, network): switch to the browser's speech recognition.
          if (++S.wisprFails >= 2) S.engine = 'browser';
          resolve({ text: '', conf: 1, reason: 'error' });
        }
      }
      proc.onaudioprocess = (e) => {
        if (settled) return;
        const d = e.inputBuffer.getChannelData(0);
        chunks.push(new Float32Array(d));
        let sum = 0; for (let i = 0; i < d.length; i++) sum += d[i] * d[i];
        const rms = Math.sqrt(sum / d.length), ms = (d.length / ctx.sampleRate) * 1000;
        totalMs += ms; n++;
        if (n <= 3) { floor = Math.max(floor, rms); return; } // first ~0.25 s: measure background noise
        const loud = rms > Math.max(0.015, floor * 2.5);
        if (loud) { heard = true; quietMs = 0; } else quietMs += ms;
        if (heard && quietMs > 1100) stop('ok');            // finished speaking
        else if (!heard && totalMs > 8000) stop('silence'); // 8 seconds of silence
        else if (totalMs > 15000) stop(heard ? 'ok' : 'silence');
      };
      src.connect(proc); proc.connect(ctx.destination);
    });
  }
  // Float32 chunks at the microphone's rate -> 16 kHz 16-bit mono WAV, base64-encoded (what Wispr Flow expects).
  function wavBase64(chunks, rate) {
    let len = 0; chunks.forEach((c) => { len += c.length; });
    const all = new Float32Array(len); let off = 0;
    chunks.forEach((c) => { all.set(c, off); off += c.length; });
    const ratio = rate / 16000, outLen = Math.floor(len / ratio);
    const buf = new ArrayBuffer(44 + outLen * 2), v = new DataView(buf);
    const str = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
    str(0, 'RIFF'); v.setUint32(4, 36 + outLen * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    str(36, 'data'); v.setUint32(40, outLen * 2, true);
    for (let i = 0; i < outLen; i++) {
      // Average the samples that fall into this output sample (simple low-pass while downsampling).
      const a = Math.floor(i * ratio), b = Math.min(len, Math.floor((i + 1) * ratio));
      let sum = 0; for (let j = a; j < b; j++) sum += all[j];
      const x = Math.max(-1, Math.min(1, b > a ? sum / (b - a) : 0));
      v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
    }
    const bytes = new Uint8Array(buf); let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }

  function listenBrowser() {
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
    setSpeaking(false);
    if (S.rec) { try { S.rec.abort(); } catch (e) { /* ignore */ } }
    setMic(false);
    return S.token;
  }

  // ---------- parsers ----------
  // Spoken text -> answer. The parsers live in parse.js so they can be tested with `node test.js`.
  const { parseState, parseGender, parseAge, parseIncome, parseOcc, parseCat, parseYN, parseLang, parseCommand } = window.Parse;
  const extractOpen = (t) => window.Parse.extractOpen(t, S.schemes);

  // ---------- steps ----------
  const STEPS = {
    open: { prompt: 'open', parse: extractOpen, label: (v) => [...v.tags.map((t) => tr('tag_' + t)), v.state ? stateName(v.state) : '', v.age ? String(v.age) : ''].filter(Boolean).join(', ') || '...' },
    state: { prompt: 'state', parse: parseState, label: stateName },
    gender: { prompt: 'gender', parse: parseGender, label: (v) => tr(v === 'F' ? 'woman' : v === 'M' ? 'man' : 'other') },
    age: { prompt: 'age', parse: (t) => parseAge(t, false), label: String },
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
      opts(STATES.map((st) => btn(st.en, tap(st.id), '', st[S.lang] || st.hi)));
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
    const tok = newToken(); S.mode = key; mainEl.classList.remove('start'); setProgress((key === 'open' ? 0 : 1) + ORDER.filter((k) => !missing(k)).length); $('cards').innerHTML = ''; $('transcript').textContent = ''; setStatus('');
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
    S.mode = 'confirm'; S.pending = { key, v };
    const q = tr('said', { x: STEPS[key].label(v) }); setPrompt(q);
    opts([btn(tr('yes'), () => accept(key, v), 'primary'), btn(tr('no'), () => reject(key))]);
    await speak(q); if (tok !== S.token) return;
    return listenConfirm(key, v, tok);
  }
  async function listenConfirm(key, v, tok) {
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
  function localResults() {
    const cat = S.catalog;
    if (!cat || !cat.docs || !window.MatchLib) return null;
    return window.MatchLib.matchSchemes({ ...S.profile, tags: S.tags, hints: S.hints }, cat.schemes).slice(0, 8).map((x) => ({
      id: x.id, name: x.name, benefit: x.benefit, deadline: x.deadline,
      docs: (x.docs || []).map((d) => ({ id: d, ...cat.docs[d] })),
      apply: cat.apply[x.apply],
    }));
  }
  function cardText(r) {
    const docs = r.docs.map(pick).join(', ');
    return [`${pick(r.name)}. ${tr('youget')}: ${pick(r.benefit)}`, `${tr('youneed')}: ${docs}`, `${tr('goto')}: ${pick(r.apply)}`, tr('confirm')];
  }
  function renderCards() {
    const box = $('cards'); box.innerHTML = '';
    const ticks = store.get('docs', {});
    const mine = store.get('mydocs', {}) || {}; // documents ticked once on the Jan Saathi "My details" page
    const W = window.Wallet; // the shared document wallet: papers uploaded or ticked once count for every scheme
    if (W) Object.keys(ticks).forEach((k) => { const id = k.split(':')[1]; if (ticks[k] && id && !W.hasDoc(id)) W.setTick(id, true); });
    const has = W ? (r, d) => W.hasDoc(d.id) : (r, d) => { const k = r.id + ':' + d.id; return ticks[k] !== undefined ? !!ticks[k] : !!mine[d.id]; };
    S.results.slice(0, S.shown).forEach((r, i) => {
      const c = document.createElement('div'); c.className = 'card' + (i === S.cur ? ' active' : '');
      c.innerHTML = '<h3></h3><p class="ben"></p><p class="tiny need"></p><p class="docs-hint"></p><ul class="doclist"></ul><p class="progress"></p><p class="tiny where"></p><div class="row"><span class="tiny"></span></div><div class="actions"></div>';
      c.querySelector('h3').textContent = pick(r.name);
      c.querySelector('.ben').textContent = pick(r.benefit);
      c.querySelector('.need').textContent = tr('docs');
      c.querySelector('.docs-hint').textContent = tr('tickhint') + (W ? ' 📷 📎' : '');
      const list = c.querySelector('.doclist'); const prog = c.querySelector('.progress');
      const refresh = () => {
        const have = r.docs.filter((d) => has(r, d)).length;
        prog.textContent = have === r.docs.length ? tr('allready') : tr('ready', { a: have, b: r.docs.length });
        prog.classList.toggle('full', have === r.docs.length);
      };
      r.docs.forEach((d) => {
        if (W) { list.appendChild(W.row(d.id, { text: pick(d), onChange: refresh })); return; }
        const key = r.id + ':' + d.id;
        const li = document.createElement('li'); const lab = document.createElement('label');
        const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = has(r, d);
        const sp = document.createElement('span'); sp.textContent = pick(d);
        li.classList.toggle('done', cb.checked);
        cb.addEventListener('change', () => { ticks[key] = cb.checked; store.set('docs', ticks); li.classList.toggle('done', cb.checked); refresh(); });
        lab.appendChild(cb); lab.appendChild(sp); li.appendChild(lab); list.appendChild(li);
      });
      refresh();
      c.querySelector('.where').textContent = tr('apply') + ': ' + pick(r.apply);
      const row = c.querySelector('.row'); row.firstChild.textContent = tr('confirm');
      const act = c.querySelector('.actions');
      act.appendChild(btn('🔊', () => goRead(i), 'read'));
      act.appendChild(btn('↗ ' + tr('share1'), () => shareOne(r), 'read'));
      box.appendChild(c);
    });
  }
  function shareOne(r) {
    const body = cardText(r).join('\n');
    if (window.Wallet && navigator.share) { window.Wallet.share(pick(r.name), body, r.docs.map((d) => d.id)); return; } // attaches uploaded papers where the phone allows
    if (navigator.share) { navigator.share({ title: pick(r.name), text: body }).catch(() => {}); return; }
    window.open('https://wa.me/?text=' + encodeURIComponent(body), '_blank');
  }
  async function showResults() {
    const tok = newToken(); S.mode = 'results'; setProgress(STEP_TOTAL); setPrompt(tr('results')); opts([]); setStatus('…');
    const payload = { ...S.profile, tags: S.tags, hints: S.hints, all: !!S.showAll };
    let list = null;
    try {
      const res = await fetch('/api/match', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      if (!res.ok) throw new Error('bad status');
      list = (await res.json()).results || [];
    } catch (e) {
      list = localResults(); // offline: match on the phone using the saved scheme list
      if (list === null) { setStatus(tr('neterr')); return; }
    }
    S.results = list;
    S.shown = Math.min(3, S.results.length); S.cur = 0; setStatus(''); renderCards(); renderResultButtons();
    if (!S.results.length) { await say(tr('nomatch')); return; }
    await speak(tr('results')); if (tok !== S.token) return;
    await readCard(0, tok);
  }
  function renderResultButtons() {
    if (!S.results.length) {
      const e = [];
      if (S.tags && S.tags.length && !S.showAll) e.push(btn(tr('allsch'), () => { S.showAll = true; showResults(); }, 'primary wide'));
      e.push(btn(tr('portal'), () => { window.open('https://www.myscheme.gov.in/', '_blank', 'noopener'); }, 'wide'), btn(tr('language'), startScreen, 'warn'), btn(tr('again'), restart, 'warn'));
      return opts(e);
    }
    const list = [btn(tr('next'), () => goRead(S.cur + 1)), btn(tr('repeat'), () => goRead(S.cur)), btn(tr('slower'), () => { S.rate = Math.max(0.5, S.rate * 0.75); goRead(S.cur); }),
      btn(tr('wa'), () => share('wa'), 'primary wide'), btn(tr('sms'), () => share('sms'), 'wide')];
    if (S.results.length > S.shown) list.push(btn(tr('more'), () => { S.shown = Math.min(S.results.length, S.shown + 3); renderCards(); }, 'wide'));
    if (S.tags && S.tags.length && !S.showAll) list.push(btn(tr('allsch'), () => { S.showAll = true; showResults(); }, 'wide'));
    list.push(btn(tr('portal'), () => { window.open('https://www.myscheme.gov.in/', '_blank', 'noopener'); speak(tr('portalsay')); }, 'wide'));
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
      if (c === 'restart') return restart();
      if (c === 'stop') return say(tr('bye'));
      misses++;
    }
  }
  async function finish(tok) {
    await say(tr('anything')); if (tok !== S.token) return;
    const r = await listen(); if (tok !== S.token) return;
    const c = r.text ? parseCommand(r.text) : null;
    if (c === 'yes' || c === 'restart') return restart();
    if (c === 'repeat') return readCard(S.cur, tok);
    if (c === 'no' || c === 'stop') return say(tr('bye'));
    highlightTap();
  }
  function share(kind) {
    const body = tr('sharehead') + ':\n\n' + S.results.map((r) => cardText(r).slice(0, 3).join('\n')).join('\n\n') + '\n\n' + tr('confirm');
    const url = kind === 'wa' ? 'https://wa.me/?text=' + encodeURIComponent(body) : 'sms:?&body=' + encodeURIComponent(body);
    window.open(url, '_blank');
  }

  // ---------- start screen ----------
  // Jan Saathi: answers saved once on the "My details" page (profile.html) are used here, so those questions are skipped.
  function savedProfile() {
    const p = store.get('profile', {}), out = {};
    if (!p || typeof p !== 'object') return out;
    if (STATES.some((s) => s.id === p.state)) out.state = p.state;
    if (['F', 'M', 'O'].includes(p.gender)) out.gender = p.gender;
    if (p.age >= 1 && p.age <= 110) out.age = p.age;
    if ([0, 100000, 300000].includes(p.incomeMin)) out.incomeMin = p.incomeMin;
    if (['farmer', 'labourer', 'business', 'homemaker', 'student', 'other'].includes(p.occ)) out.occ = p.occ;
    if (['SC', 'ST', 'OBC', 'General', 'Minority', 'skip'].includes(p.cat)) out.cat = p.cat;
    return out;
  }
  function restart() { S.profile = savedProfile(); S.showAll = false; S.tags = []; S.hints = []; S.noCount = {}; S.rate = 1; askStep('open'); }
  function setLang(id) { newToken(); S.lang = id; store.set('lang', id); document.documentElement.lang = id; $('title').textContent = id === 'en' ? 'Yojana Saathi' : tr('title') + ' · Yojana Saathi'; $('tagline').textContent = tr('tagline'); $('note').textContent = tr('disclaimer'); restart(); }
  async function startVoice() {
    const tok = newToken();
    for (const id of ['hi', 'en', 'mr', 'ta', 'te', 'bn', 'gu', 'kn']) {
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
    newToken(); S.mode = 'start'; mainEl.classList.add('start'); $('cards').innerHTML = ''; $('transcript').textContent = ''; setStatus('');
    S.lang = 'hi'; $('title').textContent = 'योजना साथी · Yojana Saathi'; $('tagline').textContent = tr('tagline'); $('note').textContent = tr('disclaimer');
    if (!SR && S.engine !== 'wispr') $('note').textContent = tr('nomic') + ' ' + tr('disclaimer');
    setPrompt('भाषा चुनें · Choose your language');
    const saved = LANGS.find((l) => l.id === store.get('lang', null));
    const list = [];
    if (saved) list.push(btn('▶ ' + saved.name, () => setLang(saved.id), 'primary wide')); // returning user: one tap to continue
    list.push(btn(I18N.hi.start + ' · Start', startVoice, saved ? 'wide' : 'primary wide'));
    opts(list.concat(LANGS.map((l) => btn(l.name, () => setLang(l.id)))));
  }

  // The microphone button listens again for whatever the screen is asking right now.
  $('mic').addEventListener('click', () => {
    const tok = newToken();
    if (S.mode === 'start') return startVoice();
    if (STEPS[S.mode]) return listenForStep(S.mode, tok);
    if (S.mode === 'results') return commandLoop(tok);
    if (S.mode === 'confirm' && S.pending) return listenConfirm(S.pending.key, S.pending.v, tok);
  });

  fetch('/api/schemes').then((r) => r.json()).then((d) => { S.catalog = d; S.schemes = d.schemes || []; }).catch(() => {});
  // Use Wispr Flow for listening when the server has a key for it.
  fetch('/api/meta').then((r) => r.json()).then((d) => {
    if (d.features && d.features.wisprFlow && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      S.engine = 'wispr';
      if (S.mode === 'start') $('note').textContent = tr('disclaimer');
    }
  }).catch(() => {});

  // ---------- phone-app features: text size, install, offline notice, service worker ----------
  const root = document.documentElement;
  if (store.get('big', false)) root.classList.add('big');
  $('textsize').addEventListener('click', () => { const on = root.classList.toggle('big'); store.set('big', on); });

  let installEvent = null;
  const standalone = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; if (!standalone) $('install').hidden = false; });
  $('install').addEventListener('click', async () => {
    if (!installEvent) { setStatus(tr('installhelp')); return; }
    installEvent.prompt(); try { await installEvent.userChoice; } catch (e) { /* ignore */ }
    installEvent = null; $('install').hidden = true;
  });
  window.addEventListener('appinstalled', () => { $('install').hidden = true; });

  function netState() { const off = $('offline'); off.hidden = navigator.onLine; off.textContent = tr('offline'); }
  window.addEventListener('online', netState); window.addEventListener('offline', netState);

  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));

  startScreen();
  netState();
})();
