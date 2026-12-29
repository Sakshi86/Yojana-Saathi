// Quick checks for the matching logic: node test.js
const assert = require('assert');
const { SCHEMES } = require('./data/schemes');
const { matchSchemes } = require('./match');
const ids = (p) => matchSchemes(p, SCHEMES).map((s) => s.id);

let r = ids({ state: 'bihar', gender: 'F', age: 45, incomeMin: 0, occ: 'homemaker', cat: 'skip', tags: ['widow'] });
assert(r.includes('ignwps'), 'widow pension expected');
assert(r[0] === 'ignwps', 'widow pension should rank first');
assert(!r.includes('pm-kisan'), 'farmer scheme should not show for a homemaker');

r = ids({ state: 'telangana', gender: 'M', age: 30, incomeMin: 100000, occ: 'farmer', cat: 'skip', tags: ['farmer'] });
['pm-kisan', 'pm-kmy', 'rythu-bharosa', 'kcc'].forEach((id) => assert(r.includes(id), id + ' expected'));
assert(!r.includes('ignwps'), 'no widow pension for a man');

r = ids({ state: 'bihar', gender: 'M', age: 68, incomeMin: 0, occ: 'other', cat: 'skip', tags: ['senior'] });
assert(r.includes('ignoaps') && r.includes('bihar-pension'), 'senior pensions expected');

r = ids({ state: 'bihar', gender: 'M', age: 68, incomeMin: 300000, occ: 'other', cat: 'skip', tags: ['senior'] });
assert(!r.includes('ignoaps'), 'income cap should remove old-age pension');

r = ids({ state: 'maharashtra', gender: 'F', age: 30, incomeMin: 0, occ: 'homemaker', cat: 'skip', tags: [] });
assert(r.includes('ladki-bahin') && !r.includes('ladli-behna'), 'state filter');

r = ids({ state: 'bihar', gender: 'M', age: 30, incomeMin: 0, occ: 'business', cat: 'SC', tags: [] });
assert(r.includes('standup'), 'SC man qualifies for Stand-Up India');
r = ids({ state: 'bihar', gender: 'M', age: 30, incomeMin: 0, occ: 'business', cat: 'General', tags: [] });
assert(!r.includes('standup'), 'general-category man does not');

r = ids({ state: 'uttar pradesh', gender: 'F', age: 30, incomeMin: 0, occ: 'homemaker', cat: 'skip', tags: [] });
assert(!r.includes('sukanya'), 'gated scheme hidden');
r = ids({ state: 'uttar pradesh', gender: 'F', age: 30, incomeMin: 0, occ: 'homemaker', cat: 'skip', tags: ['girl'] });
assert(r.includes('sukanya') && r.includes('kanya-sumangala'), 'gated schemes shown');

// Picking "Student" as work is enough to see scholarships (bug: they only showed if said at the start).
r = ids({ state: 'tamil nadu', gender: 'F', age: 18, incomeMin: 0, occ: 'student', cat: 'SC', tags: [] });
['prematric', 'postmatric', 'pudhumai'].forEach((id) => assert(r.includes(id), id + ' expected for an SC student'));

// Bad input to the API should not crash the matcher.
assert.doesNotThrow(() => matchSchemes(null, SCHEMES));
assert.doesNotThrow(() => matchSchemes({ tags: 5, hints: 'x' }, SCHEMES));
assert(!ids({ age: 'abc', state: 'bihar' }).includes(undefined));

// ---------- voice parsers ----------
const P = require('./public/parse');
const eq = (fn, input, want, ...rest) => {
  const got = P[fn](input, ...rest);
  assert.deepStrictEqual(got, want, `${fn}(${JSON.stringify(input)}) gave ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
};

// Income: amounts in rupees, lakh or thousand, in English and Hindi.
[['50000', 0], ['fifty thousand', 0], ['80,000 rupees', 0], ['less than 1 lakh', 0], ['more than 1 lakh', 100000],
 ['2 lakh', 100000], ['1 to 3 lakh', 100000], ['5 lakh', 300000], ['ek se teen lakh', 100000], ['ek lakh se kam', 0],
 ['teen lakh se zyada', 300000], ['दो लाख', 100000], ['ढाई लाख', 100000], ['मेरी कमाई दो लाख है', 100000],
 ['government job 4 lakh', 300000]].forEach(([t, v]) => eq('parseIncome', t, v));

// Age: Hindi digits and words; money or counts are not ages.
[['45', 45], ['forty five', 45], ['४५', 45], ['pachas saal', 50], ['one hundred', 100], ['meri umar 60 hai', 60],
 ['2 bachche hain, 35 saal', 35]].forEach(([t, v]) => eq('parseAge', t, v));

// State: whole words only ("group", "pickup", "camp" are not UP or MP).
[['UP', 'uttar pradesh'], ['main up se hoon', 'uttar pradesh'], ['I am in a self help group', null], ['camp', null],
 ['pickup driver from Bihar', 'bihar'], ['बिहार से', 'bihar'], ['तमिलनाडु', 'tamil nadu']].forEach(([t, v]) => eq('parseState', t, v));

// Gender: "mother" is a woman, "brother" is not "other".
[['I am a mother', 'F'], ['brother', null], ['female', 'F'], ['male', 'M'], ['main purush hoon', 'M']].forEach(([t, v]) => eq('parseGender', t, v));

// Work, category, yes/no and commands.
[['unemployed', 'other'], ['driver', 'labourer'], ['I work in a workshop', null], ['घर का काम करती हूँ', 'homemaker']].forEach(([t, v]) => eq('parseOcc', t, v));
[['I dont know', 'skip'], ['नहीं पता', 'skip'], ['st', 'ST'], ['Muslim', 'Minority']].forEach(([t, v]) => eq('parseCat', t, v));
[['bilkul', true], ['theek hai', true], ['haan nahi', false], ['हाँ', true]].forEach(([t, v]) => eq('parseYN', t, v));
[['yes start again', 'restart'], ['how do I apply', 'apply'], ['band karo', 'stop'], ['agla', 'next']].forEach(([t, v]) => eq('parseCommand', t, v));

// First free answer: right age, negation respected, scheme names spotted.
const open = (t) => P.extractOpen(t, SCHEMES);
let o = open('Main Bihar se hoon, vidhwa hoon, 45 saal');
assert(o.state === 'bihar' && o.age === 45 && o.gender === 'F' && o.tags.includes('widow'));
assert.strictEqual(open('I have 2 children and I am 35').age, 35);
assert.strictEqual(open('I need a 5 lakh loan for my shop').age, null);
assert.strictEqual(open('scholarship nahi, bas madad'), null);
o = open('I am not a farmer, I am a labourer');
assert(!o.tags.includes('farmer') && o.occ === 'labourer');
o = open('Mahila group se judna hai');
assert(o.state == null && o.hints.includes('lakhpati'));

// Wispr Flow route: without a key it reports "not set" so the app keeps using browser speech.
(async () => {
  delete process.env.WISPR_API_KEY;
  const { api } = require('./server');
  let out = '';
  const res = { writeHead() {}, end(b) { out = b; } };
  await api('transcribe', { method: 'POST', body: { audio: 'UklGRg==' } }, res);
  assert.strictEqual(JSON.parse(out).configured, false, 'transcribe without key');
  
// Spoken category answers: engines write letters many ways
{
  const Parse = require('./public/parse.js');
  const want = { SC: ['S C', 's.c.', 'essie', 'एस सी', 'एससी', 'अनुसूचित जाति', 'எஸ்சி'], ST: ['S T', 's.t.', 'ess tee', 'एसटी', 'आदिवासी', 'பழங்குடி'],
    OBC: ['O B C', 'ओबीसी', 'पिछड़ा वर्ग'], General: ['general', 'जनरल', 'सामान्य', 'janral', 'பொது'], Minority: ['minority', 'अल्पसंख्यक', 'माइनॉरिटी', 'मुस्लिम', 'சிறுபான்மை'] };
  for (const k of Object.keys(want)) for (const x of want[k]) assert(Parse.parseCat(x) === k, 'category "' + x + '" -> ' + k);
}

// Focus: a stated need shows only schemes made for it
{
  const { matchSchemes } = require('./public/match.js');
  const base = { state: 'bihar', gender: 'F', age: 26, incomeMin: 0, occ: 'homemaker', cat: 'skip' };
  const ids = (p) => matchSchemes(p, SCHEMES).map((s) => s.id);
  const preg = ids({ ...base, tags: ['pregnant'] });
  assert(preg.includes('pmmvy') && preg.includes('jsy') && preg.includes('anganwadi'), 'pregnant sees maternity schemes');
  assert(!preg.includes('pmayg') && !preg.includes('nfsa') && !preg.includes('mudra'), 'pregnant does not see housing, food or loan schemes');
  assert(ids({ ...base, tags: ['pregnant'], all: true }).includes('pmayg'), 'all:true shows everything');
  assert.deepStrictEqual(ids({ ...base, age: 45, tags: ['widow'] }), ['ignwps'], 'widow sees only widow pension');
}

// No scheme made for the stated need fits: show nothing rather than unrelated schemes
{
  const { matchSchemes } = require('./public/match.js');
  const p = { state: 'bihar', gender: 'F', age: 25, incomeMin: 0, occ: 'homemaker', cat: 'skip', tags: ['widow'] };
  assert.strictEqual(matchSchemes(p, SCHEMES).length, 0, 'widow aged 25 is under the pension minimum age');
  assert(matchSchemes({ ...p, all: true }, SCHEMES).length > 0, 'all:true still lists everything');
}

// New languages: spoken words in Telugu, Bengali, Gujarati and Kannada, and their native digits
{
  const Parse = require('./public/parse.js');
  const eq = (f, input, want) => assert.strictEqual(String(Parse[f](input)), want, f + ' ' + input);
  eq('parseState', 'నేను తెలంగాణలో ఉంటాను', 'telangana'); eq('parseState', 'আমি পশ্চিমবঙ্গে থাকি', 'west bengal');
  eq('parseState', 'હું ગુજરાતમાં રહું છું', 'gujarat'); eq('parseState', 'ನಾನು ಕರ್ನಾಟಕದಲ್ಲಿ ವಾಸಿಸುತ್ತೇನೆ', 'karnataka');
  eq('parseYN', 'అవును', 'true'); eq('parseYN', 'না', 'false'); eq('parseYN', 'હા', 'true'); eq('parseYN', 'ಇಲ್ಲ', 'false');
  eq('parseAge', '৪৫ বছর', '45'); eq('parseAge', 'મારી ઉંમર ૪૫', '45'); eq('parseAge', 'ನನಗೆ ೪೫ ವರ್ಷ', '45'); eq('parseAge', 'నా వయసు 45', '45');
  eq('parseOcc', 'నేను రైతు', 'farmer'); eq('parseOcc', 'હું ખેડૂત છું', 'farmer'); eq('parseOcc', 'હું ખેડુત છું', 'farmer');
  eq('parseCat', 'ఎస్సీ', 'SC'); eq('parseCat', 'ಅಲ್ಪಸಂಖ್ಯಾತ', 'Minority');
  eq('parseLang', 'తెలుగు', 'te'); eq('parseLang', 'বাংলা', 'bn'); eq('parseLang', 'ગુજરાતી', 'gu'); eq('parseLang', 'ಕನ್ನಡ', 'kn');
  const open = Parse.extractOpen('నేను తెలంగాణలో ఉంటాను, వితంతువును, 60 ఏళ్లు', []);
  assert(open.tags.includes('widow') && open.state === 'telangana' && open.age === 60, 'Telugu open answer');
  const { I18N } = require('./public/i18n.js');
  for (const l of ['te', 'bn', 'gu', 'kn']) { const missing = Object.keys(I18N.en).filter((k) => !(k in I18N[l])); assert.deepStrictEqual(missing, [], l + ' has every UI string'); }
  // new state schemes show up for people in those states, and not elsewhere
  const { matchSchemes } = require('./public/match.js');
  const idsFor = (p) => matchSchemes({ incomeMin: 0, cat: 'skip', ...p }, SCHEMES).map((s) => s.id);
  assert(idsFor({ state: 'telangana', gender: 'M', age: 65, occ: 'other', tags: ['senior'] }).includes('cheyutha-oap'), 'Telangana elder pension');
  assert(!idsFor({ state: 'bihar', gender: 'M', age: 65, occ: 'other', tags: ['senior'] }).includes('cheyutha-oap'), 'Telangana pension not shown in Bihar');
  assert(idsFor({ state: 'karnataka', gender: 'F', age: 35, occ: 'homemaker', tags: [] }).includes('gruha-lakshmi'), 'Gruha Lakshmi');
}
// Insurance: Ayushman Vay Vandana card for everyone 70+, and livestock insurance
{
  const { matchSchemes } = require('./public/match.js');
  const Parse = require('./public/parse.js');
  const idsFor = (p) => matchSchemes({ state: 'delhi', gender: 'M', cat: 'skip', ...p }, SCHEMES).map((s) => s.id);
  const rich = idsFor({ age: 72, incomeMin: 300000, occ: 'other', tags: ['senior'] });
  assert(rich.includes('ayushman-vay-vandana') && !rich.includes('pmjay'), '70+ above the income cap still gets the Vay Vandana card');
  assert(!idsFor({ age: 65, incomeMin: 0, occ: 'other', tags: ['senior'] }).includes('ayushman-vay-vandana'), 'Vay Vandana card starts at 70');
  assert(idsFor({ age: 72, incomeMin: 0, occ: 'other', tags: ['insurance'] }).includes('ayushman-vay-vandana'), 'insurance need shows the Vay Vandana card');
  const farmer = idsFor({ age: 40, incomeMin: 0, occ: 'farmer', tags: ['insurance'] });
  assert(farmer.includes('livestock-bima') && farmer.includes('pmjjby'), 'farmer asking for insurance sees livestock insurance');
  assert(!idsFor({ age: 40, incomeMin: 0, occ: 'business', tags: ['insurance'] }).includes('livestock-bima'), 'livestock insurance hidden for a shopkeeper who did not ask');
  const said = Parse.extractOpen('mujhe pashu bima chahiye', SCHEMES);
  assert(said.hints.includes('livestock-bima'), 'pashu bima names livestock insurance');
  assert(idsFor({ age: 40, incomeMin: 0, occ: 'business', tags: said.tags, hints: said.hints }).includes('livestock-bima'), 'naming it shows it without the farmer topic');
  assert(Parse.extractOpen('vay vandana card', SCHEMES).hints.includes('ayushman-vay-vandana'), 'vay vandana names the card');
}
console.log('All tests passed (' + SCHEMES.length + ' schemes).');
})();

// Document fetch and application packs (benefits/).
require('./benefits/test').catch((e) => { console.error(e); process.exit(1); });

// Send a paper: only partner sites may ask, and only the picked kind of file is offered.
{
  const D = require('./public/doc-share-core.js');
  assert.strictEqual(D.partnerName('https://property-tax-saathi.vercel.app', 'https://yojana-saathi-rho.vercel.app'), 'Property Tax Saathi');
  assert.strictEqual(D.partnerName('https://evil.example', 'https://yojana-saathi-rho.vercel.app'), null, 'unknown sites may not ask');
  assert.strictEqual(D.partnerName('http://localhost:3200', 'https://yojana-saathi-rho.vercel.app'), null, 'local sites may not ask the live page');
  assert.strictEqual(D.partnerName('http://localhost:3200', 'http://localhost:3300'), 'Local test site');
  assert.strictEqual(D.cleanRequest({ type: 'other' }), null);
  const req = D.cleanRequest({ type: 'jansaathi:request', want: ['proptax', 'Bad Id!', 'deed'], accept: 'image', purpose: 'to read <b>a</b> receipt' });
  assert.deepStrictEqual(req.want, ['proptax', 'deed']);
  assert(!/[<>]/.test(req.purpose), 'purpose is plain text');
  const files = [
    { id: 'a', docId: 'aadhaar', type: 'image/jpeg' },
    { id: 'b', docId: 'deed', type: 'application/pdf' },
    { id: 'c', docId: 'deed', type: 'image/png' },
    { id: 'd', docId: 'proptax', type: 'image/jpeg' },
  ];
  assert.deepStrictEqual(D.offerList(files, req).map((f) => f.id), ['d', 'c', 'a'], 'asked-for photos first, no PDFs');
  assert.deepStrictEqual(D.offerList(files, { want: [], accept: 'any' }).length, 4);
}
console.log('Send a paper checks passed');
