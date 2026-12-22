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

  // Document wallet, grouped by kind of paper. Scheme papers come from /api/schemes (saved for offline use).
  const W = window.Wallet;
  $('nostore').hidden = W.available();
  function renderDocs(schemeDocs) {
    W.addLabels(schemeDocs || {});
    const all = Object.keys(W.LABELS).filter((id) => id !== 'mobile'); // a phone number is not a paper to carry
    const used = new Set();
    const box = $('docs'); box.innerHTML = '';
    W.GROUPS.forEach((g, i) => {
      const ids = (i === W.GROUPS.length - 1 ? all.filter((id) => !used.has(id)) : g.ids.filter((id) => all.includes(id)));
      ids.forEach((id) => used.add(id));
      if (!ids.length) return;
      const h = document.createElement('h3'); h.className = 'dgroup'; h.textContent = g.hi + ' · ' + g.en;
      const ul = document.createElement('ul'); ul.className = 'doclist wallet-list';
      ids.forEach((id) => ul.appendChild(W.row(id)));
      box.appendChild(h); box.appendChild(ul);
    });
  }
  renderDocs({});
  fetch('/api/schemes').then((r) => r.json()).then((d) => { if (d && d.docs) renderDocs(d.docs); }).catch(() => {});

  $('pform').addEventListener('submit', (e) => {
    e.preventDefault();
    const val = (name) => { const el = document.querySelector(`input[name="${name}"]:checked`); return el ? el.value : undefined; };
    const inc = val('income');
    P.saveProfile({
      state: $('state').value || undefined, gender: val('gender'), age: $('age').value,
      incomeMin: inc === undefined ? undefined : Number(inc), occ: $('occ').value || undefined, cat: $('cat').value || undefined,
    });
    document.querySelectorAll('#docs .docrow > label input[type=checkbox]').forEach((cb) => { if (!W.fileCount(cb.value)) W.setTick(cb.value, cb.checked); });
    $('saved').textContent = 'सहेज लिया ✓ · Saved on this phone';
  });

  $('clear').addEventListener('click', () => {
    if (typeof window.confirm === 'function' && !window.confirm('सारी जानकारी और कागज़ों की फ़ाइलें इस फ़ोन से मिटाएँ? · Delete all your details and document files from this phone?')) return;
    P.clearAll().then(() => {
      $('pform').reset();
      document.querySelectorAll('#docs .docrow').forEach((li) => li.refresh());
      $('saved').textContent = 'मिटा दिया · Cleared';
    });
  });

  const root = document.documentElement;
  if (P.get('big', false)) root.classList.add('big');
  $('textsize').addEventListener('click', () => { P.set('big', root.classList.toggle('big')); });
  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
})();
