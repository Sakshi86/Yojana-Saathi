// Builds the pre-filled application pack for each pilot scheme: form fields with their source,
// the documents (fetched, bring along, or missing), the eligibility check, and the gaps in plain words.
// The pack is for the operator to review and file by hand. Nothing here submits anything anywhere.
const { SCHEMES, DOCS, APPLY } = require('../data/schemes');
const { DOC_TYPES, t } = require('./doc-types');
const { PILOT_SCHEMES } = require('./pilot');

const SOURCE_LABEL = {
  family: t('Family said', 'परिवार ने बताया'),
  passbook: t('Copy from the passbook when filing (not stored)', 'भरते समय पासबुक से लिखें (सहेजा नहीं जाता)'),
};
const sourceLabel = (src) => (DOC_TYPES[src]
  ? t('Verified: ' + DOC_TYPES[src].label.en + ' (sample record)', 'सत्यापित: ' + DOC_TYPES[src].label.hi + ' (नमूना रिकॉर्ड)')
  : SOURCE_LABEL[src]);

const rupees = (n) => '₹' + Number(n).toLocaleString('en-IN');
const GENDER = { F: 'Female / महिला', M: 'Male / पुरुष', O: 'Other / अन्य' };
const OCC = { farmer: 'Farmer', labourer: 'Labourer', business: 'Small business', homemaker: 'Homemaker', student: 'Student', other: 'Other' };

function show(key, v) {
  if (key === 'gender') return GENDER[v] || v;
  if (key === 'incomeAnnual') return rupees(v);
  if (key === 'age') return v + ' years';
  if (key === 'occ') return OCC[v] || v;
  return String(v);
}

// One check per rule in data/schemes.js, plus a few the pilot needs. status: ok | no | check
function eligibility(scheme, p) {
  const out = [];
  const add = (status, en, hi) => out.push({ status, text: t(en, hi) });
  const verified = (k) => p.src[k] && p.src[k] !== 'family';

  if (scheme.states) {
    if (!p.state) add('check', 'State not known yet (needs Aadhaar).', 'राज्य पता नहीं (आधार चाहिए)।');
    else if (scheme.states.includes(p.state)) add('ok', 'Lives in Uttar Pradesh (Aadhaar address).', 'उत्तर प्रदेश में रहते हैं (आधार का पता)।');
    else add('no', 'This scheme is only for Uttar Pradesh.', 'यह योजना सिर्फ़ उत्तर प्रदेश के लिए है।');
  }
  if (scheme.min != null || scheme.max != null) {
    const range = (scheme.min != null ? scheme.min : 0) + (scheme.max != null ? ' to ' + scheme.max : '+');
    if (p.age == null) add('check', 'Age not known yet (needs Aadhaar).', 'आयु पता नहीं (आधार चाहिए)।');
    else if ((scheme.min != null && p.age < scheme.min) || (scheme.max != null && p.age > scheme.max)) add('no', 'Age ' + p.age + ' is outside ' + range + '.', 'आयु ' + p.age + ', सीमा ' + range + ' से बाहर।');
    else add('ok', 'Age ' + p.age + ' fits ' + range + ' (Aadhaar).', 'आयु ' + p.age + ', सीमा ' + range + ' में (आधार)।');
  }
  if (scheme.gender) {
    if (!p.gender) add('check', 'Gender not known yet.', 'लिंग पता नहीं।');
    else if (p.gender === scheme.gender) add('ok', 'Applicant is a woman (Aadhaar).', 'आवेदक महिला हैं (आधार)।');
    else add('no', 'The applicant must be a woman of the household.', 'आवेदक घर की कोई महिला होनी चाहिए।');
  }
  if (scheme.income != null) {
    if (p.incomeAnnual == null) add('check', 'Needs an income certificate (limit ' + rupees(scheme.income) + ' a year).', 'आय प्रमाण पत्र चाहिए (सीमा ' + rupees(scheme.income) + ' सालाना)।');
    else if (p.incomeAnnual > scheme.income) add('no', 'Income ' + rupees(p.incomeAnnual) + ' is above the ' + rupees(scheme.income) + ' limit.', 'आय ' + rupees(p.incomeAnnual) + ', सीमा ' + rupees(scheme.income) + ' से ज़्यादा।');
    else add('ok', 'Income ' + rupees(p.incomeAnnual) + ' is within ' + rupees(scheme.income) + ' (income certificate).', 'आय ' + rupees(p.incomeAnnual) + ', सीमा ' + rupees(scheme.income) + ' के अंदर (आय प्रमाण पत्र)।');
  }
  if (scheme.occ) {
    const occ = scheme.occ.map((o) => OCC[o]).join(' or ');
    if (!p.occ) add('check', 'Ask the family to confirm the work: ' + occ + '.', 'परिवार से काम की पुष्टि करें: ' + occ + '।');
    else if (scheme.occ.includes(p.occ)) add('ok', 'Work: ' + OCC[p.occ] + ' (family said).', 'काम: ' + OCC[p.occ] + ' (परिवार ने बताया)।');
    else add('no', 'This scheme is for: ' + occ + '.', 'यह योजना इनके लिए है: ' + occ + '।');
  }
  if (scheme.cat) {
    if (!p.cat || p.cat === 'skip') add('check', 'Needs a caste certificate (' + scheme.cat.join(', ') + ').', 'जाति प्रमाण पत्र चाहिए (' + scheme.cat.join(', ') + ')।');
    else if (!scheme.cat.includes(p.cat)) add('no', 'Category ' + p.cat + ' is not covered.', 'वर्ग ' + p.cat + ' इसमें नहीं आता।');
    else if (!verified('cat')) add('check', 'Category ' + p.cat + ' was only said; a caste certificate is needed.', 'वर्ग ' + p.cat + ' सिर्फ़ बताया गया; जाति प्रमाण पत्र चाहिए।');
    else add('ok', 'Category ' + p.cat + ' (caste certificate).', 'वर्ग ' + p.cat + ' (जाति प्रमाण पत्र)।');
  }
  if (scheme.gate && scheme.gate.includes('girl')) {
    if (p.childGender === 'F') add('ok', 'Daughter ' + p.childName + ', born ' + p.childDob + ' (birth certificate).', 'बेटी ' + p.childName + ', जन्म ' + p.childDob + ' (जन्म प्रमाण पत्र)।');
    else add('check', "Needs the daughter's birth certificate.", 'बेटी का जन्म प्रमाण पत्र चाहिए।');
  }
  if (scheme.gate && scheme.gate.includes('student')) {
    if (p.course) add('ok', 'Studying ' + p.course + ' now (family said).', 'अभी ' + p.course + ' पढ़ रहे हैं (परिवार ने बताया)।');
    else if (p.occ && p.occ !== 'student') add('no', 'Only for students now studying after Class 10.', 'सिर्फ़ दसवीं के बाद पढ़ रहे छात्रों के लिए।');
    else add('check', 'Ask which course the student is in now.', 'पूछें कि अभी कौन सा कोर्स पढ़ रहे हैं।');
  }
  if (scheme.id === 'pm-kisan') {
    if (p.khataNo) add('ok', 'Land in the farmer\'s name: ' + p.landArea + ' (land record).', 'किसान के नाम ज़मीन: ' + p.landArea + ' (भूलेख)।');
    else add('check', 'Needs the land record (Khatauni) in the farmer\'s name.', 'किसान के नाम का भूलेख (खतौनी) चाहिए।');
  }
  if (scheme.id === 'ujjwala') {
    if (p.lpg === 'yes') add('no', 'The household already has a gas connection.', 'घर में पहले से गैस कनेक्शन है।');
    else if (p.lpg === 'no') add('ok', 'No gas connection at home (family said).', 'घर में गैस कनेक्शन नहीं है (परिवार ने बताया)।');
    else add('check', 'Ask whether anyone at home already has a gas connection.', 'पूछें कि घर में किसी के पास गैस कनेक्शन तो नहीं।');
  }
  const status = out.some((c) => c.status === 'no') ? 'not' : out.some((c) => c.status === 'check') ? 'check' : 'likely';
  return { status, checks: out };
}

// The scheme's document list, ticked against what was fetched.
function documents(scheme, p, fetchedTypes) {
  return (scheme.docs || []).map((id) => {
    const label = DOCS[id] ? t(DOCS[id].en, DOCS[id].hi) : t(id, id);
    if (id === 'mobile') return { id, label, status: p.mobile ? 'ok' : 'missing', how: p.mobile ? SOURCE_LABEL.family : t('Ask for a mobile number', 'मोबाइल नंबर पूछें') };
    if (id === 'bank' || id === 'photo') return { id, label, status: 'bring', how: t('Bring the original when filing', 'भरते समय असली साथ लाएँ') };
    if (id === 'bpl' && fetchedTypes.includes('ration') && ['AAY', 'PHH'].includes(p.rationScheme)) {
      return { id, label, status: 'ok', how: t('Ration card type ' + p.rationScheme + ' (verified)', 'राशन कार्ड प्रकार ' + p.rationScheme + ' (सत्यापित)') };
    }
    const from = fetchedTypes.find((ty) => DOC_TYPES[ty].docsId.includes(id));
    if (from) return { id, label, status: 'ok', how: sourceLabel(from) };
    return { id, label, status: 'missing', how: t('Not in the shared records; ask the family to bring it', 'साझा रिकॉर्ड में नहीं; परिवार से लाने को कहें') };
  });
}

function buildPack(pilot, p, fetchedTypes) {
  const scheme = SCHEMES.find((s) => s.id === pilot.id);
  const fields = pilot.fields.map((fd) => {
    if (fd.passbook) return { key: fd.key, label: fd.label, value: null, source: 'passbook', sourceLabel: SOURCE_LABEL.passbook };
    const v = p[fd.key];
    const has = v !== undefined && v !== null && v !== '';
    return { key: fd.key, label: fd.label, required: fd.required, value: has ? show(fd.key, v) : null, source: has ? p.src[fd.key] : 'missing', sourceLabel: has ? sourceLabel(p.src[fd.key]) : null };
  });
  const elig = eligibility(scheme, p);
  const docs = documents(scheme, p, fetchedTypes);

  const gaps = [];
  fields.filter((x) => x.source === 'missing' && x.required).forEach((x) => gaps.push(t('Fill in: ' + x.label.en, 'भरें: ' + x.label.hi)));
  docs.filter((d) => d.status === 'missing').forEach((d) => gaps.push(t('Missing document: ' + d.label.en, 'कागज़ नहीं है: ' + d.label.hi)));
  elig.checks.filter((c) => c.status === 'check').forEach((c) => gaps.push(c.text));

  const total = fields.filter((x) => x.source !== 'passbook').length;
  const filled = fields.filter((x) => x.source !== 'passbook' && x.source !== 'missing').length;
  const verifiedCount = fields.filter((x) => DOC_TYPES[x.source]).length;
  const app = APPLY[scheme.apply];
  return {
    id: scheme.id,
    name: t(scheme.name.en, scheme.name.hi),
    benefit: t(scheme.benefit.en, scheme.benefit.hi),
    eligibility: elig,
    fields, documents: docs, gaps,
    declarations: pilot.declarations,
    submit: pilot.submit,
    office: app ? t(app.en, app.hi) : null,
    readiness: { filled, total, verified: verifiedCount, percent: total ? Math.round((filled / total) * 100) : 0 },
    ready: elig.status === 'likely' && gaps.length === 0,
  };
}

function buildPacks(profile, fetchedTypes) {
  return PILOT_SCHEMES.map((pilot) => buildPack(pilot, profile, fetchedTypes));
}

module.exports = { buildPacks, buildPack, eligibility, documents };
