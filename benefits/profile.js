// Turns fetched government records (plus what the family tells the operator) into one profile.
// Every value remembers where it came from, so the application pack can show "from DigiLocker" or "family said".

const yearsBetween = (dob, now) => {
  const d = new Date(dob + 'T00:00:00Z');
  if (isNaN(d)) return null;
  let a = now.getUTCFullYear() - d.getUTCFullYear();
  const m = now.getUTCMonth() - d.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < d.getUTCDate())) a -= 1;
  return a;
};

// What the operator types in for the family. Only these keys, short strings, known choices.
const SAID_CHOICES = {
  occ: ['farmer', 'labourer', 'business', 'homemaker', 'student', 'other'],
  cat: ['SC', 'ST', 'OBC', 'General', 'Minority'],
  bankSeeded: ['yes', 'no'],
  lpg: ['yes', 'no'],
};
const SAID_TEXT = ['mobile', 'bankName', 'ifsc', 'course', 'institution', 'courseYear'];

function cleanSaid(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const k of Object.keys(SAID_CHOICES)) if (SAID_CHOICES[k].includes(raw[k])) out[k] = raw[k];
  for (const k of SAID_TEXT) {
    if (typeof raw[k] !== 'string') continue;
    const v = raw[k].replace(/[<>]/g, '').trim().slice(0, 80);
    if (v) out[k] = v;
  }
  if (out.mobile) { const m = out.mobile.replace(/\D/g, '').slice(-10); if (m.length === 10) out.mobile = m; else delete out.mobile; }
  if (out.ifsc) { const i = out.ifsc.toUpperCase().replace(/\s/g, ''); if (/^[A-Z]{4}0[A-Z0-9]{6}$/.test(i)) out.ifsc = i; else delete out.ifsc; }
  return out;
}

// records: { aadhaar: {fields...}, ration: {...}, ... }  (only the ones the family allowed)
function buildProfile(records, said, now) {
  now = now || new Date();
  const r = records || {};
  const p = { src: {} };
  const put = (key, value, from) => { if (value !== undefined && value !== null && value !== '') { p[key] = value; p.src[key] = from; } };

  if (r.aadhaar) {
    const a = r.aadhaar;
    put('name', a.name, 'aadhaar'); put('dob', a.dob, 'aadhaar'); put('gender', a.gender, 'aadhaar');
    put('age', yearsBetween(a.dob, now), 'aadhaar'); put('aadhaarLast4', a.last4, 'aadhaar');
    if (a.address) {
      put('state', String(a.address.state || '').toLowerCase(), 'aadhaar');
      put('district', a.address.district, 'aadhaar'); put('village', a.address.village, 'aadhaar'); put('pincode', a.address.pincode, 'aadhaar');
      put('address', [a.address.line, a.address.village, a.address.district, a.address.state, a.address.pincode].filter(Boolean).join(', '), 'aadhaar');
    }
  }
  if (r.ration) {
    const c = r.ration;
    put('rationCardNo', c.cardNo, 'ration'); put('rationScheme', c.scheme, 'ration');
    const living = (c.members || []).filter((m) => !/deceased/i.test(m.relation));
    put('householdSize', living.length || null, 'ration');
    put('members', living.map((m) => m.name + ' (' + m.relation + ')').join(', '), 'ration');
    put('children', living.filter((m) => /son|daughter/i.test(m.relation) && m.age != null && m.age < 18).length, 'ration');
    const rel = (c.members || []).find((m) => /^(husband|father)/i.test(m.relation));
    if (rel) put('relative', rel.name.replace(/^Late\s+/i, '') + ' (' + rel.relation.replace(/\s*\(.*\)/, '') + ')', 'ration');
  }
  if (r.income) { put('incomeAnnual', r.income.annualIncome, 'income'); put('incomeValidTill', r.income.validTill, 'income'); put('incomeCertNo', r.income.certNo, 'income'); }
  if (r.caste) { put('cat', r.caste.category, 'caste'); put('casteCertNo', r.caste.certNo, 'caste'); }
  if (r.domicile) put('domicileCertNo', r.domicile.certNo, 'domicile');
  if (r.land) { put('khataNo', r.land.khataNo, 'land'); put('landArea', r.land.areaHectare + ' ha', 'land'); put('landVillage', r.land.village, 'land'); }
  if (r.marksheet) { put('lastExam', 'Class ' + r.marksheet.className + ', ' + r.marksheet.board + ', ' + r.marksheet.year + ', ' + r.marksheet.percentage + '%', 'marksheet'); }
  if (r.birth) {
    put('childName', r.birth.childName, 'birth'); put('childDob', r.birth.dob, 'birth'); put('childGender', r.birth.gender, 'birth');
    put('childRegNo', r.birth.regNo, 'birth'); put('mother', r.birth.mother, 'birth'); put('father', r.birth.father, 'birth');
  }

  // What the family said fills only what the records did not.
  const s = cleanSaid(said);
  if (!p.cat && s.cat) put('cat', s.cat, 'family');
  for (const k of ['mobile', 'occ', 'bankName', 'ifsc', 'bankSeeded', 'lpg', 'course', 'institution', 'courseYear']) put(k, s[k], 'family');

  // The shape match.js expects, for eligibility.
  const inc = p.incomeAnnual;
  const tags = [];
  if (p.age >= 60) tags.push('senior');
  if (p.childGender === 'F') tags.push('girl');
  if (p.occ === 'student' || p.course) tags.push('student');
  p.match = {
    state: p.state, gender: p.gender, age: typeof p.age === 'number' ? p.age : undefined,
    incomeMin: inc == null ? undefined : inc < 100000 ? 0 : inc < 300000 ? 100000 : 300000,
    occ: p.occ, cat: p.cat || 'skip', tags, all: true,
  };
  return p;
}

module.exports = { buildProfile, cleanSaid, SAID_CHOICES, SAID_TEXT, yearsBetween };
