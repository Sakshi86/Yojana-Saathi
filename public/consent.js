// Consent screen: the citizen sees who is asking and why, ticks which records to share, confirms with a
// one-time code sent to their own mobile, and allows or refuses. Shaped after DigiLocker's consent page.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  window.Saathi.textSize();
  const request = new URLSearchParams(location.hash.slice(1)).get('req');
  let codeSent = false;

  async function post(action, body) {
    const r = await fetch('/api/benefits/' + action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || 'Something went wrong');
    return data;
  }
  const fatal = (msg) => { $('loading').hidden = true; $('fatal').hidden = false; $('fatal').textContent = msg; };
  const showErr = (msg) => { $('err').textContent = msg || ''; };
  const picked = () => Array.from(document.querySelectorAll('#docs input:checked')).map((i) => i.value);

  if (!request) return fatal('यह लिंक अधूरा है · This link is incomplete. Ask the operator to start again.');

  post('consent-request', { request }).then((info) => {
    $('loading').hidden = true;
    ['ask', 'pick', 'signin'].forEach((id) => { $(id).hidden = false; });
    $('samplebar').hidden = !info.provider.sample;
    const org = info.operator.org ? ' (' + info.operator.org + ')' : '';
    $('who').textContent = info.operator.name + org + ' योजना साथी के ज़रिए ये रिकॉर्ड देखना चाहते हैं · ' + info.operator.name + org + ' wants to see these records through Yojana Saathi.';
    $('purpose-hi').textContent = info.purpose.hi;
    $('purpose-en').textContent = info.purpose.en;
    const until = new Date(info.expiresAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
    $('validity').textContent = 'अनुमति 30 मिनट तक काम करेगी · The operator can use your permission for 30 minutes. This page works until ' + until + '.';

    info.docs.forEach((d) => {
      const li = document.createElement('li'); const lab = document.createElement('label');
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.value = d.id; cb.checked = true;
      const sp = document.createElement('span');
      const b = document.createElement('b'); b.textContent = d.label.hi + ' · ' + d.label.en;
      const sm = document.createElement('small'); sm.className = 'en'; sm.textContent = d.issuer.hi + ' · ' + d.issuer.en;
      sp.appendChild(b); sp.appendChild(sm); lab.appendChild(cb); lab.appendChild(sp); li.appendChild(lab); $('docs').appendChild(li);
    });

    if (info.sampleAccounts.length) {
      $('signin-title').textContent = 'नमूना डिजिलॉकर में साइन इन · Sign in to the sample DigiLocker';
      const box = $('accounts'); box.hidden = false;
      const lead = document.createElement('p'); lead.className = 'muted';
      lead.textContent = 'डेमो के लिए एक नमूना व्यक्ति चुनें · For the demo, pick a made-up person:';
      box.appendChild(lead);
      info.sampleAccounts.forEach((a) => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'btn small';
        b.textContent = a.name + ' · ' + a.mobile + ' · ' + a.note;
        b.addEventListener('click', () => { $('mobile').value = a.mobile; showErr(''); });
        box.appendChild(b);
      });
    }
  }).catch((e) => fatal(e.message));

  $('send').addEventListener('click', async () => {
    showErr('');
    const mobile = $('mobile').value.replace(/\D/g, '');
    if (mobile.length < 10) return showErr('10 अंकों का मोबाइल नंबर लिखें · Enter a 10-digit mobile number.');
    $('send').disabled = true;
    try {
      const r = await post('consent-signin', { request, mobile });
      codeSent = true;
      $('otpbox').hidden = false;
      $('otplabel').textContent = r.maskedMobile + ' पर भेजा गया कोड · Code sent to ' + r.maskedMobile;
      if (r.demoOtp) { $('demootp').hidden = false; $('demootp').textContent = 'नमूना कोड · Sample code: ' + r.demoOtp + ' (a real one comes by SMS)'; }
      $('allow').disabled = false;
      $('otp').focus();
    } catch (e) { showErr(e.message); } finally { $('send').disabled = false; }
  });

  function finish(title, text, url) {
    ['ask', 'pick', 'signin'].forEach((id) => { $(id).hidden = true; });
    $('done').hidden = false; $('done-title').textContent = title; $('done-text').textContent = text; $('back').href = url;
  }

  $('allow').addEventListener('click', async () => {
    showErr('');
    const allow = picked();
    if (!codeSent) return showErr('पहले कोड भेजें · Send the code first.');
    if (!allow.length) return showErr('कम से कम एक रिकॉर्ड चुनें, या "अनुमति न दें" दबाएँ · Tick at least one record, or press "Don\'t allow".');
    $('allow').disabled = true;
    try {
      const r = await post('consent-approve', { request, mobile: $('mobile').value, otp: $('otp').value, allow, decision: 'allow' });
      const names = r.docs.map((d) => d.label.en).join(', ');
      const missing = r.notInLocker.length ? ' Not in your locker: ' + r.notInLocker.map((d) => d.label.en).join(', ') + '.' : '';
      finish('अनुमति दी गई ✓ · Permission given', 'Shared: ' + names + '.' + missing + ' अब फ़ोन ऑपरेटर को वापस दें · Now hand the phone back to the operator.', r.returnUrl);
    } catch (e) { showErr(e.message); $('allow').disabled = false; }
  });

  $('deny').addEventListener('click', async () => {
    try {
      const r = await post('consent-approve', { request, decision: 'deny' });
      finish('कुछ साझा नहीं किया · Nothing was shared', 'आपके रिकॉर्ड नहीं दिखाए गए · Your records were not shown to anyone.', r.returnUrl);
    } catch (e) { showErr(e.message); }
  });
})();
