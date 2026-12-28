// The desk's answer without AI (public/quick-answer.js): what it reads from a message, and
// the answer it writes from the scheme matcher, the paper check and Property Tax
// Saathi's city rules when the model is busy or the day's free requests are used up.
import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";

class MemoryStorage {
  constructor() { this.data = new Map(); }
  getItem(k) { return this.data.has(k) ? this.data.get(k) : null; }
  setItem(k, v) { this.data.set(k, String(v)); }
  removeItem(k) { this.data.delete(k); }
  clear() { this.data.clear(); }
}
globalThis.localStorage = new MemoryStorage();
globalThis.window = globalThis;
const require = createRequire(import.meta.url);
const { SCHEMES, DOCS, APPLY } = require("../../data/schemes.js");
const { STATES, TAG_WORDS } = require("../../public/i18n.js");
// parse.js reads these as the page's globals from i18n.js.
globalThis.STATES = STATES;
globalThis.TAG_WORDS = TAG_WORDS;
globalThis.fetch = async (url) => {
  assert.equal(new URL(url).pathname, "/api/schemes", `The page fetched ${url}.`);
  return new Response(JSON.stringify({ count: SCHEMES.length, schemes: SCHEMES, docs: DOCS, apply: APPLY }), { status: 200 });
};

const { detailsFrom, taxCityFrom, quickAnswer, reasonLine } = await import("../../public/quick-answer.js");
await import("../../public/parse.js");
const parse = globalThis.Parse;
const DEMO = "My mother is 62, a widow in Delhi. She lives in the flat my father owned. What help can she get, and what does she owe in house tax?";

// Property Tax Saathi's city rules for Delhi, cut down from what its bridge returns.
const delhiRules = {
  ok: true, city: "delhi", name: "Delhi", collectedBy: "Municipal Corporation of Delhi (MCD)", portal: "https://mcdonline.nic.in/",
  rebate: { text: "10% off if the full year is paid in one go by 31 July 2026", open: false }, due: null,
  lateFee: "1% a month on unpaid tax after the due date",
  concessionsAndNotes: ["Further 30% concession for senior citizens, women, ex-servicemen and persons with disability: one self-occupied residential property, up to 200 sq m"],
  documents: [{ purpose: "To change the owner's name (mutation)", items: ["Registered sale deed, gift deed or will", "Death certificate and legal heir documents, for inheritance"] }],
};

/** A stand-in for the runtime's engine: the consent card, the partner fetch and its bridge. */
function fakeEngine(decision = "allow") {
  const calls = [];
  return {
    calls,
    requestConsent: async (info) => { calls.push(["consent", info]); return decision; },
    resolveRemote: async (ref) => { calls.push(["fetch", ref]); },
    actions: {
      prepare: (binding) => { calls.push(["prepare", binding]); return [{ binding }]; },
      execute: async () => [{ status: "succeeded", result: delhiRules }],
    },
  };
}

test("reads the demo question: a 62-year-old widow in Delhi, for someone else", () => {
  const args = detailsFrom(DEMO, parse);
  assert.equal(args.state, "delhi");
  assert.equal(args.gender, "female");
  assert.equal(args.age, 62);
  assert.ok(args.needs.includes("widow"));
  assert.ok(args.needs.includes("senior"));
  assert.equal(args.useSavedDetails, false);
  assert.equal(taxCityFrom(DEMO, args.state), "delhi");
});

test("a message without a tax word is not sent to Property Tax Saathi", () => {
  assert.equal(taxCityFrom("Which pension schemes can I get in Delhi?", "delhi"), null);
  assert.equal(taxCityFrom("Bangalore property tax is 5 months late", null), "bengaluru");
});

test("answers the demo question from the site's tools, with the partner's rules", async () => {
  const engine = fakeEngine();
  const error = Object.assign(new Error("The AI provider at openrouter.ai has reached its limit (HTTP 429)."), { status: 429, name: "ProviderHttpError" });
  const answer = await quickAnswer(engine, DEMO, error);
  assert.match(answer, /Quick answer from Jan Saathi's own tools/);
  assert.match(answer, /busy right now/);
  assert.match(answer, /Yojana Saathi: schemes they may qualify for/);
  assert.match(answer, /Widow Pension/i);
  assert.match(answer, /Property Tax Saathi: Delhi/);
  assert.match(answer, /30% concession/);
  assert.match(answer, /owner's name/);
  assert.match(answer, /office decides/);
  assert.equal(engine.calls[0][0], "consent", "The visitor is asked before Property Tax Saathi is contacted.");
  assert.equal(engine.calls[1][1], "https://property-tax-saathi.vercel.app/property_tax_saathi");
  assert.equal(engine.calls[2][1].action, "https://property-tax-saathi.vercel.app/property_tax_saathi#get_city_rules");
});

test("a visitor who declines the card gets no partner call", async () => {
  const engine = fakeEngine("decline");
  const answer = await quickAnswer(engine, DEMO, new Error("x"));
  assert.match(answer, /chose not to contact Property Tax Saathi/);
  assert.equal(engine.calls.filter((c) => c[0] === "fetch").length, 0);
});

test("says when the day's free requests are used up", () => {
  const error = Object.assign(new Error("The AI provider at openrouter.ai says today's free AI requests are used up (HTTP 429)."), { status: 429 });
  assert.match(reasonLine(error), /5:30 AM/);
});

test("the desk lists Yojana Saathi and Property Tax Saathi, and the panel labels Yojana Saathi", async () => {
  const net = JSON.parse(await readFile(new URL("../../public/jan_saathi_errands.network.json", import.meta.url), "utf8"));
  const desk = net.tools.find((t) => t.name === "errands_desk");
  assert.ok(desk.tools.includes("website_yojana_saathi"));
  assert.ok(desk.tools.includes("https://property-tax-saathi.vercel.app/property_tax_saathi"));
  assert.equal(net.agent_labels.website_yojana_saathi.label, "Yojana Saathi");
});

test("the desk is the only AI agent, so a question takes fewer AI calls", async () => {
  const net = JSON.parse(await readFile(new URL("../../public/jan_saathi_errands.network.json", import.meta.url), "utf8"));
  const agents = net.tools.filter((t) => t.instructions);
  assert.deepEqual(agents.map((t) => t.name), ["errands_desk"]);
  assert.ok(!net.tools.some((t) => t.name === "yojana_saathi"));
});

test("with no AI connected yet, the quick answer says so and how to connect one", () => {
  const error = Object.assign(new Error("No AI provider is connected in this browser yet."), { code: "no_key" });
  assert.match(reasonLine(error), /No AI provider is connected/);
  assert.match(reasonLine(error), /AI model settings/);
});

test("the chat answers from the site's own tools before asking for a key", async () => {
  const ui = await readFile(new URL("../../public/runtime/ui.js", import.meta.url), "utf8");
  const turn = ui.slice(ui.indexOf("async function runUserTurn"));
  assert.ok(turn.indexOf('code: "no_key"') > 0 && turn.indexOf('code: "no_key"') < turn.indexOf("validateConfiguredModel()"));
});
