// Eligibility matching. Pure function: runs on the server, on Vercel, and in the browser (offline matching).
// profile: { state, gender ('F'|'M'|'O'), age, incomeMin, occ, cat, tags[], hints[] }
// incomeMin is the lower end of the family income range the user chose (0, 100000 or 300000).
// A scheme is shown if the user MAY qualify, so we compare the lower end with the scheme limit.

// Answers to the step-by-step questions also count as topics, so a person who picks "Student"
// as their work sees scholarships even if they did not say "scholarship" at the start.
const OCC_TAGS = { student: 'student', farmer: 'farmer', labourer: 'worker', business: 'business' };

function matchSchemes(profile, schemes) {
  profile = profile && typeof profile === 'object' ? profile : {};
  const tags = Array.isArray(profile.tags) ? profile.tags.filter((t) => typeof t === 'string') : [];
  const stated = tags.slice(); // what the person asked for in their own words; occupation and age tags are added below
  if (OCC_TAGS[profile.occ] && !tags.includes(OCC_TAGS[profile.occ])) tags.push(OCC_TAGS[profile.occ]);
  if (typeof profile.age === 'number' && profile.age >= 60 && !tags.includes('senior')) tags.push('senior');
  const hints = Array.isArray(profile.hints) ? profile.hints : [];
  if (typeof profile.age !== 'number' || profile.age < 0 || profile.age > 120) profile = { ...profile, age: null };
  const out = [];

  for (const s of schemes) {
    if (s.states && !s.states.includes(profile.state)) continue;
    if (s.min != null && profile.age != null && profile.age < s.min) continue;
    if (s.max != null && profile.age != null && profile.age > s.max) continue;
    if (s.income != null && profile.incomeMin != null && profile.incomeMin > s.income) continue;
    if (s.occ && profile.occ && !s.occ.includes(profile.occ)) continue;
    // A gated scheme also shows when the person named it ("pashu bima"), even without the topic.
    if (s.gate && !s.gate.some((g) => tags.includes(g)) && !hints.includes(s.id)) continue;

    const genderOk = !s.gender || s.gender === profile.gender;
    const catKnown = !!profile.cat && profile.cat !== 'skip';
    const catOk = !s.cat || !catKnown || s.cat.includes(profile.cat);
    if (s.or) {
      const catHit = catKnown && s.cat.includes(profile.cat);
      if (!(genderOk || catHit)) continue;
    } else if (!(genderOk && catOk)) {
      continue;
    }

    const tagHits = (s.tags || []).filter((t) => tags.includes(t)).length;
    const hinted = hints.includes(s.id) ? 1 : 0;
    const relevant = hinted || (s.tags || []).concat(s.gate || []).some((t) => stated.includes(t));
    const score = hinted * 1000000 + tagHits * 100000 + Math.min(s.value || 0, 50000) / 10;
    out.push({ ...s, score, relevant: !!relevant });
  }

  out.sort((a, b) => b.score - a.score);
  // Focus: if the person said what they need (pregnant, widow, farmer...), show only schemes made for that need.
  // Pass profile.all = true to see every scheme they may qualify for.
  // If nothing made for that need fits their age, income or state, we say so rather than show unrelated schemes.
  if (stated.length && !profile.all) return out.filter((r) => r.relevant);
  return out;
}

if (typeof module !== 'undefined' && module.exports) module.exports = { matchSchemes };
if (typeof window !== 'undefined') window.MatchLib = { matchSchemes };
