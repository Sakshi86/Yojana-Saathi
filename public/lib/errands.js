// Jan Saathi errands desk: the rules behind the agent's site actions.
// It reads the same phone storage as the rest of Jan Saathi ("ys." keys in localStorage),
// runs the same scheme matcher (match.js) on the same scheme list (/api/schemes), and saves
// to the same "My open items" list. Nothing here sends anything to a server except the
// read of the public scheme list.

const KEY = "ys.";

// Topics a person can name, as the scheme list tags them (data/schemes.js tags and gate).
export const NEEDS = ["widow", "senior", "pension", "women", "pregnant", "child", "girl", "student", "farmer",
  "worker", "business", "skill", "disabled", "health", "insurance", "housing", "food", "electricity"];

// States the app knows (public/i18n.js STATES), by the id the matcher uses.
export const STATE_IDS = ["bihar", "uttar pradesh", "madhya pradesh", "maharashtra", "tamil nadu", "west bengal",
  "telangana", "rajasthan", "gujarat", "odisha", "karnataka", "andhra pradesh", "kerala", "jharkhand",
  "chhattisgarh", "punjab", "haryana", "assam", "delhi", "uttarakhand", "other"];

export const GENDERS = { female: "F", male: "M", other: "O" };
export const INCOME_BANDS = { under_1_lakh: 0, "1_to_3_lakh": 100000, over_3_lakh: 300000 };
export const OCCUPATIONS = ["farmer", "labourer", "business", "homemaker", "student", "other"];
export const CATEGORIES = ["SC", "ST", "OBC", "General", "Minority"];

// Every paper the app knows: the scheme papers in data/schemes.js DOCS, the papers the
// claim and home modules use (public/wallet.js LABELS), and the legal heir certificate
// that a property name change after a death needs.
export const PAPERS = {
  aadhaar: "Aadhaar card",
  bank: "Bank passbook",
  income: "Income certificate",
  ration: "Ration card",
  age: "Age proof",
  bpl: "BPL card",
  land: "Land papers",
  widow: "Husband's death certificate",
  disab: "Disability certificate",
  caste: "Caste certificate",
  photo: "Passport photo",
  school: "School certificate",
  birth: "Child's birth certificate",
  preg: "Pregnancy card",
  resid: "Address proof",
  vend: "Vendor certificate",
  policy: "Health insurance policy or card",
  bills: "Hospital bills and discharge papers",
  rejection: "Claim rejection or settlement letter",
  doctor: "Treating doctor's letter",
  proptax: "Property tax bill or receipt",
  deed: "Sale deed, allotment letter or will",
  heir: "Legal heir or succession certificate",
};
export const PAPER_IDS = Object.keys(PAPERS);

export const MAX_STEPS = 8;
export const MAX_SHARE_CHARS = 1500;

function read(key, fallback) {
  try {
    const value = globalThis.localStorage ? globalThis.localStorage.getItem(KEY + key) : null;
    return value === null || value === undefined ? fallback : JSON.parse(value);
  } catch (error) {
    return fallback;
  }
}

function write(key, value) {
  globalThis.localStorage.setItem(KEY + key, JSON.stringify(value));
}

function isoDay(date, plus) {
  const d = new Date(date.getTime());
  d.setDate(d.getDate() + (plus || 0));
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function dayLabel(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

/** The saved "My details" profile, keeping only values the app itself accepts. */
export function savedProfile() {
  const p = read("profile", {});
  const out = {};
  if (!p || typeof p !== "object") return out;
  if (STATE_IDS.includes(p.state)) out.state = p.state;
  if (Object.values(GENDERS).includes(p.gender)) out.gender = p.gender;
  const age = parseInt(p.age, 10);
  if (age >= 1 && age <= 110) out.age = age;
  if (Object.values(INCOME_BANDS).includes(p.incomeMin)) out.incomeMin = p.incomeMin;
  if (OCCUPATIONS.includes(p.occ)) out.occ = p.occ;
  if (CATEGORIES.includes(p.cat) || p.cat === "skip") out.cat = p.cat;
  return out;
}

/** Paper ids the family marked as ready or uploaded on "My details". */
export function readyPaperIds() {
  const ticks = read("mydocs", {});
  const counts = read("uploaded", {});
  const ready = new Set();
  if (ticks && typeof ticks === "object") Object.keys(ticks).forEach((id) => { if (ticks[id]) ready.add(id); });
  if (counts && typeof counts === "object") Object.keys(counts).forEach((id) => { if (counts[id] > 0) ready.add(id); });
  return [...ready].filter((id) => PAPER_IDS.includes(id));
}

/** Errands and letters on "My open items" that are not done yet. */
export function openItems() {
  const items = read("tracker", []);
  return (Array.isArray(items) ? items : []).filter((x) => x && x.id && x.title && !x.done)
    .map((x) => ({ title: x.title, followUp: x.follow }));
}

function describeProfile(p) {
  const income = Object.keys(INCOME_BANDS).find((k) => INCOME_BANDS[k] === p.incomeMin);
  const gender = Object.keys(GENDERS).find((k) => GENDERS[k] === p.gender);
  return {
    state: p.state || null,
    gender: gender || null,
    age: p.age || null,
    incomeBand: income || null,
    occupation: p.occ || null,
    category: p.cat && p.cat !== "skip" ? p.cat : null,
  };
}

/**
 * What the desk knows before it answers: today's date, the saved details, the ready
 * papers, the open errands and the partner sites the page links to.
 */
export function deskState(now, partnerLinks) {
  const today = isoDay(now || new Date());
  return {
    today,
    todayLabel: dayLabel(today),
    savedDetails: describeProfile(savedProfile()),
    savedDetailsNote: "These are the details saved on this phone, usually the phone owner's. If the visitor asks for someone else, such as a parent, use what they say instead.",
    papersReady: readyPaperIds().map((id) => ({ id, name: PAPERS[id] })),
    openErrands: openItems(),
    partnerSites: partnerLinks || [],
  };
}

let catalogPromise = null;

/** The public scheme list, read once per page from /api/schemes. */
export function loadCatalog() {
  if (!catalogPromise) {
    catalogPromise = globalThis.fetch(new URL("/api/schemes", globalThis.document ? globalThis.document.URL : "http://localhost/").href)
      .then((res) => {
        if (!res.ok) throw new Error(`Scheme list answered ${res.status}`);
        return res.json();
      })
      .then((data) => {
        if (!data || !Array.isArray(data.schemes)) throw new Error("Scheme list was not readable");
        return data;
      })
      .catch((error) => {
        catalogPromise = null;
        throw error;
      });
  }
  return catalogPromise;
}

/** Forget the loaded scheme list (tests). */
export function resetCatalog() {
  catalogPromise = null;
}

/**
 * Run Jan Saathi's own matcher. Values the visitor gave win; missing ones come from the
 * saved details when useSavedDetails is true. Returns the schemes with their papers and
 * where to apply, and which details were used and from where.
 */
export async function findSchemes(args, matchSchemes) {
  const saved = args.useSavedDetails === false ? {} : savedProfile();
  const given = {};
  if (args.state) given.state = args.state;
  if (args.gender) given.gender = GENDERS[args.gender];
  if (args.age !== undefined) given.age = args.age;
  if (args.incomeBand) given.incomeMin = INCOME_BANDS[args.incomeBand];
  if (args.occupation) given.occ = args.occupation;
  if (args.category) given.cat = args.category;
  const profile = { ...saved, ...given };
  const needs = (args.needs || []).filter((n) => NEEDS.includes(n));
  const source = {};
  for (const [field, key] of [["state", "state"], ["gender", "gender"], ["age", "age"], ["incomeBand", "incomeMin"], ["occupation", "occ"], ["category", "cat"]]) {
    source[field] = key in given ? "visitor" : key in saved ? "saved details" : "not known";
  }
  const catalog = await loadCatalog();
  const matched = matchSchemes({ ...profile, tags: needs, hints: [], all: !!args.showAll }, catalog.schemes);
  const docs = catalog.docs || {};
  const apply = catalog.apply || {};
  const limit = 8;
  return {
    ok: true,
    detailsUsed: { ...describeProfile(profile), needs },
    detailsSource: source,
    missingDetails: Object.keys(source).filter((k) => source[k] === "not known"),
    count: matched.length,
    schemes: matched.slice(0, limit).map((s) => ({
      id: s.id,
      name: s.name && s.name.en,
      nameHindi: s.name && s.name.hi,
      benefit: s.benefit && s.benefit.en,
      deadline: s.deadline && s.deadline.en,
      papers: (s.docs || []).map((id) => ({ id, name: PAPERS[id] || (docs[id] && docs[id].en) || id })),
      applyAt: (apply[s.apply] && apply[s.apply].en) || null,
    })),
    more: Math.max(0, matched.length - limit),
    note: "A scheme is listed when the person may qualify. The office decides. Amounts are simplified: confirm at the office or on myScheme.gov.in.",
  };
}

/**
 * Yojana Saathi's whole answer in one read, with no AI call: the schemes the person may
 * get, and for the first three, which of their papers are ready on this phone, which are
 * missing, and which one paper serves more than one of them.
 */
export async function yojanaSaathi(args, matchSchemes) {
  const found = await findSchemes(args, matchSchemes);
  const errands = found.schemes.slice(0, 3).map((s) => ({
    name: String(s.name || s.id).slice(0, 80),
    paperIds: s.papers.map((p) => p.id).filter((id) => PAPER_IDS.includes(id)).slice(0, 12),
  })).filter((e) => e.paperIds.length);
  return { ...found, papersCheck: errands.length ? checkPapers({ errands }) : null };
}

/**
 * Check each errand's papers against the phone's wallet, and find papers that serve more
 * than one errand. Reads only.
 */
export function checkPapers(args) {
  const errands = Array.isArray(args.errands) ? args.errands : [];
  const ready = new Set(readyPaperIds());
  const usedBy = {};
  const out = errands.map((e) => {
    const ids = [...new Set(e.paperIds || [])];
    ids.forEach((id) => { (usedBy[id] = usedBy[id] || []).push(e.name); });
    return {
      errand: e.name,
      ready: ids.filter((id) => ready.has(id)).map((id) => PAPERS[id]),
      missing: ids.filter((id) => !ready.has(id)).map((id) => PAPERS[id]),
    };
  });
  const shared = Object.keys(usedBy).filter((id) => usedBy[id].length > 1)
    .map((id) => ({ paper: PAPERS[id], errands: usedBy[id], ready: ready.has(id) }));
  const allIds = Object.keys(usedBy);
  return {
    ok: true,
    errands: out,
    sharedPapers: shared,
    toGet: allIds.filter((id) => !ready.has(id)).map((id) => PAPERS[id]),
    note: "Ready means marked or uploaded on My details on this phone. Take originals and one photocopy of each to the office.",
  };
}

function cleanText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

/** The read-only check before saving a checklist: the steps it would save, or a refusal. */
export function checkChecklist(args) {
  const title = cleanText(args.title);
  const steps = (Array.isArray(args.steps) ? args.steps : []).map((s) => ({
    text: cleanText(s.text),
    followDays: Number.isInteger(s.followDays) ? s.followDays : 7,
  }));
  if (!title) return { ok: false, field: "title", reason: "Give the checklist a short title, such as the errand's name." };
  if (!steps.length) return { ok: false, field: "steps", reason: "Give at least one step to save." };
  const empty = steps.findIndex((s) => !s.text);
  if (empty >= 0) return { ok: false, field: "steps", reason: `Step ${empty + 1} has no text.` };
  if (steps.length > MAX_STEPS) return { ok: false, field: "steps", reason: `Save at most ${MAX_STEPS} steps at a time.` };
  return { ok: true, title, steps };
}

/**
 * Save the steps to "My open items", the list on the home screen, through Jan Saathi's own
 * addItem when the page has it. Each step can be ticked off with its Done button.
 */
export function saveChecklist(args, saathi, now) {
  const check = checkChecklist(args);
  if (!check.ok) return check;
  const base = now || new Date();
  const items = [...check.steps].reverse();
  for (const step of items) {
    const title = `${check.title}: ${step.text}`.slice(0, 140);
    if (saathi && typeof saathi.addItem === "function") {
      saathi.addItem({ module: "errands", icon: "🧾", title, followDays: step.followDays });
    } else {
      const list = read("tracker", []);
      const arr = Array.isArray(list) ? list : [];
      arr.unshift({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), module: "errands", icon: "🧾", title,
        created: isoDay(base), follow: isoDay(base, step.followDays), done: false });
      write("tracker", arr.slice(0, 50));
    }
  }
  return {
    ok: true,
    saved: check.steps.map((s) => ({ step: `${check.title}: ${s.text}`.slice(0, 140), checkOn: dayLabel(isoDay(base, s.followDays)) })),
    where: "My open items, on the Jan Saathi home screen. Each step has a Done button.",
    openErrands: openItems().length,
  };
}

/** The read-only check before sharing: the text and the papers that would go, or a refusal. */
export function checkShare(args) {
  const title = cleanText(args.title);
  const text = String(args.text || "").trim();
  if (!title) return { ok: false, field: "title", reason: "Give the errand pack a short title." };
  if (!text) return { ok: false, field: "text", reason: "There is no checklist text to share." };
  if (text.length > MAX_SHARE_CHARS) return { ok: false, field: "text", reason: `Keep the checklist under ${MAX_SHARE_CHARS} characters.` };
  const asked = [...new Set(args.attachPaperIds || [])];
  const ready = new Set(readyPaperIds());
  const counts = read("uploaded", {}) || {};
  const attach = asked.filter((id) => ready.has(id) && counts[id] > 0);
  const notUploaded = asked.filter((id) => !attach.includes(id));
  return {
    ok: true,
    title,
    text,
    attach,
    attachNames: attach.map((id) => PAPERS[id]),
    notUploadedNames: notUploaded.map((id) => PAPERS[id]),
  };
}

/**
 * Open the phone's share menu with the checklist and any uploaded papers, through the
 * wallet's own share. The visitor picks who gets it, or cancels there.
 */
export async function sharePack(args, wallet, nav) {
  const check = checkShare(args);
  if (!check.ok) return check;
  const body = `${check.title}\n\n${check.text}\n\nJan Saathi · https://yojana-saathi-rho.vercel.app`;
  let how = "none";
  if (wallet && typeof wallet.share === "function") {
    how = await wallet.share(check.title, body, check.attach);
  } else if (nav && typeof nav.share === "function") {
    how = await nav.share({ title: check.title, text: body }).then(() => "text", () => "none");
  }
  const canShare = !!(nav && typeof nav.share === "function");
  if (!canShare && nav && nav.clipboard && typeof nav.clipboard.writeText === "function") {
    const copied = await nav.clipboard.writeText(body).then(() => true, () => false);
    if (copied) {
      return { ok: true, shared: "copied", note: "This phone did not open a share menu, so the checklist was copied. Paste it into WhatsApp or a message." };
    }
  }
  if (how === "none") {
    return { ok: false, reason: canShare ? "The share menu was closed without sending. Nothing was sent." : "This browser cannot share or copy. Nothing was sent." };
  }
  return {
    ok: true,
    shared: how === "files" ? "checklist and papers" : "checklist only",
    papersAttached: how === "files" ? check.attachNames : [],
    papersNotAttached: how === "files" ? check.notUploadedNames : check.attachNames.concat(check.notUploadedNames),
    note: "The share menu opened and the visitor picked where to send it.",
  };
}
