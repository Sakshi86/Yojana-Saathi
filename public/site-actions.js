// Registers the Jan Saathi errands desk's site actions with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
// The rules live in lib/errands.js, which uses the app's own matcher, wallet and open items.
import {
  CATEGORIES, GENDERS, INCOME_BANDS, MAX_SHARE_CHARS, MAX_STEPS, NEEDS, OCCUPATIONS, PAPER_IDS, PAPERS, STATE_IDS,
  checkPapers, deskState, saveChecklist, sharePack, yojanaSaathi,
} from "./lib/errands.js";

const PAPER_LIST = PAPER_IDS.map((id) => `${id} (${PAPERS[id]})`).join(", ");

/**
 * The page's links to partner sites, read from the page itself so the agent gives the
 * same links the visitor sees.
 *
 * :return: A list of {name, url}.
 */
export function partnerLinks() {
  const box = globalThis.document && globalThis.document.getElementById("partner-links");
  const links = box && typeof box.getElementsByTagName === "function" ? [...box.getElementsByTagName("a")] : [];
  return links.map((a) => ({ name: (a.textContent || "").trim(), url: a.href || a.getAttribute("href") }))
    .filter((l) => l.name && l.url);
}

/**
 * The app's scheme matcher, loaded from match.js as the scheme pages load it.
 *
 * :return: The matchSchemes function.
 */
async function matcher() {
  if (!globalThis.window) globalThis.window = globalThis;
  if (!globalThis.window.MatchLib) await import("./match.js");
  return globalThis.window.MatchLib.matchSchemes;
}

/** Re-draw "My open items" on the home screen after a save. */
function redrawItems() {
  if (globalThis.window && typeof globalThis.window.drawOpenItems === "function") globalThis.window.drawOpenItems();
}

export function definitions() {
  return [
    {
      name: "get_desk_state",
      description: "Read today's date, the details saved on this phone (usually the owner's), which papers are ready, the open errands, and the partner sites this page links to. Call it first in each turn that needs any of these.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => deskState(new Date(), partnerLinks()),
    },
    {
      name: "yojana_saathi",
      description: "Yojana Saathi, this site's scheme agent. Pass what the visitor said about the person the help is for; missing values come from the saved details unless useSavedDetails is false. In one step, with no AI call, it returns the schemes they may qualify for, each with its papers and where to apply, which details were used or are missing, and papersCheck: for the first three schemes, which papers are ready on this phone, which are missing and which one paper serves more than one. Reads only.",
      effect: "read",
      timeoutMs: 30000,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          state: { type: "string", enum: STATE_IDS, description: "State the person lives in." },
          gender: { type: "string", enum: Object.keys(GENDERS) },
          age: { type: "integer", minimum: 0, maximum: 120 },
          incomeBand: { type: "string", enum: Object.keys(INCOME_BANDS), description: "Yearly family income." },
          occupation: { type: "string", enum: OCCUPATIONS },
          category: { type: "string", enum: CATEGORIES, description: "Social category, only if the visitor gave it." },
          needs: { type: "array", maxItems: 6, items: { type: "string", enum: NEEDS }, description: "Topics the visitor named, such as widow. Add senior for anyone 60 or over." },
          showAll: { type: "boolean", description: "True to list every scheme they may qualify for, not only the named topics." },
          useSavedDetails: { type: "boolean", description: "False when the help is for someone other than the phone owner. Default true." },
        },
      },
      execute: async (args) => yojanaSaathi(args, await matcher()),
    },
    {
      name: "check_papers",
      description: `Check which papers each errand needs are already ready on this phone, which are missing, and which one paper serves more than one errand. Use paper ids from yojana_saathi, or for other errands pick the closest ids: ${PAPER_LIST}. Reads only.`,
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["errands"],
        properties: {
          errands: {
            type: "array",
            minItems: 1,
            maxItems: 6,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["name", "paperIds"],
              properties: {
                name: { type: "string", minLength: 1, maxLength: 80, description: "Short errand name, such as Widow pension." },
                paperIds: { type: "array", minItems: 1, maxItems: 12, items: { type: "string", enum: PAPER_IDS } },
              },
            },
          },
        },
      },
      execute: (args) => checkPapers(args),
    },
    {
      name: "save_errand_checklist",
      description: `Call it only when the visitor asks to save. Saves up to ${MAX_STEPS} steps to My open items on the home screen, each with a follow-up date; the visitor can tick each one Done. Returns what was saved and when to check on each.`,
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["title", "steps"],
        properties: {
          title: { type: "string", minLength: 1, maxLength: 40, description: "Short name for the errand, such as Mother's pension and house tax." },
          steps: {
            type: "array",
            minItems: 1,
            maxItems: MAX_STEPS,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["text"],
              properties: {
                text: { type: "string", minLength: 1, maxLength: 95, description: "One step, such as Get legal heir certificate from the SDM office." },
                followDays: { type: "integer", minimum: 1, maximum: 60, description: "Days from today to check on it. Default 7." },
              },
            },
          },
        },
      },
      execute: (args) => {
        const result = saveChecklist(args, globalThis.window && globalThis.window.Saathi, new Date());
        if (result.ok) redrawItems();
        return result;
      },
    },
    {
      name: "share_errand_pack",
      description: "Call it only when the visitor asks to share or send the checklist. Opens the phone's share menu with the checklist text and, if asked, the papers uploaded on this phone; the visitor picks who gets it. The browser asks the visitor to confirm first. Returns what was shared, or ok false.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["title", "text"],
        properties: {
          title: { type: "string", minLength: 1, maxLength: 60 },
          text: { type: "string", minLength: 1, maxLength: MAX_SHARE_CHARS, description: "The checklist as plain text, one step per line. No ID numbers." },
          attachPaperIds: { type: "array", maxItems: 8, items: { type: "string", enum: PAPER_IDS }, description: "Papers to attach, only if the visitor asked. Only uploaded ones go." },
        },
      },
      execute: (args) => sharePack(args, globalThis.window && globalThis.window.Wallet, globalThis.navigator),
    },
  ];
}

export function registerActions(actions) {
  for (const definition of definitions()) {
    actions.register(definition);
  }
}
