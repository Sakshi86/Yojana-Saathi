// Tests for document fetch and application packs: node benefits/test.js (also run by node test.js).
const assert = require('assert');
const { handle } = require('./api');
const { seal, open } = require('./token');
const { buildProfile, cleanSaid } = require('./profile');

const OP = { name: 'Ravi', org: 'Sahayata NGO (sample)' };
const ALL = ['aadhaar', 'ration', 'income', 'caste', 'domicile', 'land', 'marksheet', 'birth'];
const rejects = async (p, status, msg) => {
  try { await p; } catch (e) { assert.strictEqual(e.status, status, msg + ' (got ' + e.status + ': ' + e.message + ')'); return; }
  assert.fail(msg + ': expected an error');
};
process.env.BENEFITS_AUDIT_QUIET = '1'; // keep the audit lines out of the test output

// Runs the whole consent flow for one sample mobile and returns the grant token.
async function consent(mobile, docs, allow) {
  const start = await handle('consent-start', { docs, operator: OP }, 'POST');
  assert(start.consentUrl.startsWith('/consent.html#req='), 'consent link uses the # part, so the token stays out of server logs');
  const info = await handle('consent-request', { request: start.request }, 'POST');
  assert.strictEqual(info.operator.org, OP.org);
  assert(info.provider.sample && info.sampleAccounts.length === 3, 'sample accounts listed for the demo');
  const sent = await handle('consent-signin', { request: start.request, mobile }, 'POST');
  assert.strictEqual(sent.demoOtp, '123456');
  assert(/^X+\d{4}$/.test(sent.maskedMobile), 'mobile is masked');
  const ok = await handle('consent-approve', { request: start.request, mobile, otp: '123456', allow: allow || docs, decision: 'allow' }, 'POST');
  assert(ok.granted, 'consent given');
  return { grant: ok.returnUrl.split('#grant=')[1], ok, start };
}

module.exports = (async () => {
  {
    // Tokens: sealed, tamper-proof, typed, and they expire.
    const tok = seal('request', { a: 1 }, 60, true);
    assert.strictEqual(open('request', tok, true).a, 1);
    assert.throws(() => open('grant', tok, true), /Wrong kind/);
    const parts = tok.split('.'); parts[1] = parts[1].slice(0, -2) + (parts[1].slice(-2) === 'AA' ? 'BB' : 'AA');
    assert.throws(() => open('request', parts.join('.'), true), /invalid/);
    assert.throws(() => open('request', seal('request', {}, -5, true), true), (e) => e.status === 410);
    assert(!tok.includes('"a"') && !Buffer.from(tok.split('.')[1], 'base64url').toString().includes('"a"'), 'token contents are encrypted');

    // Meta lists five schemes in one pilot state.
    const meta = await handle('meta', {}, 'GET');
    assert.strictEqual(meta.state.id, 'uttar pradesh');
    assert.deepStrictEqual(meta.schemes.map((s) => s.id), ['pm-kisan', 'ignoaps', 'postmatric', 'ujjwala', 'kanya-sumangala']);
    assert(meta.provider.sample, 'sample provider by default');

    // Bad input is refused politely.
    await rejects(handle('consent-start', { docs: [], operator: OP }, 'POST'), 400, 'no documents');
    await rejects(handle('consent-start', { docs: ['aadhaar'], operator: {} }, 'POST'), 400, 'operator name needed');
    await rejects(handle('consent-request', { request: 'nonsense' }, 'POST'), 400, 'bad token');
    const s0 = await handle('consent-start', { docs: ['aadhaar'], operator: OP }, 'POST');
    await rejects(handle('consent-signin', { request: s0.request, mobile: '9999999999' }, 'POST'), 404, 'unknown sample mobile');
    await rejects(handle('consent-approve', { request: s0.request, mobile: '9000000001', otp: '000000', allow: ['aadhaar'] }, 'POST'), 401, 'wrong code');
    await rejects(handle('fetch', { grant: s0.request }, 'POST'), 400, 'a request token is not a grant');
    const denied = await handle('consent-approve', { request: s0.request, decision: 'deny' }, 'POST');
    assert(denied.denied && denied.returnUrl.includes('#denied='), 'family can say no');

    // Kamla Devi (65, widow, Barabanki): old-age pension ready; she allowed only some records.
    const k = await consent('9000000001', ALL, ['aadhaar', 'ration', 'income', 'caste', 'land']);
    assert.deepStrictEqual(k.ok.docs.map((d) => d.id), ['aadhaar', 'ration', 'income', 'caste'], 'only allowed records that exist');
    assert.deepStrictEqual(k.ok.notInLocker.map((d) => d.id), ['land'], 'allowed but not in her locker');
    const kf = await handle('fetch', { grant: k.grant }, 'POST');
    assert(kf.records.every((r) => r.sample), 'records are marked as sample');
    assert(!kf.records.some((r) => r.type === 'domicile'), 'a record she did not allow is never fetched');
    assert(JSON.stringify(kf).indexOf('4821') > -1 && !/\d{12}/.test(JSON.stringify(kf)), 'only the last 4 digits of Aadhaar exist');
    const kp = await handle('pack', { grant: k.grant, said: { mobile: '90000 00001', bankName: 'Bank of Baroda (sample)', ifsc: 'BARB0RAMNAG', lpg: 'no', occ: 'homemaker' } }, 'POST');
    const pen = kp.packs.find((p) => p.id === 'ignoaps');
    assert.strictEqual(pen.eligibility.status, 'likely', 'pension: ' + JSON.stringify(pen.gaps));
    assert(pen.ready, 'pension pack ready: ' + JSON.stringify(pen.gaps));
    assert.strictEqual(pen.fields.find((f) => f.key === 'relative').value, 'Shiv Prasad (husband)');
    assert.strictEqual(pen.fields.find((f) => f.key === 'account').source, 'passbook', 'account number is never stored');
    assert.strictEqual(pen.documents.find((d) => d.id === 'bank').status, 'bring');
    const kisanK = kp.packs.find((p) => p.id === 'pm-kisan');
    assert.strictEqual(kisanK.eligibility.status, 'not', 'not a farmer');
    const ujj = kp.packs.find((p) => p.id === 'ujjwala');
    assert.strictEqual(ujj.eligibility.status, 'likely', 'Ujjwala: ' + JSON.stringify(ujj.eligibility.checks));
    assert.strictEqual(kp.packs.find((p) => p.id === 'postmatric').eligibility.status, 'not', 'not a student');

    // Ramesh Pal (farmer, Sitapur, daughter born 2022): PM-KISAN and Kanya Sumangala.
    const r = await consent('9000000002', ALL);
    const rp = await handle('pack', { grant: r.grant, said: { occ: 'farmer', cat: 'General', mobile: '9000000002', bankName: 'SBI (sample)', ifsc: 'SBIN0001234', lpg: 'yes' } }, 'POST');
    const kisan = rp.packs.find((p) => p.id === 'pm-kisan');
    assert(kisan.ready, 'PM-KISAN ready: ' + JSON.stringify(kisan.gaps));
    assert.strictEqual(kisan.fields.find((f) => f.key === 'khataNo').source, 'land');
    assert.strictEqual(kisan.fields.find((f) => f.key === 'cat').source, 'family', 'no caste certificate, so the family\'s answer is used');
    const kanya = rp.packs.find((p) => p.id === 'kanya-sumangala');
    assert.strictEqual(kanya.eligibility.status, 'likely', 'Kanya Sumangala: ' + JSON.stringify(kanya.eligibility.checks));
    assert.strictEqual(kanya.fields.find((f) => f.key === 'childName').value, 'Anjali Pal');
    assert.strictEqual(rp.packs.find((p) => p.id === 'ujjwala').eligibility.status, 'not', 'applicant is a man and household has LPG');
    assert.strictEqual(rp.packs.find((p) => p.id === 'ignoaps').eligibility.status, 'not', 'too young for pension');

    // Pooja Kumari (SC student, Varanasi): Post-Matric needs the course; ready once it is given.
    const q = await consent('9000000003', ALL);
    let qp = await handle('pack', { grant: q.grant, said: {} }, 'POST');
    let pm = qp.packs.find((p) => p.id === 'postmatric');
    assert.strictEqual(pm.fields.find((f) => f.key === 'mobile').source, 'missing');
    assert(pm.gaps.some((g) => g.en === 'Fill in: Mobile number'), 'missing fields are listed as gaps');
    assert.strictEqual(pm.eligibility.status, 'check');
    assert(pm.gaps.some((g) => /course/i.test(g.en)), 'asks for the course');
    assert(!pm.ready);
    qp = await handle('pack', { grant: q.grant, said: { occ: 'student', course: 'BA', institution: 'Sample Degree College, Varanasi', courseYear: '1', mobile: '9000000003', bankName: 'PNB (sample)', ifsc: 'PUNB0123400' } }, 'POST');
    pm = qp.packs.find((p) => p.id === 'postmatric');
    assert(pm.ready, 'Post-Matric ready: ' + JSON.stringify(pm.gaps));
    assert.strictEqual(pm.fields.find((f) => f.key === 'cat').source, 'caste', 'category from the certificate');

    // A category the family only says does not count as proof.
    const prof = buildProfile({ aadhaar: { name: 'X', dob: '2000-01-01', gender: 'F', address: { state: 'Uttar Pradesh' } } }, { cat: 'SC', course: 'BSc' });
    assert.strictEqual(prof.src.cat, 'family');
    const { eligibility } = require('./pack');
    const { SCHEMES } = require('../data/schemes');
    assert.strictEqual(eligibility(SCHEMES.find((s) => s.id === 'postmatric'), prof).status, 'check');

    // What the family says is cleaned: unknown keys dropped, bad IFSC and short mobiles removed, no HTML.
    assert.deepStrictEqual(cleanSaid({ mobile: '12345', ifsc: 'bad', occ: 'pilot', course: '<b>BA</b>', evil: 'x' }), { course: 'bBA/b' });
    assert.strictEqual(cleanSaid({ ifsc: 'sbin0001234' }).ifsc, 'SBIN0001234');

    // A real provider is refused until it is set up, and needs its own secret.
    process.env.DOC_PROVIDER = 'digilocker';
    const prevSecret = process.env.CONSENT_SECRET; delete process.env.CONSENT_SECRET;
    await rejects(handle('consent-start', { docs: ['aadhaar'], operator: OP }, 'POST'), 500, 'no secret for a real provider');
    process.env.CONSENT_SECRET = 'a-long-enough-test-secret';
    const real = await handle('consent-start', { docs: ['aadhaar'], operator: OP }, 'POST');
    await rejects(handle('consent-signin', { request: real.request, mobile: '9000000001' }, 'POST'), 501, 'DigiLocker not wired yet');
    delete process.env.DOC_PROVIDER; if (prevSecret) process.env.CONSENT_SECRET = prevSecret; else delete process.env.CONSENT_SECRET;
  }
  console.log('Benefits tests passed.');
})();

if (require.main === module) module.exports.catch((e) => { console.error(e); process.exit(1); });
