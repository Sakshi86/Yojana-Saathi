// Jan Saathi's own answer for a desk message the AI model could not answer, such as when a
// free model is busy or the day's free requests are used up. It runs the same site
// actions the agents use, with no model: the scheme matcher and the paper check here, and,
// after the visitor agrees on the same card, Property Tax Saathi's city rules through that
// site's action bridge. The runtime's ui.js calls it through engine.onModelUnavailable.
import { NEEDS, OCCUPATIONS, PAPER_IDS, STATE_IDS, checkPapers, findSchemes, savedProfile } from "./lib/errands.js";

const PT_ORIGIN = "https://property-tax-saathi.vercel.app";
const PT_NETWORK = "property_tax_saathi";
const PT_LINK = `${PT_ORIGIN}/`;

const CITIES = {
  delhi: { name: "Delhi", words: ["delhi", "dilli", "new delhi", "दिल्ली"] },
  bengaluru: { name: "Bengaluru", words: ["bengaluru", "bangalore", "bengalooru", "बेंगलुरु", "बैंगलोर", "ಬೆಂಗಳೂರು"] },
  mumbai: { name: "Mumbai", words: ["mumbai", "bombay", "मुंबई", "मुम्बई"] },
};
const TAX_WORDS = /property[- ]?tax|house[- ]?tax|ghar ka tax|प्रॉपर्टी|हाउस टैक्स|गृह कर|संपत्ति कर|सम्पत्ति कर|घर का टैक्स/i;
// Words that say the help is for someone other than the phone's owner.
const OTHER_PERSON = /\b(mother|mom|mum|mummy|maa|ammi|amma|father|dad|papa|parents?|grandmother|grandfather|nani|dadi|nana|dada|wife|husband|son|daughter|sister|brother|aunt|uncle|beti|beta|bhai|behen)\b|माँ|मां|मम्मी|पिता|पापा|दादी|नानी|पत्नी|पति|बेटी|बेटा|भाई|बहन/i;
const DEVANAGARI = /[\u0900-\u097F]/;

/** Load the app's matcher the way site-actions.js does. */
async function matcher() {
  if (!globalThis.window.MatchLib) await import("./match.js");
  return globalThis.window.MatchLib.matchSchemes;
}

/** Load the app's speech parser (parse.js), or null when it can't load on this page. */
async function parser() {
  try {
    if (!globalThis.window.Parse) await import("./parse.js");
    return globalThis.window.Parse || null;
  } catch (error) {
    return null;
  }
}

/**
 * Read who the help is for from the visitor's words: state, gender, age, work and topics.
 *
 * :param text: The visitor's message.
 * :param parse: The app's parser, or null.
 * :return: The find_schemes arguments.
 */
export function detailsFrom(text, parse) {
  const args = {};
  const open = parse ? parse.extractOpen(text, []) : null;
  const state = (open && open.state) || (/\bdelhi\b|दिल्ली/i.test(text) ? "delhi" : null);
  if (state && STATE_IDS.includes(state)) args.state = state;
  const gender = (open && open.gender) || (parse && parse.parseGender(text));
  if (gender) args.gender = { F: "female", M: "male", O: "other" }[gender];
  let age = open && open.age;
  if (!age) {
    const m = String(text).match(/\b(\d{2,3})\s*(years?|yrs?|saal|sal|वर्ष|साल)?\b/i);
    if (m && Number(m[1]) >= 18 && Number(m[1]) <= 110 && (m[2] || /\bis\s+\d|age|umar|उम्र/i.test(text))) age = Number(m[1]);
  }
  if (age) args.age = age;
  const occ = open && open.occ;
  if (occ && OCCUPATIONS.includes(occ)) args.occupation = occ;
  const needs = new Set(((open && open.tags) || []).filter((t) => NEEDS.includes(t)));
  if (/widow|vidhwa|vidhava|विधवा/i.test(text) || /husband (has )?(died|passed)|pati nahi/i.test(text)) needs.add("widow");
  if (/pension|पेंशन/i.test(text)) needs.add("pension");
  if (age >= 60) needs.add("senior");
  args.needs = [...needs].slice(0, 6);
  args.useSavedDetails = !OTHER_PERSON.test(text);
  return args;
}

/**
 * The city a property tax question is about, or null when the message isn't one.
 *
 * :param text: The visitor's message.
 * :param state: The state read from the message, if any.
 * :return: "delhi", "bengaluru", "mumbai" or null.
 */
export function taxCityFrom(text, state) {
  const lower = String(text).toLowerCase();
  const city = Object.keys(CITIES).find((id) => CITIES[id].words.some((w) => lower.includes(w)));
  const aboutTax = TAX_WORDS.test(text) || /\btax\b|टैक्स/i.test(text);
  if (!aboutTax) return null;
  if (city) return city;
  return state === "delhi" ? "delhi" : null;
}

/**
 * Ask Property Tax Saathi for one city's rules, after the visitor agrees on the card.
 *
 * :param engine: The runtime's engine.
 * :param city: The city id.
 * :return: {status: "ok", rules} or {status: "declined"|"failed"}.
 */
export async function partnerCityRules(engine, city) {
  const decision = await engine.requestConsent({
    kind: "network",
    peerLabel: "Property Tax Saathi",
    peerOrigin: new URL(PT_ORIGIN).host,
    requestText: `${CITIES[city].name} property tax rules: concessions, late fees, papers to change the owner's name`,
    est: { totalTokens: 0, costText: "No AI used" },
  });
  if (decision !== "allow") return { status: "declined" };
  try {
    await engine.resolveRemote(`${PT_ORIGIN}/${PT_NETWORK}`, [], null);
    const plan = engine.actions.prepare({ kind: "action", action: `${PT_ORIGIN}/${PT_NETWORK}#get_city_rules`, arguments: { city } });
    const receipts = await engine.actions.execute(plan, async () => true, globalThis.crypto.randomUUID());
    const receipt = receipts && receipts[0];
    if (!receipt || receipt.status !== "succeeded" || !receipt.result || receipt.result.ok === false) return { status: "failed" };
    return { status: "ok", rules: receipt.result };
  } catch (error) {
    console.warn("Property Tax Saathi could not be read", error);
    return { status: "failed" };
  }
}

/** Why the model didn't answer, in one short sentence. */
export function reasonLine(error) {
  const message = String((error && error.message) || "");
  if (error && error.code === "no_key") return "No AI provider is connected in this browser yet, so this answer comes straight from the site's own tools, without AI. Connect one in ⚙ AI model settings below for a fuller answer.";
  if (/used up/i.test(message)) return "Today's free AI requests are used up (they usually come back at 5:30 AM India time), so this answer comes straight from the site's own tools, without AI.";
  if (error && (error.status === 429 || error.status >= 500 || /limit|busy/i.test(message))) return "The free AI model is busy right now, so this answer comes straight from the site's own tools, without AI. Ask again in a minute for a fuller answer.";
  if (error && error.name === "TimeoutError") return "The AI model took too long, so this answer comes straight from the site's own tools, without AI.";
  return "The AI model could not answer just now, so this answer comes straight from the site's own tools, without AI.";
}

function describeUsed(used) {
  const parts = [];
  if (used.age) parts.push(`age ${used.age}`);
  if (used.gender) parts.push(String(used.gender).toLowerCase());
  if (used.state) parts.push(String(used.state).replace(/\b\w/g, (c) => c.toUpperCase()));
  if (used.needs && used.needs.length) parts.push(used.needs.join(", "));
  return parts.join(", ");
}

/**
 * Write the answer in Markdown from the tool results.
 *
 * :param parts: {reason, schemes, papers, city, partner, forSomeoneElse}.
 * :return: The Markdown text.
 */
export function compose({ reason, schemes, papers, city, partner, forSomeoneElse }) {
  const lines = [`**Quick answer from Jan Saathi's own tools.** ${reason}`, ""];
  if (schemes && schemes.schemes && schemes.schemes.length) {
    const used = describeUsed(schemes.detailsUsed || {});
    lines.push(`**Yojana Saathi: schemes ${forSomeoneElse ? "they" : "you"} may qualify for**${used ? ` (using ${used})` : ""}:`);
    schemes.schemes.slice(0, 4).forEach((s, i) => {
      lines.push(`${i + 1}. **${s.name}**: ${s.benefit || ""}${s.applyAt ? ` Apply at: ${s.applyAt}.` : ""}`);
    });
    if (schemes.more) lines.push(`…and ${schemes.more} more on the Yojana Saathi page.`);
    lines.push("");
  } else if (schemes) {
    lines.push("**Yojana Saathi** found no scheme for the details in this message. Add the state, age and income for a better match.", "");
  }
  if (papers && papers.errands && papers.errands.length) {
    const ready = [...new Set(papers.errands.flatMap((e) => e.ready))];
    lines.push(`**Papers:** ${papers.toGet.length ? `to get: ${papers.toGet.join(", ")}.` : "all marked ready on this phone."}${ready.length ? ` Ready: ${ready.join(", ")}.` : ""}`);
    const shared = (papers.sharedPapers || []).map((p) => p.paper);
    if (shared.length) lines.push(`One copy serves more than one errand: ${shared.join(", ")}.`);
    lines.push("");
  }
  if (city) {
    const name = CITIES[city].name;
    if (partner && partner.status === "ok") {
      const r = partner.rules;
      lines.push(`**Property Tax Saathi: ${name}** (${r.collectedBy}):`);
      const relevant = (r.concessionsAndNotes || []).slice(0, 2);
      relevant.forEach((note) => lines.push(`- ${note.replace(/\.?$/, ".")}`));
      if (r.rebate) lines.push(`- Early-payment rebate: ${r.rebate.text}${r.rebate.open ? "." : " (closed for this year)."}`);
      if (r.due) lines.push(`- Due date: ${r.due.label}${r.due.passed ? " (passed)" : ""}.`);
      lines.push(`- Late fee: ${r.lateFee}.`);
      const mutation = (r.documents || []).find((d) => /owner/i.test(d.purpose));
      if (mutation) lines.push(`- ${mutation.purpose}: ${mutation.items.join("; ")}.`);
      lines.push(`- Pay at ${r.portal}. For a yearly estimate, use the calculator on [Property Tax Saathi](${PT_LINK}).`, "");
    } else if (partner && partner.status === "declined") {
      lines.push(`You chose not to contact Property Tax Saathi. You can ask it yourself at [Property Tax Saathi](${PT_LINK}).`, "");
    } else {
      lines.push(`Property Tax Saathi could not be reached just now. You can ask it at [Property Tax Saathi](${PT_LINK}).`, "");
    }
  }
  lines.push("**First step:** gather the papers above and take originals with one photocopy each to the office. The office decides who qualifies.");
  return lines.join("\n");
}

/**
 * The page's answer for a message the model could not answer.
 *
 * :param engine: The runtime's engine.
 * :param text: The visitor's message.
 * :param error: The error the turn ended with.
 * :return: The Markdown answer.
 */
export async function quickAnswer(engine, text, error) {
  const parse = await parser();
  const args = detailsFrom(text, parse);
  const city = taxCityFrom(text, args.state);
  const known = args.state || args.age || args.gender || args.needs.length;
  const saved = savedProfile();
  let schemes = null;
  let papers = null;
  if (known || (args.useSavedDetails && Object.keys(saved).length)) {
    schemes = await findSchemes(args, await matcher());
    const errands = (schemes.schemes || []).slice(0, 3).map((s) => ({
      name: String(s.name || s.id).slice(0, 80),
      paperIds: s.papers.map((p) => p.id).filter((id) => PAPER_IDS.includes(id)).slice(0, 12),
    })).filter((e) => e.paperIds.length);
    if (errands.length) papers = checkPapers({ errands });
  }
  const partner = city ? await partnerCityRules(engine, city) : null;
  if (!schemes && !city) {
    return `**Quick answer from Jan Saathi's own tools.** ${reasonLine(error)}\n\nTell me the person's state, age and whether they are a widow, farmer, student or worker, and I can list schemes. For property tax, name the city: Delhi, Bengaluru or Mumbai.`;
  }
  const answer = compose({ reason: reasonLine(error), schemes, papers, city, partner, forSomeoneElse: !args.useSavedDetails });
  const hindiNote = error && error.code === "no_key"
    ? "(इस ब्राउज़र में अभी कोई AI जुड़ा नहीं है, इसलिए यह जवाब साइट के अपने टूल से है।)"
    : "(AI मॉडल अभी व्यस्त है, इसलिए यह जवाब साइट के अपने टूल से है।)";
  return DEVANAGARI.test(text) ? `${answer}\n\n_${hindiNote}_` : answer;
}
