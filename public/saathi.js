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
  function clearAll() { try { localStorage.removeItem('ys.profile'); localStorage.removeItem('ys.mydocs'); } catch (e) { /* ignore */ } }

  // One line for the home screen, e.g. "Bihar · 45 · 4 documents ready".
  function summary() {
    const p = getProfile(), d = getDocs();
    const parts = [];
    if (p.state) { const s = STATES.find((x) => x.id === p.state); parts.push(s ? s.hi + ' / ' + s.en : p.state); }
    if (p.age) parts.push(String(p.age));
    const n = Object.keys(d).filter((k) => d[k]).length;
    if (n) parts.push(n + ' कागज़ तैयार · ' + n + ' documents ready');
    return parts.join(' · ');
  }

  // Bilingual label "हिन्दी · English" from the app's interface text.
  const both = (key) => (I18N.hi[key] && I18N.hi[key] !== I18N.en[key] ? I18N.hi[key] + ' · ' : '') + I18N.en[key];

  window.Saathi = { get, set, FIELDS, INCOME, GENDERS, OCCS, CATS, EXTRA_DOCS, clean, getProfile, saveProfile, getDocs, saveDocs, clearAll, summary, both };
})();
