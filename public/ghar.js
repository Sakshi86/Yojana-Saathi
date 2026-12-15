// Ghar Saathi: plain answers to common property tax questions and a ready-to-send civic complaint, for
// Mumbai, Delhi and Bengaluru first (the Property Tax Saathi plan), with general guidance for other cities.
// Runs on the phone only. City helplines and apps change: the page asks people to check the official site.
(function () {
  'use strict';
  const P = window.Saathi;
  const $ = (id) => document.getElementById(id);
  P.textSize();

  const CITIES = {
    mumbai: { label: 'मुंबई · Mumbai', body: 'Brihanmumbai Municipal Corporation (BMC)', site: 'portal.mcgm.gov.in', app: 'MyBMC app', phone: '1916' },
    delhi: { label: 'दिल्ली · Delhi', body: 'Municipal Corporation of Delhi (MCD)', site: 'mcdonline.nic.in', app: 'MCD 311 app', phone: '155305' },
    bengaluru: { label: 'बेंगलुरु · Bengaluru', body: 'Bengaluru city corporation (formerly BBMP)', site: 'bbmptax.karnataka.gov.in', app: 'Sahaaya app', phone: '1533' },
    other: { label: 'दूसरा शहर · Other city', body: 'your municipal corporation or council', site: '', app: '', phone: '' },
  };
  P.chips('city', 'city', Object.keys(CITIES).map((k) => [k, CITIES[k].label]));

  const TAXQ = {
    pay: {
      label: 'टैक्स कैसे भरें · How do I pay?',
      hi: 'पुरानी रसीद पर लिखा प्रॉपर्टी ID लेकर नगर निगम की वेबसाइट पर ऑनलाइन भरें, या वार्ड ऑफ़िस में। रसीद ज़रूर रखें।',
      steps: ['Find the property ID on your last bill or receipt.', 'Pay on the city\'s official tax site, or at the ward office or citizen service centre.',
        'Many cities give a discount for paying early in the financial year (from April). The official site shows this year\'s last date.', 'Download and keep the receipt.'],
      docs: ['proptax'], letter: null,
    },
    wrong: {
      label: 'बिल ग़लत या ज़्यादा · Bill looks wrong',
      hi: 'एरिया, इस्तेमाल (घर या दुकान), मालिक का नाम और पुराना बकाया जाँचें। गड़बड़ हो तो वार्ड ऑफ़िस में लिखित आपत्ति दें और पावती लें।',
      steps: ['Check the area, the use (home or shop), the owner\'s name and any old arrears on the bill.', 'Write an objection to the ward or assessment office with the old receipt and your property papers.',
        'Get a dated acknowledgement and keep it.', 'Ask whether you should pay the undisputed part meanwhile, so interest doesn\'t build up.'],
      docs: ['proptax', 'deed'],
      letter: (f, c) => ['To', 'The Assessment Officer / Ward Officer, ' + c.body, f.locality || '[ward / locality]', '',
        'Subject: Request to correct property tax bill, property ID [property ID]', '', 'Sir or Madam,', '',
        'I am the owner of the property at [address] in ' + (f.locality || '[locality]') + '. The property tax bill for [year] appears to be wrong because [the area / use / owner name / arrears] shown does not match the records.',
        '', 'I request you to verify the details and issue a corrected bill. A copy of the last paid receipt and the property papers are enclosed.', '',
        'Yours faithfully,', f.owner || '[your name]', '[phone number]'].join('\n'),
    },
    mutation: {
      label: 'नाम बदलवाना · Change the owner\'s name',
      hi: 'घर ख़रीदा या विरासत में मिला? टैक्स रिकॉर्ड में नाम बदलवाने (म्यूटेशन) के लिए आवेदन दें।',
      steps: ['Collect the sale deed, or the will or succession papers and the previous owner\'s death certificate.', 'Add the latest paid tax receipt and your ID and address proof.',
        'Apply online where your city allows it, or at the ward office, and keep the acknowledgement.', 'Other legal heirs may need to give a no-objection letter.'],
      docs: ['deed', 'proptax', 'aadhaar'],
      letter: (f, c) => ['To', 'The Assessment Officer, ' + c.body, f.locality || '[ward / locality]', '',
        'Subject: Application to transfer property tax record (mutation), property ID [property ID]', '', 'Sir or Madam,', '',
        'The property at [address] has come to me by [sale on DATE / inheritance from NAME]. I request that the property tax record be transferred to my name, ' + (f.owner || '[your name]') + '.',
        '', 'Enclosed: [sale deed / will or succession certificate], the latest paid tax receipt, and my ID and address proof.', '',
        'Yours faithfully,', f.owner || '[your name]', '[phone number]'].join('\n'),
    },
    arrears: {
      label: 'पुराना बकाया · Old dues',
      hi: 'बकाया पर ब्याज या जुर्माना बढ़ता रहता है। जल्दी भरें, और पूछें कि शहर में कोई माफ़ी या छूट योजना चल रही है या नहीं।',
      steps: ['Check the arrears and interest on the official site using the property ID.', 'Pay as soon as you can, since interest keeps adding up.',
        'Ask the ward office whether any one-time settlement or interest waiver scheme is open.'],
      docs: ['proptax'], letter: null,
    },
  };
  P.chips('taxq', 'taxq', Object.keys(TAXQ).map((k) => [k, TAXQ[k].label]));

  const ISSUES = {
    garbage: ['कूड़ा नहीं उठा · Garbage not collected', 'garbage has not been collected'],
    light: ['स्ट्रीट लाइट ख़राब · Street light not working', 'the street light is not working'],
    water: ['पानी नहीं / लीकेज · No water or a leaking pipe', 'there is no water supply or a pipe is leaking'],
    pothole: ['सड़क में गड्ढा · Pothole', 'there is a dangerous pothole on the road'],
    drain: ['नाली / सीवर भरा · Drain or sewer overflowing', 'the drain or sewer is blocked and overflowing'],
    mosquito: ['मच्छर / फ़ॉगिंग · Mosquitoes, fogging needed', 'there are many mosquitoes and fogging is needed'],
  };
  P.chips('issue', 'issue', Object.keys(ISSUES).map((k) => [k, ISSUES[k][0]]));
  P.chips('since', 'since', [['today', 'आज · Today'], ['week', 'कुछ दिन · A few days'], ['month', 'हफ़्तों से · Weeks or more']]);

  let mode = 'tax';
  function setMode(m) {
    mode = m;
    $('pane-tax').hidden = m !== 'tax'; $('pane-fix').hidden = m !== 'fix';
    $('tab-tax').classList.toggle('sel', m === 'tax'); $('tab-fix').classList.toggle('sel', m === 'fix');
    $('tab-tax').setAttribute('aria-selected', String(m === 'tax')); $('tab-fix').setAttribute('aria-selected', String(m === 'fix'));
    $('result').hidden = true;
  }
  $('tab-tax').addEventListener('click', () => setMode('tax'));
  $('tab-fix').addEventListener('click', () => setMode('fix'));

  function whereText(c, kind) {
    if (!c.site && !c.app) return kind === 'tax' ? 'Your municipal corporation\'s official website or ward office.' : 'Your municipal corporation\'s complaint app, helpline or ward office.';
    return kind === 'tax'
      ? c.body + ': official site ' + c.site + ', or the ward office. Helpline ' + c.phone + '.'
      : c.body + ': ' + c.app + ', or call ' + c.phone + '. Note the complaint number you get.';
  }

  function showDocs(ids) {
    const mine = P.getDocs();
    $('gdocs').innerHTML = '';
    $('docscard').hidden = !ids.length;
    ids.forEach((id) => {
      const d = P.EXTRA_DOCS[id] || { hi: 'आधार', en: 'Aadhaar card' };
      const li = document.createElement('li'); const lab = document.createElement('label');
      const box = document.createElement('input'); box.type = 'checkbox'; box.checked = !!mine[id];
      box.addEventListener('change', () => { mine[id] = box.checked; P.saveDocs(mine); li.classList.toggle('done', box.checked); });
      const sp = document.createElement('span'); sp.textContent = d.hi + ' · ' + d.en;
      li.classList.toggle('done', box.checked);
      lab.appendChild(box); lab.appendChild(sp); li.appendChild(lab); $('gdocs').appendChild(li);
    });
  }

  let saveInfo = null;
  function render(title, hi, steps, where, docs, letter, ltitle) {
    $('rtitle').textContent = title;
    $('ans-hi').textContent = hi;
    $('ans-steps').innerHTML = '';
    steps.forEach((s) => { const li = document.createElement('li'); li.textContent = s; $('ans-steps').appendChild(li); });
    $('where-txt').textContent = where;
    showDocs(docs);
    $('lettercard').hidden = !letter;
    $('letter').value = letter || '';
    $('ltitle').textContent = ltitle || 'आपका पत्र · Your letter';
    $('wa').href = P.waLink($('letter').value);
    $('saved').textContent = '';
    $('result').hidden = false;
    $('result').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  $('gform').addEventListener('submit', (e) => {
    e.preventDefault();
    const cityId = P.picked('city');
    if (!cityId) { $('err').textContent = 'पहले शहर चुनें · Please pick your city first.'; return; }
    const c = CITIES[cityId];
    if (mode === 'tax') {
      const q = TAXQ[P.picked('taxq')];
      if (!q) { $('err').textContent = 'सवाल चुनें · Please pick a question.'; return; }
      $('err').textContent = '';
      const f = { owner: $('owner').value.trim(), locality: $('locality').value.trim() };
      saveInfo = q.letter ? { icon: '🏠', title: q.label.split(' · ')[1] + ' letter, ' + c.label.split(' · ')[1], followDays: 21 } : null;
      render(q.label, q.hi, q.steps, whereText(c, 'tax'), q.docs, q.letter ? q.letter(f, c) : '');
    } else {
      const k = P.picked('issue');
      if (!k) { $('err').textContent = 'समस्या चुनें · Please pick the problem.'; return; }
      $('err').textContent = '';
      const where = $('where').value.trim() || '[street and landmark]';
      const since = { today: 'It started today.', week: 'It has been like this for a few days.', month: 'It has been like this for several weeks.' }[P.picked('since')] || '';
      const text = 'Complaint to ' + c.body + ': At ' + where + ', ' + ISSUES[k][1] + '. ' + (since ? since + ' ' : '') +
        'This is causing difficulty to residents. Please send a team to fix it and share the complaint number. Photo attached. [your name], [phone number]';
      saveInfo = { icon: '🚧', title: ISSUES[k][0].split(' · ')[1] + ' at ' + where, followDays: 7 };
      render(ISSUES[k][0], 'यह शिकायत ऐप, हेल्पलाइन या WhatsApp से भेजें, फ़ोटो लगाएँ और शिकायत नंबर लिख लें। 7 दिन में काम न हो तो वार्ड ऑफ़िसर या पार्षद से बात करें।',
        ['Send the complaint with a clear photo.', 'Write down the complaint number you get.', 'If nothing happens in 7 days, follow up with the ward officer or your local councillor, quoting the number.'],
        whereText(c, 'fix'), [], text, 'आपकी शिकायत · Your complaint');
    }
  });

  $('letter').addEventListener('input', () => { $('wa').href = P.waLink($('letter').value); });
  $('listen').addEventListener('click', () => P.speak($('ans-hi').textContent, 'hi-IN'));
  $('copy').addEventListener('click', () => P.copyText($('letter').value).then((ok) => {
    if (!ok) $('letter').select();
    $('saved').textContent = ok ? 'कॉपी हो गया ✓ · Copied' : 'टेक्स्ट चुना गया है, कॉपी करें · Text selected, copy it now';
  }));
  $('save').addEventListener('click', () => {
    if (!saveInfo) return;
    P.addItem(Object.assign({ module: 'ghar' }, saveInfo));
    $('saved').textContent = 'सूची में जुड़ गया · Added to your list, with a check-back date.';
  });

  const prof = P.getProfile();
  if (prof.state === 'maharashtra') { const r = document.querySelector('input[name=city][value=mumbai]'); if (r) r.checked = true; }
  if (prof.state === 'delhi') { const r = document.querySelector('input[name=city][value=delhi]'); if (r) r.checked = true; }
  if (prof.state === 'karnataka') { const r = document.querySelector('input[name=city][value=bengaluru]'); if (r) r.checked = true; }
})();
