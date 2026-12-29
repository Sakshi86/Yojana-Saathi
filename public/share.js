// "Send a paper": a partner site (see doc-share-core.js) opens this page, says which paper it needs,
// and the visitor picks one saved file to send back. Nothing is sent until they tap Send.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const W = window.Wallet, D = window.DocShare;
  const opener = window.opener;
  let partner = null; // { origin, name, req }

  const say = (t) => { $('msg').textContent = t; };
  const kb = (n) => (n >= 1024 * 1024 ? (n / 1024 / 1024).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
  function finish(text) { $('list').innerHTML = ''; $('who').textContent = text; $('who').classList.add('share-done'); $('cancel').hidden = true; setTimeout(() => { try { window.close(); } catch (e) { /* the browser may keep the tab */ } }, 1500); }

  if (!opener) {
    $('who').textContent = 'यह पेज साथी साइट से खुलता है · Open this page from a partner site, such as Property Tax Saathi, with its "Pick from my Jan Saathi documents" button.';
    $('cancel').hidden = true;
    return;
  }
  // Tell the partner sites this page is ready. A message only reaches a page on the origin named here.
  Object.keys(D.PARTNERS).concat(/^http:\/\/(localhost|127\.0\.0\.1)/.test(location.origin) ? ['*'] : []).forEach((o) => {
    try { opener.postMessage({ type: 'jansaathi:ready' }, o); } catch (e) { /* wrong origin: dropped */ }
  });

  window.addEventListener('message', (e) => {
    if (e.source !== opener || partner) return;
    const name = D.partnerName(e.origin, location.origin);
    const req = name && D.cleanRequest(e.data);
    if (!req) return;
    partner = { origin: e.origin, name, req };
    $('who').textContent = name + ' (' + e.origin.replace(/^https?:\/\//, '') + ') एक कागज़ माँग रहा है · asks for one paper' + (req.purpose ? ': ' + req.purpose : '') + '.';
    draw();
  });

  function draw() {
    if (!W.available()) { say('यह ब्राउज़र फ़ाइलें नहीं रख सकता · This browser cannot keep files (it may be in private mode).'); return; }
    W.allFiles().then((all) => {
      const files = D.offerList(all, partner.req);
      const ul = $('list'); ul.innerHTML = '';
      if (!files.length) { say(partner.req.accept === 'image' ? 'कोई फ़ोटो सहेजी नहीं है · No photos saved yet. Add a photo in My details, then try again from ' + partner.name + '.' : 'कोई कागज़ सहेजा नहीं है · No papers saved yet. Add them in My details, then try again.'); return; }
      say('');
      files.forEach((rec) => {
        const li = document.createElement('li');
        const what = document.createElement('div'); what.className = 'what';
        const b = document.createElement('b'); b.textContent = W.label(rec.docId);
        const s = document.createElement('small'); s.textContent = (rec.type === 'application/pdf' ? '📄 ' : '🖼️ ') + rec.name + ' · ' + kb(rec.size) + ' · ' + rec.added;
        what.appendChild(b); what.appendChild(s);
        const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'btn primary'; btn.textContent = 'भेजें · Send';
        btn.setAttribute('aria-label', 'Send ' + W.label(rec.docId) + ' to ' + partner.name);
        btn.addEventListener('click', () => send(rec));
        li.appendChild(what); li.appendChild(btn); ul.appendChild(li);
      });
    });
  }

  function send(rec) {
    W.getFile(rec.id).then((full) => {
      if (!full || !full.buf) { say('फ़ाइल नहीं मिली · That file is gone. Please add it again in My details.'); return; }
      const buf = full.buf.slice(0);
      opener.postMessage({ type: 'jansaathi:doc', docId: full.docId, name: full.name, mime: full.type, buf }, partner.origin, [buf]);
      finish('भेज दिया · Sent to ' + partner.name + '. आप यह टैब बंद कर सकते हैं · You can close this tab and go back.');
    }).catch(() => say('फ़ाइल नहीं खुली · Could not open that file.'));
  }

  $('cancel').addEventListener('click', () => {
    if (partner) { try { opener.postMessage({ type: 'jansaathi:cancel' }, partner.origin); } catch (e) { /* tab gone */ } }
    finish('रद्द किया · Cancelled. Nothing was sent.');
  });
})();
