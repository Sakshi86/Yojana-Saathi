// Jan Saathi shared profile: details and documents are filled in once and used by every module.
// Everything is kept in this phone's storage (same "ys." keys as the Yojana app). Nothing is sent anywhere,
// and no ID numbers are asked for: the document list only records which papers the family has.
/* global I18N, STATES */
(function () {
  'use strict';
  const get = (k, d) => { try { const v = localStorage.getItem('ys.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
  const set = (k, v) => { try { localStorage.setItem('ys.' + k, JSON.stringify(v)); } catch (e) { /* storage can be blocked */ } };

  // The same answers the Yojana voice flow asks for (see ORDER in app.js).
  const FIELDS = ['state', 'gender', 'age', 'incomeMin', 'occ', 'cat'];
  const INCOME = [0, 100000, 300000];
  const GENDERS = ['F', 'M', 'O'];
  const OCCS = ['farmer', 'labourer', 'business', 'homemaker', 'student', 'other'];
  const CATS = ['SC', 'ST', 'OBC', 'General', 'Minority', 'skip'];

  // Papers the later modules (health claim, property tax) will need, beyond the scheme documents.
  const EXTRA_DOCS = {
    policy: { en: 'Health insurance policy or card', hi: 'स्वास्थ्य बीमा पॉलिसी या कार्ड' },
    bills: { en: 'Hospital bills and discharge papers', hi: 'अस्पताल के बिल और डिस्चार्ज कागज़' },
    proptax: { en: 'Last property tax receipt', hi: 'पिछली प्रॉपर्टी टैक्स रसीद' },
    rejection: { en: 'Claim rejection or settlement letter', hi: 'क्लेम नामंज़ूरी या भुगतान का पत्र' },
    deed: { en: 'Sale deed, allotment letter or will', hi: 'रजिस्ट्री, अलॉटमेंट पत्र या वसीयत' },
  };

  // Keep only known fields with sensible values, so a bad saved value never breaks the voice flow.
  function clean(p) {
    const out = {};
    if (!p || typeof p !== 'object') return out;
    if (typeof STATES !== 'undefined' && STATES.some((s) => s.id === p.state)) out.state = p.state;
    if (GENDERS.includes(p.gender)) out.gender = p.gender;
    const age = parseInt(p.age, 10);
    if (age >= 1 && age <= 110) out.age = age;
    if (INCOME.includes(p.incomeMin)) out.incomeMin = p.incomeMin;
    if (OCCS.includes(p.occ)) out.occ = p.occ;
    if (CATS.includes(p.cat)) out.cat = p.cat;
    return out;
  }
  const getProfile = () => clean(get('profile', {}));
  const saveProfile = (p) => set('profile', clean(p));
  const getDocs = () => { const d = get('mydocs', {}); return d && typeof d === 'object' ? d : {}; };
  const saveDocs = (d) => set('mydocs', d);
  function clearAll() {
    try { ['profile', 'mydocs', 'tracker', 'uploaded'].forEach((k) => localStorage.removeItem('ys.' + k)); } catch (e) { /* ignore */ }
    return window.Wallet ? window.Wallet.clearFiles() : Promise.resolve();
  }

  // One line for the home screen, e.g. "Bihar · 45 · 4 documents ready".
  function summary() {
    const p = getProfile(), d = getDocs();
    const parts = [];
    if (p.state) { const s = STATES.find((x) => x.id === p.state); parts.push(s ? s.hi + ' / ' + s.en : p.state); }
    if (p.age) parts.push(String(p.age));
    const up = get('uploaded', {}) || {};
    const n = new Set(Object.keys(d).filter((k) => d[k]).concat(Object.keys(up).filter((k) => up[k] > 0))).size;
    if (n) parts.push(n + ' कागज़ तैयार · ' + n + ' documents ready');
    return parts.join(' · ');
  }

  // "My open items": letters and complaints saved from the Claim and Home modules, with a follow-up date.
  const getItems = () => { const a = get('tracker', []); return Array.isArray(a) ? a.filter((x) => x && x.id && x.title) : []; };
  const today = (plus) => { const d = new Date(); d.setDate(d.getDate() + (plus || 0)); return d.toISOString().slice(0, 10); };
  function addItem(it) {
    const items = getItems();
    items.unshift({ id: Date.now().toString(36), module: it.module, icon: it.icon || '•', title: String(it.title).slice(0, 140),
      created: today(), follow: today(it.followDays || 7), done: false });
    set('tracker', items.slice(0, 50));
  }
  function setDone(id, done) { set('tracker', getItems().map((x) => (x.id === id ? Object.assign({}, x, { done: !!done }) : x))); }

  // Small helpers the module pages share.
  function chips(boxId, name, items) {
    const box = document.getElementById(boxId);
    items.forEach(([value, text]) => {
      const lab = document.createElement('label'); lab.className = 'choice';
      const inp = document.createElement('input'); inp.type = 'radio'; inp.name = name; inp.value = value;
      const sp = document.createElement('span'); sp.textContent = text;
      lab.appendChild(inp); lab.appendChild(sp); box.appendChild(lab);
    });
  }
  const picked = (name) => { const el = document.querySelector('input[name="' + name + '"]:checked'); return el ? el.value : ''; };
  function copyText(t) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(t).then(() => true, () => false);
    return Promise.resolve(false);
  }
  function speak(text, lang) {
    if (!('speechSynthesis' in window)) return false;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text); u.lang = lang || 'hi-IN'; u.rate = 0.95;
    window.speechSynthesis.speak(u); return true;
  }
  const waLink = (text) => 'https://wa.me/?text=' + encodeURIComponent(text);
  const mailLink = (subject, body) => 'mailto:?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
  function textSize() {
    const root = document.documentElement;
    if (get('big', false)) root.classList.add('big');
    const b = document.getElementById('textsize');
    if (b) b.addEventListener('click', () => set('big', root.classList.toggle('big')));
  }

  // Bilingual label "हिन्दी · English" from the app's interface text.
  const both = (key) => (I18N.hi[key] && I18N.hi[key] !== I18N.en[key] ? I18N.hi[key] + ' · ' : '') + I18N.en[key];

  window.Saathi = { get, set, FIELDS, INCOME, GENDERS, OCCS, CATS, EXTRA_DOCS, clean, getProfile, saveProfile, getDocs, saveDocs, clearAll, summary, both,
    getItems, addItem, setDone, today, chips, picked, copyText, speak, waLink, mailLink, textSize };
})();
