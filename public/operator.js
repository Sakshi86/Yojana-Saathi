// Operator view for NGO and CSC workers: start a consent request, get the family's records, review the
// pre-filled application pack for each pilot scheme, print it, and keep a list of families with follow-up dates.
// Cases live only in this device's storage. Personal details are deleted on "Handed over" or after 24 hours.
// The app never submits to a government site: the operator files each application by hand.
(function () {
  'use strict';
  const S = window.Saathi;
  const main = document.getElementById('main');
  S.textSize();

  // ---------- tiny DOM helper (text only, never HTML from data) ----------
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => {
      if (v === undefined || v === null || v === false) return;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else el.setAttribute(k, v === true ? '' : v);
    });
    kids.flat().forEach((c) => { if (c !== null && c !== undefined && c !== false) el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c); });
    return el;
  }
  const bi = (o) => (o.hi && o.hi !== o.en ? o.hi + ' · ' + o.en : o.en);
  const two = (o) => h('span', null, h('span', { class: 'hi' }, o.hi), h('span', { class: 'en' }, o.en));

  async function api(action, body) {
    const r = await fetch('/api/benefits/' + action, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
    const data = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(data.error || 'Something went wrong'); e.status = r.status; throw e; }
    return data;
  }

  // ---------- storage ----------
  const DAY = 24 * 3600 * 1000;
  const getCases = () => { const a = S.get('cases', []); return Array.isArray(a) ? a.filter((c) => c && c.id) : []; };
  const saveCases = (a) => S.set('cases', a.slice(0, 200));
  const findCase = (id) => getCases().find((c) => c.id === id);
  function putCase(c) { const a = getCases().filter((x) => x.id !== c.id); a.unshift(c); saveCases(a); }
  const operator = () => S.get('operator', null);

  // Keep a stub (first name, district, scheme results, filing dates); drop everything personal.
  function purge(c, why) {
    if (c.purged) return c;
    const first = c.person && c.person.name ? c.person.name.split(' ')[0] : 'Family';
    c.label = first + (c.person && c.person.district ? ', ' + c.person.district : '');
    c.summary = (c.packs || []).map((p) => ({ id: p.id, name: p.name, status: p.eligibility.status, ready: p.ready }));
    delete c.packs; delete c.said; delete c.grant; delete c.person;
    c.purged = why; c.purgedAt = new Date().toISOString();
    return c;
  }
  function housekeeping() {
    const now = Date.now();
    saveCases(getCases().map((c) => {
      if (c.grant && c.grantExp && Date.parse(c.grantExp) < now) { delete c.grant; }
      if (!c.purged && !c.pending && Date.parse(c.created) + DAY < now) purge(c, 'auto');
      if (c.pending && Date.parse(c.created) + DAY < now) return null;
      return c;
    }).filter(Boolean));
  }

  let META = null;
  const DOC_LABEL = (id) => { const d = META && META.docTypes.find((x) => x.id === id); return d ? d.label : { en: id, hi: id }; };

  // ---------- views ----------
  function render() {
    housekeeping();
    main.innerHTML = '';
    const hash = new URLSearchParams(location.hash.slice(1));
    if (!operator()) return viewMe();
    if (hash.get('grant')) return receiveGrant(hash.get('grant'));
    if (hash.get('denied')) return receiveDenied(hash.get('denied'));
    if (hash.get('new') !== null) return viewNew();
    if (hash.get('case')) { const c = findCase(hash.get('case')); if (c) return viewCase(c); }
    viewDash();
  }
  window.addEventListener('hashchange', render);
  const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };

  function viewMe() {
    const me = operator() || {};
    const name = h('input', { type: 'text', id: 'opname', maxlength: 60, value: me.name || '' });
    const org = h('input', { type: 'text', id: 'oporg', maxlength: 80, value: me.org || '' });
    main.appendChild(h('section', { class: 'panel' },
      h('h2', null, 'आपके बारे में · About you'),
      h('p', { class: 'muted' }, 'परिवार को अनुमति माँगते समय आपका नाम दिखेगा · The family sees your name when you ask for their consent.'),
      h('label', { class: 'field' }, h('span', null, 'आपका नाम · Your name'), name),
      h('label', { class: 'field' }, h('span', null, 'संस्था या सीएससी · NGO or CSC name'), org),
      h('div', { class: 'btnrow' }, h('button', { class: 'btn primary', type: 'button', onclick: () => {
        if (!name.value.trim()) { name.focus(); return; }
        S.set('operator', { name: name.value.trim(), org: org.value.trim() }); go('');
      } }, 'सहेजें · Save'))));
  }

  function viewDash() {
    const cases = getCases();
    const today = S.today();
    const done = cases.filter((c) => !c.pending);
    const packsOf = (c) => c.packs || c.summary || [];
    const ready = done.reduce((n, c) => n + packsOf(c).filter((p) => p.ready && !(c.filed || {})[p.id]).length, 0);
    const needs = done.filter((c) => packsOf(c).some((p) => (p.eligibility ? p.eligibility.status : p.status) === 'check')).length;
    const due = done.reduce((n, c) => n + Object.values(c.filed || {}).filter((f) => f.checkOn <= today).length, 0);
    const me = operator();

    main.appendChild(h('p', { class: 'muted' }, 'ऑपरेटर · Operator: ' + me.name + (me.org ? ' (' + me.org + ')' : '') + ' ',
      h('a', { href: '#', onclick: (e) => { e.preventDefault(); S.set('operator', null); render(); } }, 'बदलें · change')));
    main.appendChild(h('div', { class: 'stats' },
      h('div', null, h('b', null, done.length), h('span', null, 'परिवार · Families')),
      h('div', null, h('b', null, ready), h('span', null, 'फ़ाइल को तैयार · Ready to file')),
      h('div', null, h('b', null, needs), h('span', null, 'कुछ चाहिए · Need something')),
      h('div', null, h('b', null, due), h('span', null, 'आज पता करें · Check today'))));
    main.appendChild(h('a', { class: 'btn primary wide', href: '#new', style: 'display:block;text-decoration:none;margin:0 3px 16px 0' }, '+ नया परिवार · New family'));

    const list = h('ul', { class: 'cases' });
    cases.forEach((c) => {
      const packs = packsOf(c);
      const filed = Object.keys(c.filed || {}).length;
      let line;
      if (c.pending) line = 'अनुमति का इंतज़ार · Waiting for consent' + (c.denied ? ' · परिवार ने मना किया · Family said no' : '');
      else line = packs.filter((p) => p.ready).length + ' of ' + packs.length + ' ready · ' + filed + ' filed' + (c.purged ? ' · details deleted' : '');
      const next = Object.values(c.filed || {}).map((f) => f.checkOn).sort()[0];
      list.appendChild(h('li', null,
        h('div', { class: 'who' }, h('b', null, c.purged ? c.label : c.person ? c.person.name + (c.person.district ? ', ' + c.person.district : '') : 'New family'),
          h('small', null, line), next ? h('small', { class: next <= today ? 'err' : '' }, 'स्थिति पता करें · Check status on ' + next) : null),
        c.pending ? h('button', { class: 'btn small', type: 'button', onclick: () => { saveCases(getCases().filter((x) => x.id !== c.id)); render(); } }, 'हटाएँ · Remove')
          : h('a', { class: 'btn small', href: '#case=' + c.id, style: 'text-decoration:none' }, 'खोलें · Open')));
    });
    main.appendChild(h('section', { class: 'panel' }, h('h2', null, 'परिवार · Families'),
      cases.length ? list : h('p', { class: 'muted' }, 'अभी कोई परिवार नहीं · No families yet. Press "New family" with the family next to you.')));
    main.appendChild(h('p', { class: 'note hubnote' }, 'परिवारों की जानकारी सिर्फ़ इसी डिवाइस पर, 24 घंटे तक · Family details stay on this device only, and are deleted after 24 hours or when you mark a family handed over.'));
  }

  function viewNew() {
    const boxes = META.docTypes.map((d) => h('li', null, h('label', null, h('input', { type: 'checkbox', value: d.id, checked: true }), h('span', null, h('b', null, bi(d.label)), h('small', { class: 'en' }, bi(d.issuer))))));
    const err = h('p', { class: 'err', 'aria-live': 'polite' });
    async function start(copyOnly) {
      err.textContent = '';
      const docs = Array.from(main.querySelectorAll('.checklist input:checked')).map((i) => i.value);
      try {
        const r = await api('consent-start', { docs, operator: operator() });
        putCase({ id: r.consentId, consentId: r.consentId, pending: true, created: new Date().toISOString() });
        const url = location.origin + r.consentUrl;
        if (copyOnly) { const ok = await S.copyText(url); err.className = 'ok'; err.textContent = ok ? 'लिंक कॉपी हुआ · Link copied. It works for ' + r.expiresInMinutes + ' minutes.' : url; return; }
        location.href = r.consentUrl;
      } catch (e) { err.className = 'err'; err.textContent = e.message; }
    }
    main.appendChild(h('section', { class: 'panel' },
      h('h2', null, 'कौन से रिकॉर्ड माँगें · Records to ask for'),
      h('p', { class: 'muted' }, 'परिवार अगली स्क्रीन पर खुद तय करेगा कि क्या दिखाना है · On the next screen the family decides what to share and confirms with a code on their own mobile.'),
      h('ul', { class: 'checklist' }, boxes), err,
      h('div', { class: 'btnrow' },
        h('button', { class: 'btn primary', type: 'button', onclick: () => start(false) }, 'परिवार को अनुमति स्क्रीन दें · Hand the family the consent screen'),
        h('button', { class: 'btn', type: 'button', onclick: () => start(true) }, 'लिंक कॉपी करें · Copy consent link')),
      h('p', { class: 'muted' }, 'इस डेमो में अनुमति इसी डिवाइस पर दी जाती है · In this demo the consent screen opens on this same device, and the family hands it back.')));
    main.appendChild(h('a', { class: 'btn wide backbottom', href: '#', style: 'display:block;text-decoration:none' }, '← सभी परिवार · All families'));
  }

  async function receiveGrant(grant) {
    main.appendChild(h('p', { class: 'muted' }, 'रिकॉर्ड लाए जा रहे हैं… · Fetching the shared records…'));
    try {
      const r = await api('pack', { grant, said: {} });
      const c = findCase(r.consentId) || { id: r.consentId, consentId: r.consentId, created: new Date().toISOString() };
      Object.assign(c, { pending: false, grant, grantExp: r.expiresAt, person: r.person, fetched: r.fetched.map((d) => d.id), notInLocker: r.notInLocker.map((d) => d.id), said: c.said || {}, packs: r.packs, filed: c.filed || {}, audit: [r.audit] });
      putCase(c);
      history.replaceState(null, '', '#case=' + c.id);
      render();
    } catch (e) {
      main.innerHTML = '';
      main.appendChild(h('section', { class: 'panel' }, h('h2', null, 'रिकॉर्ड नहीं मिले · Could not fetch the records'), h('p', { class: 'err' }, e.message),
        h('a', { class: 'btn wide', href: '#', style: 'display:block;text-decoration:none' }, '← सभी परिवार · All families')));
    }
  }

  function receiveDenied(cid) {
    const c = findCase(cid);
    if (c) { c.denied = true; putCase(c); }
    main.appendChild(h('section', { class: 'panel' }, h('h2', null, 'परिवार ने अनुमति नहीं दी · The family did not give permission'),
      h('p', null, 'कोई रिकॉर्ड नहीं देखा गया। आप हाथ से फ़ॉर्म भर सकते हैं · No records were seen. You can still help them fill the forms by hand.'),
      h('a', { class: 'btn wide', href: '#', style: 'display:block;text-decoration:none' }, '← सभी परिवार · All families')));
    history.replaceState(null, '', '#');
  }

  // ---------- one family ----------
  const SAID_FIELDS = [
    ['mobile', 'tel', { hi: 'मोबाइल नंबर', en: 'Mobile number' }],
    ['occ', 'select', { hi: 'काम', en: 'Work' }, { farmer: 'Farmer · किसान', labourer: 'Labourer · मज़दूर', business: 'Small business · छोटा काम', homemaker: 'Homemaker · गृहिणी', student: 'Student · छात्र', other: 'Other · अन्य' }],
    ['cat', 'select', { hi: 'वर्ग (अगर जाति प्रमाण पत्र नहीं)', en: 'Category (only if no caste certificate)' }, { General: 'General', OBC: 'OBC', SC: 'SC', ST: 'ST', Minority: 'Minority' }],
    ['bankName', 'text', { hi: 'बैंक का नाम', en: 'Bank name' }],
    ['ifsc', 'text', { hi: 'आईएफ़एससी कोड (पासबुक पर)', en: 'IFSC code (on the passbook)' }],
    ['bankSeeded', 'select', { hi: 'खाता आधार से जुड़ा है?', en: 'Account linked to Aadhaar?' }, { yes: 'Yes · हाँ', no: 'No · नहीं' }],
    ['lpg', 'select', { hi: 'घर में गैस कनेक्शन है?', en: 'Gas (LPG) connection at home?' }, { no: 'No · नहीं', yes: 'Yes · हाँ' }],
    ['course', 'text', { hi: 'अभी का कोर्स (छात्र के लिए)', en: 'Course now (students)' }],
    ['institution', 'text', { hi: 'कॉलेज या संस्थान', en: 'College or institute' }],
    ['courseYear', 'text', { hi: 'कोर्स का वर्ष', en: 'Year of course' }],
  ];
  const STATUS = {
    ready: ['ready', 'फ़ाइल को तैयार · Ready to file'], likely: ['likely', 'शायद पात्र · Likely eligible'],
    check: ['check', 'जाँच ज़रूरी · Needs checking'], not: ['not', 'पात्र नहीं · Not eligible'], filed: ['filed', 'फ़ाइल हुआ · Filed'],
  };

  function viewCase(c) {
    if (c.purged) {
      main.appendChild(h('section', { class: 'panel' }, h('h2', null, c.label),
        h('p', { class: 'muted' }, 'जानकारी मिटा दी गई · Personal details were deleted ' + (c.purged === 'auto' ? 'after 24 hours.' : 'when the family was handed over.')),
        h('ul', null, (c.summary || []).map((p) => {
          const f = (c.filed || {})[p.id];
          return h('li', null, bi(p.name) + ': ' + (f ? 'filed ' + f.on + (f.appNo ? ', application ' + f.appNo : '') + ', check status on ' + f.checkOn : STATUS[p.ready ? 'ready' : p.status][1]));
        })),
        h('div', { class: 'btnrow' }, h('button', { class: 'btn warn', type: 'button', onclick: () => { saveCases(getCases().filter((x) => x.id !== c.id)); go(''); } }, 'सूची से हटाएँ · Remove from list'))));
      main.appendChild(h('a', { class: 'btn wide backbottom', href: '#', style: 'display:block;text-decoration:none' }, '← सभी परिवार · All families'));
      return;
    }
    const live = c.grant && Date.parse(c.grantExp) > Date.now();
    const p = c.person || {};
    main.appendChild(h('section', { class: 'panel' },
      h('h2', null, (p.name || 'Family') + (p.age != null ? ', ' + p.age : '') + (p.district ? ' · ' + p.district : '')),
      h('div', { class: 'chips' }, (c.fetched || []).map((id) => h('span', { class: 'chip' }, '✓ ' + bi(DOC_LABEL(id)))),
        (c.notInLocker || []).map((id) => h('span', { class: 'chip miss' }, '✗ ' + bi(DOC_LABEL(id)) + ' (not in locker)'))),
      h('p', { class: 'muted' }, live
        ? 'अनुमति ' + new Date(c.grantExp).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) + ' तक · Consent is valid until ' + new Date(c.grantExp).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) + '. Records are fetched fresh each time and not kept on the server.'
        : 'अनुमति ख़त्म · Consent has ended. The packs below stay until you hand over; ask the family again to refresh them.')));

    // What the family says
    const said = c.said || {};
    const inputs = {};
    const fields = SAID_FIELDS.map(([key, type, label, opts]) => {
      let el;
      if (type === 'select') { el = h('select', { id: 'said-' + key }, h('option', { value: '' }, '—'), Object.entries(opts).map(([v, tx]) => h('option', { value: v, selected: said[key] === v }, tx))); }
      else el = h('input', { type: type === 'tel' ? 'tel' : 'text', id: 'said-' + key, value: said[key] || '', maxlength: 80 });
      inputs[key] = el;
      return h('label', { class: 'field' }, h('span', null, bi(label)), el);
    });
    const msg = h('p', { class: 'err', 'aria-live': 'polite' });
    const refresh = h('button', { class: 'btn primary', type: 'button', disabled: !live, onclick: async () => {
      const s = {}; Object.keys(inputs).forEach((k) => { if (inputs[k].value) s[k] = inputs[k].value; });
      refresh.disabled = true; msg.className = 'muted'; msg.textContent = 'बन रहा है… · Updating…';
      try {
        const r = await api('pack', { grant: c.grant, said: s });
        const cur = findCase(c.id) || c;
        Object.assign(cur, { said: s, packs: r.packs, audit: (cur.audit || []).concat(r.audit).slice(-20) });
        putCase(cur); render();
      } catch (e) {
        msg.className = 'err'; msg.textContent = e.status === 410 ? 'अनुमति ख़त्म · Consent has ended. Ask the family again.' : e.message; refresh.disabled = false;
      }
    } }, 'फ़ॉर्म दोबारा भरें · Update the packs');
    main.appendChild(h('section', { class: 'panel' },
      h('details', { open: !Object.keys(said).length },
        h('summary', null, 'परिवार ने क्या बताया · What the family tells you'),
        h('p', { class: 'muted' }, 'सिर्फ़ वो जो रिकॉर्ड में नहीं है। खाता संख्या नहीं माँगी जाती · Only what the records do not hold. The bank account number is never asked for; copy it from the passbook when filing.'),
        h('div', { class: 'pform', style: 'margin:8px 0' }, fields), msg, h('div', { class: 'btnrow' }, refresh))));

    // Packs, best first
    const order = { likely: 0, check: 1, not: 2 };
    const packs = (c.packs || []).slice().sort((a, b) => (b.ready - a.ready) || (order[a.eligibility.status] - order[b.eligibility.status]));
    main.appendChild(h('h2', { style: 'margin:6px 0 10px' }, 'आवेदन पैक · Application packs'));
    packs.forEach((pk) => main.appendChild(packCard(c, pk)));

    main.appendChild(h('section', { class: 'panel' },
      h('h2', null, 'काम पूरा? · Done with this family?'),
      h('p', { class: 'muted' }, 'फ़ॉर्म भरने के बाद जानकारी मिटा दें। सिर्फ़ नाम, ज़िला और फ़ाइल की तारीख़ें बचेंगी · After filing, delete the details. Only the first name, district and filing dates are kept for follow-up.'),
      h('div', { class: 'btnrow' }, h('button', { class: 'btn warn', type: 'button', onclick: () => {
        if (!confirm('इस परिवार की जानकारी मिटाएँ? · Delete this family\'s details from this device?')) return;
        const cur = findCase(c.id); putCase(purge(cur, 'handover')); go('#case=' + c.id);
      } }, 'सौंप दिया, जानकारी मिटाएँ · Handed over: delete details')),
      h('details', null, h('summary', null, 'गतिविधि · Activity log'),
        h('ul', { class: 'log' }, (c.audit || []).map((a) => h('li', null, a.at.replace('T', ' ').slice(0, 16) + ' UTC · ' + a.event + ' · ' + (a.docs || []).join(', ')))),
        h('p', { class: 'muted' }, 'हर बार रिकॉर्ड लाने पर लॉग बनता है, बिना कागज़ों की जानकारी के · Every fetch is logged on the server too, without document contents.'))));
    main.appendChild(h('a', { class: 'btn wide backbottom', href: '#', style: 'display:block;text-decoration:none' }, '← सभी परिवार · All families'));
  }

  function packCard(c, pk) {
    const filed = (c.filed || {})[pk.id];
    const key = filed ? 'filed' : pk.ready ? 'ready' : pk.eligibility.status;
    const [cls, label] = STATUS[key];
    const r = pk.readiness;
    const srcClass = (f) => (f.source === 'missing' ? 'src missing' : f.source === 'family' || f.source === 'passbook' ? 'src' : 'src verified');
    const docMark = { ok: '✓', bring: '↪', missing: '✗' };

    const actions = filed
      ? h('div', null, h('p', { class: 'ok' }, 'फ़ाइल · Filed on ' + filed.on + (filed.appNo ? ', application ' + filed.appNo : '') + '. स्थिति पता करें · Check status on ' + filed.checkOn + '.'),
        h('button', { class: 'btn small', type: 'button', onclick: () => { const cur = findCase(c.id); delete cur.filed[pk.id]; putCase(cur); render(); } }, 'वापस लें · Undo'))
      : h('div', { class: 'btnrow' },
        h('button', { class: 'btn small', type: 'button', onclick: () => printPack(c, pk) }, 'प्रिंट / PDF · Print pack'),
        pk.eligibility.status !== 'not' ? h('button', { class: 'btn small', type: 'button', onclick: () => {
          const appNo = prompt('पोर्टल पर फ़ाइल कर दिया? आवेदन संख्या (वैकल्पिक) · Filed it on the portal yourself? Application number (optional):', '');
          if (appNo === null) return;
          const cur = findCase(c.id); cur.filed = cur.filed || {};
          cur.filed[pk.id] = { on: S.today(), appNo: appNo.replace(/[<>]/g, '').trim().slice(0, 40), checkOn: S.today(21) };
          putCase(cur); render();
        } }, 'मैंने फ़ाइल किया · I filed it') : null);

    return h('article', { class: 'pack ' + (pk.ready ? '' : pk.eligibility.status) },
      h('div', { class: 'head' }, h('h3', null, bi(pk.name)), h('span', { class: 'badge2 ' + cls }, label)),
      h('p', { class: 'muted' }, bi(pk.benefit)),
      pk.eligibility.status !== 'not' ? [h('div', { class: 'bar' }, h('i', { style: 'width:' + r.percent + '%' })),
        h('p', { class: 'muted' }, r.filled + ' of ' + r.total + ' fields filled, ' + r.verified + ' from government records')] : null,
      pk.gaps.length && pk.eligibility.status !== 'not' ? [h('b', null, 'क्या बाकी है · What is missing'), h('ul', { class: 'gaps' }, pk.gaps.map((g) => h('li', null, two(g))))] : null,
      h('details', { open: pk.eligibility.status === 'not' }, h('summary', null, 'पात्रता क्यों · Why this result'),
        h('ul', { class: 'gaps' }, pk.eligibility.checks.map((x) => h('li', null, (x.status === 'ok' ? '✓ ' : x.status === 'no' ? '✗ ' : '? '), two(x.text))))),
      pk.eligibility.status !== 'not' ? [
        h('details', null, h('summary', null, 'भरे हुए फ़ील्ड · Form fields'),
          h('table', { class: 'fields' }, pk.fields.map((f) => h('tr', null, h('td', null, two(f.label)),
            h('td', null, f.value || (f.source === 'passbook' ? '—' : 'खाली · Missing'), h('span', { class: srcClass(f) }, f.sourceLabel ? bi(f.sourceLabel) : 'भरना है · To fill in')))))),
        h('details', null, h('summary', null, 'कागज़ · Documents'),
          h('ul', { class: 'gaps' }, pk.documents.map((d) => h('li', null, docMark[d.status] + ' ' + bi(d.label) + ' · ', h('span', { class: 'muted' }, bi(d.how)))))),
        h('details', null, h('summary', null, 'परिवार खुद करेगा · The family does this themselves'),
          h('ul', { class: 'gaps' }, pk.declarations.map((d) => h('li', null, two(d))))),
        h('p', null, h('b', null, 'कहाँ फ़ाइल करें · Where to file: '), bi(pk.submit)),
        h('p', { class: 'muted' }, 'योजना साथी कुछ भी जमा नहीं करता। आप पोर्टल पर खुद फ़ाइल करें · Yojana Saathi submits nothing. You file it on the portal yourself.'),
        actions] : null);
  }

  // A printable pack: the browser's print dialog can save it as a PDF to upload or keep on paper.
  function printPack(c, pk) {
    const out = document.getElementById('print'); out.innerHTML = '';
    const me = operator();
    out.appendChild(h('div', null,
      META.provider.sample ? h('div', { class: 'stamp' }, 'SAMPLE DATA · DEMO ONLY · नमूना') : null,
      h('h1', null, bi(pk.name) + ': pre-filled application pack'),
      h('p', null, 'For: ' + (c.person.name || '') + (c.person.district ? ', ' + c.person.district : '') + ' · Prepared ' + S.today() + ' by ' + me.name + (me.org ? ' (' + me.org + ')' : '') + ' · Not submitted. To be filed by the operator.'),
      h('table', null, pk.fields.map((f) => h('tr', null, h('td', null, bi(f.label)), h('td', null, f.value || (f.source === 'passbook' ? '(copy from passbook)' : '________________')), h('td', null, f.sourceLabel ? f.sourceLabel.en : 'To fill in')))),
      h('h3', null, 'Documents'), h('ul', null, pk.documents.map((d) => h('li', null, (d.status === 'ok' ? '[x] ' : '[ ] ') + bi(d.label) + ' (' + d.how.en + ')'))),
      h('h3', null, 'The family signs or declares themselves'), h('ul', null, pk.declarations.map((d) => h('li', null, d.en))),
      pk.gaps.length ? [h('h3', null, 'Still missing'), h('ul', null, pk.gaps.map((g) => h('li', null, g.en)))] : null,
      h('p', null, 'Where to file: ' + pk.submit.en + (pk.office ? ' · Office: ' + pk.office.en : ''))));
    window.print();
  }

  // ---------- start ----------
  api('meta').then((m) => {
    META = m;
    document.getElementById('samplebar').hidden = !m.provider.sample;
    document.getElementById('statename').textContent = m.state.label.en;
    render();
  }).catch(() => { main.appendChild(h('p', { class: 'err' }, 'सर्वर से जुड़ नहीं पाए · Could not reach the server. Check the internet and reload.')); });
  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
})();
