// Jan Saathi document wallet: the family's papers, uploaded once on "My details" and used by
// Schemes, Health claim and Home and city. Files are kept ONLY in this phone's browser (IndexedDB);
// nothing is sent to any server. The tick list ("ys.mydocs") and a count of uploaded files per paper
// ("ys.uploaded") stay in localStorage so pages can show what is ready without waiting.
(function () {
  'use strict';
  const get = (k, d) => { try { const v = localStorage.getItem('ys.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
  const set = (k, v) => { try { localStorage.setItem('ys.' + k, JSON.stringify(v)); } catch (e) { /* storage can be blocked */ } };

  const MAX_BYTES = 10 * 1024 * 1024; // per file, after shrinking photos
  const MAX_FILES = 6; // per paper (front, back, a few bill pages)

  // Labels for every paper the modules ask for. Scheme papers from /api/schemes add to these.
  const LABELS = {
    aadhaar: { hi: 'आधार कार्ड', en: 'Aadhaar card' },
    ration: { hi: 'राशन कार्ड', en: 'Ration card' },
    income: { hi: 'आय प्रमाण पत्र', en: 'Income certificate' },
    bank: { hi: 'बैंक पासबुक', en: 'Bank passbook' },
    policy: { hi: 'स्वास्थ्य बीमा पॉलिसी या कार्ड', en: 'Health insurance policy or card' },
    bills: { hi: 'अस्पताल के बिल और डिस्चार्ज कागज़', en: 'Hospital bills and discharge papers' },
    rejection: { hi: 'क्लेम नामंज़ूरी या भुगतान का पत्र', en: 'Claim rejection or settlement letter' },
    doctor: { hi: 'डॉक्टर का पत्र', en: "Treating doctor's letter" },
    proptax: { hi: 'प्रॉपर्टी टैक्स का बिल या रसीद', en: 'Property tax bill or receipt' },
    deed: { hi: 'रजिस्ट्री, अलॉटमेंट पत्र या वसीयत', en: 'Sale deed, allotment letter or will' },
    heir: { hi: 'वारिस या उत्तराधिकार प्रमाण पत्र', en: 'Legal heir or succession certificate' },
  };
  // How "My details" groups the papers.
  const GROUPS = [
    { hi: 'पहचान और आय', en: 'ID and income', ids: ['aadhaar', 'ration', 'income', 'bank', 'resid', 'caste', 'age', 'photo', 'bpl'] },
    { hi: 'स्वास्थ्य क्लेम', en: 'Health claim', ids: ['policy', 'bills', 'rejection', 'doctor'] },
    { hi: 'घर और प्रॉपर्टी', en: 'Home and property', ids: ['proptax', 'deed', 'heir', 'land'] },
    { hi: 'और योजना कागज़', en: 'Other scheme papers', ids: [] }, // everything else
  ];
  const label = (id) => { const d = LABELS[id] || { hi: '', en: id }; return (d.hi && d.hi !== d.en ? d.hi + ' · ' : '') + d.en; };
  function addLabels(docs) {
    Object.keys(docs || {}).forEach((id) => { const d = docs[id]; if (d && d.en && !LABELS[id]) LABELS[id] = { hi: d.hi || '', en: d.en }; });
  }

  // ---- ticks and counts (synchronous) ----
  const ticks = () => { const d = get('mydocs', {}); return d && typeof d === 'object' ? d : {}; };
  const counts = () => { const d = get('uploaded', {}); return d && typeof d === 'object' ? d : {}; };
  const fileCount = (id) => counts()[id] || 0;
  const hasDoc = (id) => !!ticks()[id] || fileCount(id) > 0;
  function setTick(id, on) { const t = ticks(); if (on) t[id] = true; else delete t[id]; set('mydocs', t); }
  function bump(id, n) { const c = counts(); c[id] = Math.max(0, (c[id] || 0) + n); if (!c[id]) delete c[id]; set('uploaded', c); }

  // ---- the files themselves (IndexedDB) ----
  let dbp = null;
  const available = () => typeof indexedDB !== 'undefined' && indexedDB !== null;
  function db() {
    if (!available()) return Promise.reject(new Error('no-idb'));
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open('jansaathi', 1);
      req.onupgradeneeded = () => { const s = req.result.createObjectStore('files', { keyPath: 'id' }); s.createIndex('docId', 'docId'); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => { dbp = null; reject(req.error); };
    });
    return dbp;
  }
  function tx(mode, fn) {
    return db().then((d) => new Promise((resolve, reject) => {
      const t = d.transaction('files', mode); const s = t.objectStore('files');
      let out; const r = fn(s);
      if (r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => resolve(out); t.onerror = () => reject(t.error); t.onabort = () => reject(t.error);
    }));
  }
  const readBuf = (blob) => (blob.arrayBuffer ? blob.arrayBuffer() : new Promise((res, rej) => {
    const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => rej(fr.error); fr.readAsArrayBuffer(blob);
  }));
  const toBlob = (rec) => new Blob([rec.buf], { type: rec.type || 'application/octet-stream' });

  // Phone camera photos are often 4 to 8 MB; shrink them so many papers fit and they share quickly.
  function shrink(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 1.5 * 1024 * 1024 || typeof createImageBitmap !== 'function') return Promise.resolve(file);
    return createImageBitmap(file).then((bmp) => {
      const scale = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas'); c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
      const ctx = c.getContext('2d'); if (!ctx) return file;
      ctx.drawImage(bmp, 0, 0, c.width, c.height);
      return new Promise((res) => c.toBlob((b) => res(b && b.size < file.size ? b : file), 'image/jpeg', 0.82));
    }).catch(() => file);
  }

  function addFile(docId, file) {
    if (!file) return Promise.reject(new Error('none'));
    if (!/^image\//.test(file.type) && file.type !== 'application/pdf') return Promise.reject(new Error('type'));
    if (fileCount(docId) >= MAX_FILES) return Promise.reject(new Error('many'));
    return shrink(file).then((f) => {
      if (f.size > MAX_BYTES) throw new Error('big');
      return readBuf(f).then((buf) => {
        const isJpeg = f !== file;
        const name = (file.name || 'photo').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 80);
        const rec = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), docId, name: isJpeg ? name.replace(/\.\w+$/, '') + '.jpg' : name,
          type: f.type || file.type, size: buf.byteLength, added: new Date().toISOString().slice(0, 10), buf };
        return tx('readwrite', (s) => s.put(rec)).then(() => { bump(docId, 1); return rec; });
      });
    });
  }
  const listFiles = (docId) => tx('readonly', (s) => s.index('docId').getAll(docId)).then((a) => (a || []).sort((x, y) => (x.id < y.id ? -1 : 1))).catch(() => []);
  const getFile = (id) => tx('readonly', (s) => s.get(id));
  // Every saved file, for the Send a paper page.
  const allFiles = () => tx('readonly', (s) => s.getAll()).then((a) => a || []).catch(() => []);
  function deleteFile(id) {
    return getFile(id).then((rec) => (rec ? tx('readwrite', (s) => s.delete(id)).then(() => { bump(rec.docId, -1); return rec; }) : null));
  }
  function clearFiles() {
    set('uploaded', {});
    if (!available()) return Promise.resolve();
    return tx('readwrite', (s) => s.clear()).catch(() => {});
  }
  // Recount from the files themselves, in case browser storage was cleared or a tab was closed mid-save.
  function recount() {
    return tx('readonly', (s) => s.getAll()).then((all) => {
      const c = {}; (all || []).forEach((r) => { c[r.docId] = (c[r.docId] || 0) + 1; }); set('uploaded', c); return c;
    }).catch(() => counts());
  }
  // The uploaded papers for some paper ids, as File objects for sharing.
  function filesFor(ids) {
    return Promise.all(ids.map((id) => listFiles(id))).then((lists) => [].concat(...lists).map((r) => {
      const b = toBlob(r);
      try { return new File([b], label(r.docId).split(' · ').pop().replace(/[^\w ]+/g, '') + ' - ' + r.name, { type: r.type }); } catch (e) { return b; }
    }));
  }

  // ---- view a file ----
  function view(rec) {
    const url = URL.createObjectURL(toBlob(rec));
    if (rec.type === 'application/pdf') {
      const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000); return;
    }
    const ov = document.createElement('div'); ov.className = 'viewer'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', rec.name);
    const img = document.createElement('img'); img.src = url; img.alt = label(rec.docId);
    const close = document.createElement('button'); close.type = 'button'; close.className = 'btn'; close.textContent = 'बंद करें · Close';
    const done = () => { URL.revokeObjectURL(url); ov.remove(); };
    close.addEventListener('click', done); ov.addEventListener('click', (e) => { if (e.target === ov) done(); });
    ov.appendChild(img); ov.appendChild(close); document.body.appendChild(ov); close.focus();
  }

  const kb = (n) => (n >= 1024 * 1024 ? (n / 1024 / 1024).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
  const ERRS = {
    type: 'सिर्फ़ फ़ोटो या PDF · Only photos or PDF files.',
    big: 'फ़ाइल 10 MB से बड़ी है · File is over 10 MB.',
    many: 'इस कागज़ के लिए 6 फ़ाइलें हो चुकीं · This paper already has 6 files.',
    store: 'फ़ोन में जगह नहीं या ब्राउज़र रोक रहा है · Could not save: phone storage is full or the browser blocked it.',
  };

  // One row of the wallet: tick, Photo and File buttons, and the uploaded files with View and Delete.
  // opts.onChange() runs whenever this paper's state changes.
  function row(id, opts) {
    opts = opts || {};
    const li = document.createElement('li'); li.className = 'docrow'; li.dataset.doc = id;
    const lab = document.createElement('label');
    const box = document.createElement('input'); box.type = 'checkbox'; box.value = id; box.checked = hasDoc(id);
    const sp = document.createElement('span'); sp.textContent = opts.text || label(id);
    const badge = document.createElement('em'); badge.className = 'fbadge';
    lab.appendChild(box); lab.appendChild(sp); lab.appendChild(badge); li.appendChild(lab);

    const acts = document.createElement('div'); acts.className = 'upacts';
    const mk = (txt, accept, capture, cls) => {
      const l = document.createElement('label'); l.className = 'upbtn ' + cls;
      const t = document.createElement('span'); t.textContent = txt;
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = accept; inp.className = 'upin';
      if (capture) inp.setAttribute('capture', 'environment'); else inp.multiple = true;
      l.appendChild(t); l.appendChild(inp); acts.appendChild(l); return inp;
    };
    const cam = mk('📷 फ़ोटो लें · Photo', 'image/*', true, 'up-cam');
    const pick = mk('📎 फ़ाइल चुनें · File', 'image/*,application/pdf', false, 'up-file');
    const msg = document.createElement('p'); msg.className = 'upmsg'; msg.setAttribute('aria-live', 'polite');
    const files = document.createElement('ul'); files.className = 'files';
    if (available()) { li.appendChild(acts); li.appendChild(msg); li.appendChild(files); }

    const changed = () => { if (opts.onChange) opts.onChange(id); };
    function sync() {
      const n = fileCount(id);
      box.checked = hasDoc(id);
      li.classList.toggle('done', box.checked);
      li.classList.toggle('has-files', n > 0);
      badge.textContent = n ? '📎 ' + n : '';
      pick.parentElement.querySelector('span').textContent = n ? '📎 और जोड़ें · Add more' : '📎 फ़ाइल चुनें · File';
    }
    function draw() {
      return listFiles(id).then((list) => {
        files.innerHTML = '';
        list.forEach((rec) => {
          const f = document.createElement('li');
          const nm = document.createElement('span'); nm.className = 'fname';
          nm.textContent = (rec.type === 'application/pdf' ? '📄 ' : '🖼️ ') + rec.name + ' · ' + kb(rec.size);
          const v = document.createElement('button'); v.type = 'button'; v.className = 'fbtn fview'; v.textContent = 'देखें · View';
          v.addEventListener('click', () => view(rec));
          const del = document.createElement('button'); del.type = 'button'; del.className = 'fbtn fdel'; del.textContent = 'हटाएँ · Delete';
          del.setAttribute('aria-label', 'Delete ' + rec.name);
          del.addEventListener('click', () => {
            if (typeof window.confirm === 'function' && !window.confirm('यह फ़ाइल इस फ़ोन से हटाएँ? · Delete this file from this phone?')) return;
            deleteFile(rec.id).then(() => { msg.textContent = 'हटा दी · Deleted'; sync(); draw(); changed(); });
          });
          f.appendChild(nm); f.appendChild(v); f.appendChild(del); files.appendChild(f);
        });
      });
    }
    function upload(inp) {
      const list = Array.from(inp.files || []); inp.value = '';
      if (!list.length) return Promise.resolve();
      msg.textContent = 'सहेज रहे हैं… · Saving…';
      return list.reduce((p, file) => p.then((errs) => addFile(id, file).then(() => errs, (e) => errs.concat(ERRS[e.message] || ERRS.store))), Promise.resolve([]))
        .then((errs) => {
          msg.textContent = errs.length ? errs[0] : 'इस फ़ोन में सहेजी ✓ · Saved on this phone';
          sync(); changed(); return draw();
        });
    }
    cam.addEventListener('change', () => upload(cam));
    pick.addEventListener('change', () => upload(pick));
    box.addEventListener('change', () => {
      if (!box.checked && fileCount(id)) { box.checked = true; msg.textContent = 'फ़ाइल हटाने के लिए "हटाएँ" दबाएँ · To remove, delete the file below.'; return; }
      setTick(id, box.checked); sync(); changed();
    });
    li.refresh = () => { sync(); return draw(); };
    li.upload = upload; // used by tests
    sync(); draw(); ready.then(sync);
    return li;
  }

  // Share a letter or a scheme card with the uploaded papers attached, where the phone allows it.
  // Returns 'files' (shared with papers), 'text' (shared text only) or 'none'.
  function share(title, text, ids) {
    return filesFor(ids || []).then((fs) => {
      if (fs.length && navigator.canShare && navigator.canShare({ files: fs })) {
        return navigator.share({ title, text, files: fs }).then(() => 'files', () => 'none');
      }
      if (navigator.share) return navigator.share({ title, text }).then(() => 'text', () => 'none');
      return 'none';
    });
  }

  // Save copies of the uploaded papers to the phone's Downloads, for attaching by hand where sharing files isn't possible.
  function download(ids) {
    return Promise.all(ids.map((id) => listFiles(id))).then((lists) => {
      const all = [].concat(...lists);
      all.forEach((r) => {
        const url = URL.createObjectURL(toBlob(r));
        const a = document.createElement('a'); a.href = url; a.download = r.name; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      });
      return all.length;
    });
  }
  // "Send with papers" button: share the text with the uploaded papers attached; where the phone can't,
  // share or copy the text and save the papers to Downloads so they can be attached by hand.
  function send(title, text, ids, out) {
    const have = ids.filter((id) => fileCount(id) > 0);
    const say = (t) => { if (out) out.textContent = t; };
    return share(title, text, have).then((how) => {
      if (how === 'files') { say('कागज़ों के साथ भेजने के लिए खुल गया ✓ · Opened your share menu with the letter and ' + have.length + ' paper(s).'); return how; }
      if (!have.length) { say(how === 'none' && !navigator.share ? 'कोई कागज़ अपलोड नहीं है; पत्र कॉपी या WhatsApp करें · No papers uploaded yet; copy the letter or use WhatsApp.' : 'पत्र भेजने के लिए खुल गया · Opened your share menu with the letter. No papers are uploaded yet.'); return how; }
      return download(have).then((n) => {
        say('यह फ़ोन फ़ाइलें सीधे नहीं भेज सकता। ' + n + ' कागज़ Downloads में सहेजे, उन्हें ईमेल या WhatsApp में जोड़ें · This phone can\'t attach files directly. ' + n + ' paper file(s) were saved to Downloads; attach them to your email or WhatsApp.');
        return how === 'none' ? 'download' : how;
      });
    });
  }
  // A checklist of papers for a module page: rows with upload, plus a progress line naming what is missing.
  function checklist(listEl, progEl, items) {
    listEl.innerHTML = '';
    const draw = () => {
      const missing = items.filter(([id]) => !hasDoc(id));
      const n = items.length - missing.length;
      progEl.textContent = n + ' / ' + items.length + ' तैयार · ' + n + ' of ' + items.length + ' ready' +
        (missing.length ? '. बाकी · Still needed: ' + missing.map(([, t]) => t.split(' · ').pop()).join(', ') : '');
      progEl.classList.toggle('full', !missing.length);
    };
    items.forEach(([id, text]) => listEl.appendChild(row(id, { text, onChange: draw })));
    draw(); ready.then(draw);
    return draw;
  }

  const ready = available() ? recount() : Promise.resolve(counts()); // keep the counts honest with what is really stored
  window.Wallet = { LABELS, GROUPS, label, addLabels, ticks, hasDoc, setTick, fileCount, available, addFile, listFiles, allFiles, getFile, deleteFile, clearFiles,
    recount, ready: () => ready, filesFor, download, checklist, send, view, row, share, MAX_BYTES, MAX_FILES };
})();
