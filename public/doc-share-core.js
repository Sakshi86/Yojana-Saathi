// Sharing one paper from the Jan Saathi document wallet with a partner site, such as Property Tax Saathi.
// The partner opens /share.html in a new tab; the two pages talk with postMessage. Only the partner sites
// below can ask, the visitor picks the one file to send, and nothing goes through any server.
// Pure rules here so they can be tested in Node; share.js does the page work.
(function (root) {
  'use strict';
  const PARTNERS = {
    'https://property-tax-saathi.vercel.app': 'Property Tax Saathi',
  };
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
  const ID = /^[a-z][a-z0-9_-]{0,23}$/;

  // A partner site may ask. Local test servers count only when this page is itself on a local server.
  function partnerName(origin, selfOrigin) {
    if (typeof origin !== 'string') return null;
    if (Object.prototype.hasOwnProperty.call(PARTNERS, origin)) return PARTNERS[origin];
    if (LOCAL.test(origin) && LOCAL.test(String(selfOrigin || ''))) return 'Local test site';
    return null;
  }

  // Keep only what the page needs from a request, as plain text.
  function cleanRequest(data) {
    if (!data || typeof data !== 'object' || data.type !== 'jansaathi:request') return null;
    const want = (Array.isArray(data.want) ? data.want : []).filter((x) => typeof x === 'string' && ID.test(x)).slice(0, 6);
    const accept = data.accept === 'image' ? 'image' : 'any';
    const purpose = typeof data.purpose === 'string' ? data.purpose.replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) : '';
    return { want, accept, purpose };
  }

  // Which saved files to offer, the asked-for papers first. Files: [{ id, docId, name, type, size }].
  function offerList(files, req) {
    const ok = (f) => f && (req.accept !== 'image' || /^image\//.test(f.type || ''));
    const rank = (f) => { const i = req.want.indexOf(f.docId); return i < 0 ? req.want.length : i; };
    return (files || []).filter(ok).sort((a, b) => rank(a) - rank(b) || (a.id < b.id ? -1 : 1));
  }

  const api = { PARTNERS, partnerName, cleanRequest, offerList };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DocShare = api;
})(typeof window !== 'undefined' ? window : this);
