// Jan Saathi "My details and documents" page: fills the shared profile that the voice modules read.
/* global I18N, STATES */
(function () {
  'use strict';
  const P = window.Saathi;
  const $ = (id) => document.getElementById(id);
  const both = P.both;

  // Labels come from the Yojana app's own question text, in Hindi and English.
  $('l-state').textContent = both('state');
  $('l-gender').textContent = both('gender');
  $('l-age').textContent = both('age');
  $('l-income').textContent = both('income');
  $('l-occ').textContent = both('occ');
  $('l-cat').textContent = both('cat');

  const addOption = (sel, value, text) => { const o = document.createElement('option'); o.value = value; o.textContent = text; sel.appendChild(o); };
  STATES.forEach((s) => addOption($('state'), s.id, s.hi + ' · ' + s.en));
  P.OCCS.forEach((o) => addOption($('occ'), o, both('occ_' + o)));
  P.CATS.forEach((c) => addOption($('cat'), c, c === 'skip' ? both('skip') : c));

  function radios(boxId, name, items) {
    const box = $(boxId);
    items.forEach(([value, text]) => {
      const lab = document.createElement('label'); lab.className = 'choice';
      const inp = document.createElement('input'); inp.type = 'radio'; inp.name = name; inp.value = String(value);
      const sp = document.createElement('span'); sp.textContent = text;
      lab.appendChild(inp); lab.appendChild(sp); box.appendChild(lab);
    });
  }
  radios('gender', 'gender', [['F', both('woman')], ['M', both('man')], ['O', both('other')]]);
  radios('income', 'income', P.INCOME.map((v, i) => [v, both('inc' + i)]));

  // Fill the form from what is saved.
  const prof = P.getProfile();
  if (prof.state) $('state').value = prof.state;
  if (prof.age) $('age').value = prof.age;
  if (prof.occ) $('occ').value = prof.occ;
  if (prof.cat) $('cat').value = prof.cat;
  const check = (name, v) => { const el = document.querySelector(`input[name="${name}"][value="${v}"]`); if (el) el.checked = true; };
  if (prof.gender) check('gender', prof.gender);
  if (prof.incomeMin !== undefined) check('income', prof.incomeMin);

  // Document list: the scheme documents (from /api/schemes, saved for offline use) plus the claim and property papers.
  const have = P.getDocs();
  function renderDocs(docs) {
    const list = $('docs'); list.innerHTML = '';
    Object.keys(docs).forEach((id) => {
      if (id === 'mobile') return; // a phone number is not a paper to carry
      const d = docs[id];
      const li = document.createElement('li'); const lab = document.createElement('label');
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.value = id; cb.checked = !!have[id];
      const sp = document.createElement('span'); sp.textContent = (d.hi && d.hi !== d.en ? d.hi + ' · ' : '') + d.en;
      li.classList.toggle('done', cb.checked);
      cb.addEventListener('change', () => li.classList.toggle('done', cb.checked));
      lab.appendChild(cb); lab.appendChild(sp); li.appendChild(lab); list.appendChild(li);
    });
  }
  renderDocs(P.EXTRA_DOCS);
  fetch('/api/schemes').then((r) => r.json()).then((d) => { if (d && d.docs) renderDocs({ ...d.docs, ...P.EXTRA_DOCS }); }).catch(() => {});

  $('pform').addEventListener('submit', (e) => {
    e.preventDefault();
    const val = (name) => { const el = document.querySelector(`input[name="${name}"]:checked`); return el ? el.value : undefined; };
    const inc = val('income');
    P.saveProfile({
      state: $('state').value || undefined, gender: val('gender'), age: $('age').value,
      incomeMin: inc === undefined ? undefined : Number(inc), occ: $('occ').value || undefined, cat: $('cat').value || undefined,
    });
    const docs = {};
    document.querySelectorAll('#docs input[type=checkbox]').forEach((cb) => { if (cb.checked) docs[cb.value] = true; });
    P.saveDocs(docs);
    $('saved').textContent = 'सहेज लिया ✓ · Saved on this phone';
  });

  $('clear').addEventListener('click', () => {
    P.clearAll();
    $('pform').reset();
    document.querySelectorAll('#docs li').forEach((li) => li.classList.remove('done'));
    $('saved').textContent = 'मिटा दिया · Cleared';
  });

  const root = document.documentElement;
  if (P.get('big', false)) root.classList.add('big');
  $('textsize').addEventListener('click', () => { P.set('big', root.classList.toggle('big')); });
  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
})();
