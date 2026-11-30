// Eligibility matching. Pure function so it can be tested without a server.
// profile: { state, gender ('F'|'M'|'O'), age, incomeMin, occ, cat, tags[], hints[] }
// incomeMin is the lower end of the family income range the user chose (0, 100000 or 300000).
// A scheme is shown if the user MAY qualify, so we compare the lower end with the scheme limit.

function matchSchemes(profile, schemes) {
  const tags = profile.tags || [];
  const hints = profile.hints || [];
  const out = [];

  for (const s of schemes) {
    if (s.states && !s.states.includes(profile.state)) continue;
    if (s.min != null && profile.age != null && profile.age < s.min) continue;
    if (s.max != null && profile.age != null && profile.age > s.max) continue;
    if (s.income != null && profile.incomeMin != null && profile.incomeMin > s.income) continue;
    if (s.occ && profile.occ && !s.occ.includes(profile.occ)) continue;
    if (s.gate && !s.gate.some((g) => tags.includes(g))) continue;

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
    const score = hinted * 1000000 + tagHits * 100000 + Math.min(s.value || 0, 50000) / 10;
    out.push({ ...s, score });
  }

  out.sort((a, b) => b.score - a.score);
  return out;
}

module.exports = { matchSchemes };
