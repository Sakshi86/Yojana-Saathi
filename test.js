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

console.log('All tests passed (' + SCHEMES.length + ' schemes).');
