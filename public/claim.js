// Claim Saathi: explains a turned-down or cut health insurance claim in plain words and drafts the appeal letter.
// Everything runs on the phone: no answers are sent anywhere. The rules quoted are IRDAI's health insurance
// rules as of December 2026 (Master Circular on Health Insurance, 2024) and the Insurance Ombudsman route.
(function () {
  'use strict';
  const P = window.Saathi;
  const $ = (id) => document.getElementById(id);
  P.textSize();

  P.chips('cover', 'cover', [
    ['own', 'खुद/परिवार की पॉलिसी · My own or family policy'],
    ['group', 'ऑफ़िस वाली पॉलिसी · Through my employer'],
    ['pmjay', 'आयुष्मान भारत · Ayushman Bharat (PM-JAY)'],
  ]);
  P.chips('what', 'what', [
    ['rejected', 'पूरा क्लेम नामंज़ूर · Fully rejected'],
    ['partial', 'कम पैसा मिला · Paid less than the bill'],
    ['cashless', 'अस्पताल में कैशलेस मना · Cashless refused at hospital'],
    ['delay', 'कोई जवाब नहीं · No decision yet'],
  ]);

  // Each reason: what it means (Hindi, English), the strongest point to make, and the paragraph for the letter.
  const REASONS = {
    ped: {
      label: 'पुरानी बीमारी · Pre-existing illness',
      hi: 'कंपनी कह रही है कि बीमारी पॉलिसी लेने से पहले की थी। ऐसी बीमारी का इंतज़ार समय (वेटिंग पीरियड) 3 साल से ज़्यादा नहीं हो सकता।',
      en: 'The insurer says the illness existed before the policy started. Under IRDAI rules from 2024, the waiting period for a pre-existing illness can be at most 3 years, and years on an earlier policy you moved from count.',
      point: (y) => y === 'y3' || y === 'y5'
        ? 'You have been covered for more than 3 years without a break, so the pre-existing illness waiting period should be over. Ask them to pay.'
        : 'Check the waiting period printed in your policy schedule. If it is over, or the illness was not one you knew about, ask them to pay.',
      ground: (y) => y === 'y3' || y === 'y5'
        ? 'The claim has been declined as a pre-existing condition. The policy has been in force without a break for more than three years, so any waiting period for pre-existing conditions has ended, as IRDAI\'s rules cap that period at 36 months.'
        : 'The claim has been declined as a pre-existing condition. Please share the medical evidence showing that the condition existed before the policy began, and the exact waiting period that you are applying under the policy schedule.',
    },
    waiting: {
      label: 'वेटिंग पीरियड · Waiting period',
      hi: 'कुछ इलाज (जैसे मोतियाबिंद, हर्निया) पॉलिसी के पहले 1-2 साल में नहीं मिलते। देखें कि आपका वेटिंग पीरियड पूरा हुआ या नहीं।',
      en: 'Some treatments, such as cataract or hernia, are only covered after a fixed waiting period, often one or two years. Check whether yours had ended on the admission date.',
      point: () => 'Compare the admission date with the waiting period in your policy schedule, counting any earlier policy you moved from. If it had ended, ask them to pay.',
      ground: () => 'The claim has been declined under a waiting period. Counting continuous cover, including any earlier policy ported into this one, the waiting period that applies to this treatment had ended before the admission date. Please share the clause and the dates you relied on.',
    },
    nondisclosure: {
      label: 'जानकारी छिपाई · Not disclosed',
      hi: 'कंपनी कह रही है कि पॉलिसी लेते समय बीमारी नहीं बताई। 5 साल (60 महीने) लगातार बीमा के बाद कंपनी इस वजह से क्लेम नहीं रोक सकती, सिवाय साबित धोखे के।',
      en: 'The insurer says something was not declared when the policy was bought. After 5 years (60 months) of continuous cover, the moratorium rule means a claim cannot be refused on this ground unless fraud is proven.',
      point: (y) => y === 'y5'
        ? 'You have more than 5 years of continuous cover, so the moratorium period protects you. Ask them to pay.'
        : 'Ask them to show the proposal form and what exactly was not disclosed. If you did not know about the condition then, say so in the letter.',
      ground: (y) => y === 'y5'
        ? 'The claim has been declined for non-disclosure. The policy has run without a break for more than 60 months, so under IRDAI\'s moratorium rule it cannot be contested on grounds of non-disclosure except for established fraud, which is not the case here.'
        : 'The claim has been declined for non-disclosure. Please share a copy of the proposal form and the specific question and answer you rely on. The condition was not known or diagnosed when the proposal was signed.',
    },
    room: {
      label: 'कमरे का किराया · Room rent limit',
      hi: 'महँगे कमरे की वजह से पूरे बिल में से कटौती (प्रोपोर्शनेट डिडक्शन) हुई है। दवाइयों, इम्प्लांट और जाँच पर यह कटौती नहीं लग सकती।',
      en: 'Because the room cost more than the policy limit, the insurer cut the whole bill in the same ratio. IRDAI rules say this proportionate cut cannot be applied to medicines, consumables, implants, medical devices or diagnostics.',
      point: () => 'Ask for a recalculation that applies the room-rent cut only to room-linked charges, not to medicines, implants or tests.',
      ground: () => 'A proportionate deduction has been applied for room rent. As per IRDAI\'s rules, proportionate deductions cannot be applied to medicines, consumables, implants, medical devices and diagnostics. Please recalculate the claim and pay the difference.',
    },
    nonmed: {
      label: 'नॉन-मेडिकल खर्च · Non-medical items cut',
      hi: 'दस्ताने, किट जैसे सामान का पैसा काटा गया है। अगर पॉलिसी में "कंज़्यूमेबल्स कवर" है, तो ये मिलना चाहिए।',
      en: 'Items like gloves, kits or admission charges were deducted. If your policy has a consumables add-on, these should be paid. Either way, you can ask for an item-by-item list of deductions.',
      point: () => 'Ask for the itemised deduction list and check it against your policy. Items covered by a consumables add-on must be paid.',
      ground: () => 'Deductions have been made for items described as non-medical. Please share an item-by-item list of deductions with the policy clause for each, and pay the items that the policy, including any consumables cover, allows.',
    },
    notneeded: {
      label: 'भर्ती ज़रूरी नहीं थी · Admission not needed',
      hi: 'कंपनी कह रही है कि अस्पताल में भर्ती होने की ज़रूरत नहीं थी। डॉक्टर से लिखवाएँ कि भर्ती क्यों ज़रूरी थी। डे-केयर इलाज में 24 घंटे रुकना ज़रूरी नहीं।',
      en: 'The insurer says hospital admission was not needed. A letter from the treating doctor explaining why admission was needed is the strongest answer. Day-care procedures do not need a 24-hour stay.',
      point: () => 'Get a short letter from the treating doctor saying why admission was medically needed, and attach it.',
      ground: () => 'The claim has been declined on the ground that admission was not necessary. The treating doctor advised admission for the reasons in the enclosed certificate, and that clinical decision should not be overridden without examining the patient.',
    },
    docs: {
      label: 'कागज़ कम · Documents missing',
      hi: 'कंपनी कह रही है कि कागज़ पूरे नहीं थे। 2024 के नियमों में कंपनी को ज़्यादातर कागज़ अस्पताल से खुद लेने होते हैं।',
      en: 'The insurer says papers were missing. Under IRDAI\'s 2024 rules, insurers and their TPAs should collect most claim papers from the hospital themselves rather than ask you.',
      point: () => 'Ask for the exact list of what is missing, in one go, and send it with this letter.',
      ground: () => 'The claim has been held or declined for missing documents. Please list every document still needed in one communication. As per IRDAI\'s rules, documents available with the hospital should be obtained from the hospital directly. The papers I hold are enclosed.',
    },
    excluded: {
      label: 'इलाज कवर नहीं · Treatment not covered',
      hi: 'कंपनी कह रही है कि यह इलाज पॉलिसी में शामिल नहीं। पॉलिसी के "Exclusions" हिस्से में यह लिखा है या नहीं, देखें।',
      en: 'The insurer says this treatment is excluded. Check whether it is actually listed under Exclusions in your policy wording, and ask them to quote the clause.',
      point: () => 'Ask them to quote the exact exclusion clause. If the treatment is not named there, it should be paid.',
      ground: () => 'The claim has been declined as an excluded treatment. Please quote the exact exclusion clause relied on. The treatment received is not listed among the exclusions in the policy wording.',
    },
    unknown: {
      label: 'वजह नहीं पता · Reason not given',
      hi: 'कंपनी को क्लेम रोकने या काटने की वजह लिखकर बतानी होती है।',
      en: 'The insurer has to give the reason for refusing or cutting a claim in writing.',
      point: () => 'Ask for the reason in writing, with the policy clause, before anything else.',
      ground: () => 'I have not received the reason for this decision with the policy clause relied on. Please share it in writing.',
    },
  };
  P.chips('reason', 'reason', Object.keys(REASONS).map((k) => [k, REASONS[k].label]));
  P.chips('years', 'years', [['y0', '2 से कम · Under 2'], ['y2', '2-3'], ['y3', '3-5'], ['y5', '5 से ज़्यादा · Over 5']]);

  // Ayushman Bharat is cashless and free, so the reasons above mostly don't apply.
  const PMJAY = {
    hi: 'आयुष्मान भारत में सूचीबद्ध अस्पताल में इलाज मुफ़्त और कैशलेस होना चाहिए, परिवार के लिए सालाना ₹5 लाख तक। अस्पताल पैसा माँगे या मना करे तो 14555 पर शिकायत करें।',
    en: 'Under Ayushman Bharat PM-JAY, treatment at an empanelled hospital should be free and cashless, up to ₹5 lakh a family each year. If the hospital refuses or asks for money, complain on the 14555 helpline or to the district Ayushman office.',
    point: 'Ask the hospital\'s Ayushman Mitra desk for the reason in writing, and complain on 14555 the same day. Keep every bill you paid.',
  };

  const FOLLOW = 'Please acknowledge this letter and share your decision within the timelines set by IRDAI.';
  const fmt = (n) => (n ? '₹' + Number(n).toLocaleString('en-IN') : '');
  const fmtDate = (d) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : '[date]');
  const val = (id) => $(id).value.trim();

  function letterFor(f) {
    const r = REASONS[f.reason];
    const patient = f.patient || '[patient name]';
    const hospital = f.hospital || '[hospital]';
    const amounts = f.claimed ? ' The amount claimed was ' + fmt(f.claimed) + (f.paid ? ' and ' + fmt(f.paid) + ' was paid.' : '.') : '';
    if (f.cover === 'pmjay') {
      return ['To',
        'The District Grievance Officer, Ayushman Bharat PM-JAY',
        '[district], [state]',
        '',
        'Subject: Complaint about treatment of ' + patient + ' at ' + hospital + ', admitted on ' + fmtDate(f.admit),
        '',
        'Sir or Madam,',
        '',
        patient + ' holds an Ayushman card [card number] and was admitted to ' + hospital + ' on ' + fmtDate(f.admit) + '. ' +
          (f.what === 'cashless' ? 'The hospital refused cashless treatment under PM-JAY.' : 'The hospital asked us to pay for treatment that should be covered under PM-JAY.') + amounts,
        '',
        'Please look into this, have the hospital treat the patient under the scheme, and have any amount we paid refunded. The bills and receipts are enclosed.',
        '',
        'Yours faithfully,',
        '[your name]',
        '[phone number]'].join('\n');
    }
    const what = { rejected: 'was rejected', partial: 'was settled for less than the bills', cashless: 'was refused cashless approval at the hospital', delay: 'is still pending without a decision' }[f.what];
    const to = f.cover === 'group' ? 'The Grievance Redressal Officer, ' + (f.insurer || '[insurance company]') + '\n(copy to HR and the TPA helpdesk)' : 'The Grievance Redressal Officer, ' + (f.insurer || '[insurance company]');
    return ['To',
      to,
      '',
      'Subject: Request to review health claim [claim number], policy [policy number], ' + patient,
      '',
      'Sir or Madam,',
      '',
      'The claim for ' + patient + '\'s treatment at ' + hospital + ', admitted on ' + fmtDate(f.admit) + ', ' + what + '.' + amounts,
      '',
      f.what === 'delay' ? 'All papers have been submitted and no decision has been shared. Please settle the claim or give the reason in writing.' : r.ground(f.years),
      '',
      'Please review the claim and pay the amount due. ' + FOLLOW,
      '',
      'Enclosed: policy copy, the decision letter, hospital bills and discharge summary, and reports.',
      '',
      'Yours faithfully,',
      '[your name]',
      '[phone number]'].join('\n');
  }

  function ladder(cover) {
    const steps = cover === 'pmjay' ? [
      'अस्पताल के आयुष्मान मित्र से लिखित वजह लें · Ask the Ayushman Mitra desk for the reason in writing.',
      '14555 पर उसी दिन शिकायत करें · Complain on the 14555 helpline the same day.',
      'ज़िला आयुष्मान ऑफ़िस में यह पत्र दें · Give this letter to the district Ayushman office.',
    ] : [
      (cover === 'group' ? 'यह पत्र कंपनी के शिकायत अधिकारी को भेजें, HR और TPA को कॉपी करें · Send this letter to the insurer\'s grievance officer, with HR and the TPA in copy.' : 'यह पत्र कंपनी के शिकायत अधिकारी को ईमेल करें · Email this letter to the insurer\'s grievance officer.') ,
      '2 हफ़्ते में जवाब न मिले या ठीक न लगे तो IRDAI के बीमा भरोसा पोर्टल या 155255 पर शिकायत करें · No answer in about two weeks, or not happy? Complain on IRDAI\'s Bima Bharosa portal or call 155255.',
      'फिर भी हल न हो तो बीमा लोकपाल (Insurance Ombudsman) के पास मुफ़्त शिकायत करें, कंपनी के आख़िरी जवाब के 1 साल के अंदर · Still stuck? Complain free to the Insurance Ombudsman within one year of the insurer\'s final reply.',
    ];
    $('ladder').innerHTML = '';
    steps.forEach((t) => { const li = document.createElement('li'); li.textContent = t; $('ladder').appendChild(li); });
  }

  function docsFor(f) {
    const mine = P.getDocs();
    const list = f.cover === 'pmjay'
      ? [['aadhaar', 'आधार या आयुष्मान कार्ड · Aadhaar or Ayushman card'], ['bills', P.EXTRA_DOCS.bills.hi + ' · ' + P.EXTRA_DOCS.bills.en]]
      : [['policy', P.EXTRA_DOCS.policy.hi + ' · ' + P.EXTRA_DOCS.policy.en], ['rejection', P.EXTRA_DOCS.rejection.hi + ' · ' + P.EXTRA_DOCS.rejection.en],
        ['bills', P.EXTRA_DOCS.bills.hi + ' · ' + P.EXTRA_DOCS.bills.en]];
    if (f.reason === 'notneeded') list.push(['doctor', 'डॉक्टर का पत्र · Treating doctor\'s letter']);
    $('cdocs').innerHTML = '';
    const draw = () => {
      const n = list.filter(([id]) => mine[id]).length;
      $('cprog').textContent = n + ' / ' + list.length + ' तैयार · ' + n + ' of ' + list.length + ' ready';
      $('cprog').classList.toggle('full', n === list.length);
    };
    list.forEach(([id, text]) => {
      const li = document.createElement('li'); const lab = document.createElement('label');
      const box = document.createElement('input'); box.type = 'checkbox'; box.checked = !!mine[id];
      box.addEventListener('change', () => { mine[id] = box.checked; P.saveDocs(mine); li.classList.toggle('done', box.checked); draw(); });
      const sp = document.createElement('span'); sp.textContent = text;
      li.classList.toggle('done', box.checked);
      lab.appendChild(box); lab.appendChild(sp); li.appendChild(lab); $('cdocs').appendChild(li);
    });
    draw();
  }

  let current = null;
  function refreshShare() {
    const text = $('letter').value;
    $('wa').href = P.waLink(text);
    const subj = (text.split('\n').find((l) => l.startsWith('Subject: ')) || 'Subject: Health claim').replace('Subject: ', '');
    $('mail').href = P.mailLink(subj, text);
  }

  $('cform').addEventListener('change', () => {
    const pm = P.picked('cover') === 'pmjay';
    $('yearsbox').hidden = pm;
    document.querySelectorAll('#reason .choice').forEach((c) => { c.hidden = pm; });
  });

  $('cform').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = { cover: P.picked('cover'), what: P.picked('what'), reason: P.picked('reason') || 'unknown', years: P.picked('years'),
      patient: val('patient'), insurer: val('insurer'), hospital: val('hospital'), admit: $('admit').value, claimed: val('claimed'), paid: val('paid') };
    if (!f.cover || !f.what) { $('err').textContent = 'पहले 1 और 2 चुनें · Please pick 1 and 2 first.'; return; }
    $('err').textContent = '';
    current = f;
    const r = REASONS[f.reason];
    const pm = f.cover === 'pmjay';
    $('why-hi').textContent = pm ? PMJAY.hi : r.hi;
    $('why-en').textContent = pm ? PMJAY.en : r.en;
    $('point').textContent = pm ? PMJAY.point : (f.what === 'delay' ? 'Insurers must decide within set timelines once they have all papers. Ask for the decision in writing.' : r.point(f.years));
    docsFor(f);
    $('letter').value = letterFor(f);
    refreshShare();
    ladder(f.cover);
    $('saved').textContent = '';
    $('result').hidden = false;
    $('result').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  $('letter').addEventListener('input', refreshShare);
  $('listen').addEventListener('click', () => P.speak($('why-hi').textContent, 'hi-IN'));
  $('copy').addEventListener('click', () => P.copyText($('letter').value).then((ok) => {
    if (!ok) { $('letter').select(); }
    $('saved').textContent = ok ? 'कॉपी हो गया ✓ · Copied' : 'पत्र चुना गया है, कॉपी करें · Letter selected, copy it now';
  }));
  $('save').addEventListener('click', () => {
    if (!current) return;
    const who = current.patient ? ' (' + current.patient + ')' : '';
    P.addItem({ module: 'claim', icon: '🏥', title: 'Health claim appeal' + who + (current.insurer ? ', ' + current.insurer : ''), followDays: 14 });
    $('saved').textContent = 'सूची में जुड़ गया, 2 हफ़्ते बाद याद दिलाएँगे · Added to your list with a check-back date in 2 weeks.';
  });
})();
