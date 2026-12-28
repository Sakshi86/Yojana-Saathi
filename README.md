# Yojana Saathi (योजना साथी)

A voice-first guide that tells Indian citizens which government schemes they may qualify for.
Speak in Hindi, English, Marathi or Tamil, answer a few simple questions, and hear the matching schemes read out in plain words, with documents needed and where to apply.

## Run it (one command)

```
docker compose up --build
```

Open http://localhost:3000 (use Chrome for voice input). No secret keys are needed.

Without Docker: `node server.js` (Node 18+, no npm install needed). Tests: `node test.js`.

## Live on Vercel

The app also runs on Vercel with no settings to change: `public/` is served as the website and the files in `api/` are serverless functions that call the same code as `server.js`. Import the GitHub repo at vercel.com/new and click Deploy. Every push to `main` updates the live site.

## Jan Saathi (preview)

Yojana Saathi is the first module of Jan Saathi, one voice helper for government schemes, health insurance claims and property tax.

- `/` is the Jan Saathi home screen with three modules: Schemes, Health claim and Home and city services. `/home.html` redirects there.
- `/yojana.html` is the Schemes flow (Yojana Saathi).
- `/claim.html` is Claim Saathi: pick the cover, what happened and the reason on the insurer's letter, and it explains the reason in Hindi and English, lists the papers to keep ready, drafts the appeal letter (copy, WhatsApp or email) and shows the escalation path (insurer's grievance officer, IRDAI Bima Bharosa, Insurance Ombudsman; 14555 for Ayushman Bharat). The rules it quotes are IRDAI's as of December 2026.
- `/ghar.html` is Ghar Saathi: property tax help (how to pay, a wrong bill, changing the owner's name, old dues) with a ready letter, and civic complaints (garbage, street light, water, pothole, drain, mosquitoes) with a complaint text and where to send it. Mumbai, Delhi and Bengaluru have their own helplines and apps; other cities get general guidance.
- Letters and complaints can be saved to "My open items" on the home screen, with a date to check back.
- `/profile.html` is "My details and documents". People fill in their state, gender, age, income, work and category once, and tick which papers they have. No ID numbers are asked for, and everything stays in the phone's storage.
- Document wallet (`public/wallet.js`): on My details, each paper (Aadhaar, ration card, income certificate, health policy, hospital bills, rejection letter, property tax bill, sale deed and every scheme paper) has "📷 Photo" (opens the camera where the phone allows) and "📎 File" (photo or PDF, up to 10 MB, 6 files per paper). Big phone photos are shrunk before saving. Each file can be viewed or deleted.
- Files are kept only in the phone's browser (IndexedDB) and are never uploaded to a server. Clearing browser data, or "Clear my details and files", deletes them.
- Schemes, Health claim and Home and city read the same wallet: their paper lists show what is already uploaded or ticked, say what is still needed, and let people add a missing paper on the spot. "📎 Send with papers" opens the phone's share menu with the letter and the uploaded papers attached; where the phone can't attach files, it saves the papers to Downloads to attach by hand.
- The Schemes flow reads that saved profile, so questions already answered are skipped, and documents ticked there show as ready on each scheme card.
- Every module page has a "← Back to home" button at the top (and at the bottom of the Claim, Home and city, and My details pages) that returns to the Jan Saathi home screen.

## Errands desk agent (open agentic web)

The home screen also has an **Errands desk**: a small agent network built with the
`agentify-website` skill from
[cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web)
(spec profile 0.3). A family tells it once what they need, and it finds the schemes a
person may get, checks which papers are ready on the phone (and which one paper serves two
errands), asks the linked site Property Tax Saathi about house tax, and saves one checklist
to "My open items" or shares it from the phone's share menu. Its network URL is:

    https://yojana-saathi-rho.vercel.app/jan_saathi_errands

It has one AI agent, `errands_desk`, which answers the visitor, reads the document wallet and
saves or shares the checklist itself. Yojana Saathi is its `website_yojana_saathi` tool: it
runs the app's own matcher (`public/match.js` on `/api/schemes`) and the paper check in one
step with no AI call. The chat shows Yojana Saathi beside Property Tax Saathi in its agents
panel. The desk calls Yojana Saathi and Property Tax Saathi together in its first step and
answers in its second, so a question takes about four AI calls in all (two on each site),
which lets a free OpenRouter key answer about a dozen questions a day.
When no AI model can answer (a free key's daily limit, or a busy provider), the chat still
answers from the site's own tools and Property Tax Saathi's city rules (`public/quick-answer.js`).
Saving runs when the visitor asks;
sharing first opens a confirmation dialog on the page. It never applies, pays, files or logs
in to a government portal, and it never asks for ID numbers.

### Linked site

The desk calls **Property Tax Saathi** (`https://property-tax-saathi.vercel.app/property_tax_saathi`)
for property tax rules, estimates, late fees and the papers to change the owner's name. The
visitor first agrees on a card that shows the request, and the partner gets only that short
request, never the visitor's saved details. The partner's address is in `allowed_peers` in
`public/agent-manifest.json` and in `link_labels` in the `.hocon` file.

```
public/jan_saathi_errands.hocon       The network's agents and instructions (edit this)
public/agent-manifest.json            Brand, model router, partner sites, actions
public/links.json                     Networks this one exports (none to list)
public/lib/errands.js                 The rules behind the five actions
public/site-actions.js, public/site.js   The actions and the chat panel on the home screen
public/runtime/                       The skill's browser runtime, copied unchanged
vercel.json                           CORS and sandbox headers the spec needs
public/jan_saathi_errands.network.json, public/agent-mcp.json, public/.well-known/,
public/bridge/                        Generated by the build script; do not edit by hand
tests/agentic/                        node --test "tests/agentic/*.test.mjs"
.github/workflows/agentic-web-check.yml   Runs the challenge's Stage 1 check in GitHub Actions
```

After editing the `.hocon` file or the manifest, rebuild the generated files from `public/`
with a clone of `agentic-web`:

    node <agentic-web>/skills/agentify-website/scripts/build_network.mjs jan_saathi_errands.hocon --manifest agent-manifest.json

**Your data and keys.** The agent runs in the visitor's browser and sends their messages and
the tool results to the model provider the visitor picks (Otari by default), with the
visitor's own key. The site holds no key for it and pays nothing. Saved details and papers
stay on the phone; only what a tool returns goes to the model.

## Wispr Flow voice input (optional)

Set `WISPR_API_KEY` (in Vercel: Project → Settings → Environment Variables, then redeploy) and the app listens with [Wispr Flow](https://wisprflow.ai) instead of the browser's speech recognition. The browser records each answer as 16 kHz audio and sends it to `/api/transcribe`, which forwards it to Wispr Flow with the chosen language and a list of scheme and state names. The key stays on the server. Voice then also works in browsers without Chrome's speech recognition, such as Firefox.

Without the key, or if Wispr Flow fails twice in a row, the app falls back to the browser's speech recognition. Wispr Flow API keys need approval: email enterprise@wisprflow.ai, then create a key at platform.wisprflow.ai.

## How it works

- `public/` is the mobile-first voice app. It uses the browser Web Speech API for listening and speaking.
- `server.js` is a small Node server with `/api/match` (eligibility matching), `/api/schemes` and `/api/transcribe` (Wispr Flow, optional).
- `public/parse.js` turns spoken answers into values (state, age, income, and so on). It is shared by the browser and the tests.
- `data/schemes.js` holds 40 sample central and state schemes. `match.js` filters by state, age, gender, income, occupation, category and topic.

## Voice flow

Language, then "tell me what help you need" (free speech, mixed languages work), then state, gender, age, income, occupation and optional category. Every spoken answer is repeated back with Yes/No. Then the top 3 schemes are read out and shown on cards. Say "repeat", "next", "slow down", "how do I apply" or "change language" at any time. Results can be shared by WhatsApp or SMS.

## When things go wrong

Noise or low confidence: asks to speak closer, retries twice, then shows tap buttons. Silence for 8 seconds: "Take your time. I am listening." Misheard answers: confirmed with Yes/No; after two wrong confirmations the question switches to tap buttons. No microphone or no browser support: the whole app works by tapping.

## Notes

- Scheme data is a simplified sample. Always confirm at the local office or on myScheme.gov.in.
- Scheme names and details appear in English and Hindi. Marathi and Tamil have spoken prompts and buttons; scheme text falls back to Hindi (Marathi) or English (Tamil).
- Voice input uses Chrome's built-in speech recognition, which sends the audio to Google to turn it into text. The app itself keeps nothing.
- The microphone only works on `localhost` or an `https://` address. To try it on a phone, deploy it with HTTPS (for example Render, Railway or Vercel) rather than opening your laptop's local IP.
- Wispr Flow speech-to-text is built in and turns on when `WISPR_API_KEY` is set. The phone hotline is built (see Phone hotline). The WhatsApp agent and Sarvam/Bhashini speech are planned for the full build. `.env.example` lists the optional keys. The app shows "key not set" for them and still starts.
- No Aadhaar or phone numbers are collected. Nothing is stored.

## Phone hotline (Twilio Voice)

Yojana Saathi also answers a phone number, so people without a smartphone or internet can use it from any phone. The caller picks a language, says what help they need, answers the same short questions as the app, and hears their top schemes with the documents to carry and where to apply.

- **Code:** everything is in `hotline/`. It reuses the app's own `public/parse.js`, `public/match.js` and `public/i18n.js`, so the phone gives the same answers as the website.
- **Twilio:** the number's voice webhook points to `/voice`, which connects the call to [Conversation Relay](https://www.twilio.com/docs/voice/twiml/connect/conversationrelay). Twilio turns the caller's speech into text and our replies into speech; the `/relay` WebSocket carries the conversation. Conversation Relay needs an upgraded (paid) Twilio account.
- **Languages:** Hindi, English, Marathi, Tamil, Telugu and Kannada use Twilio's default voices. Bengali and Gujarati can be turned on with `HOTLINE_LANGS` and `HOTLINE_VOICES` (see `.env.example`). Phone-only lines in languages other than Hindi and English need a native speaker's review.
- **Natural calls:** the caller can talk over the voice to interrupt, say "repeat", "next", "start again" or "change language", or say "no" right after an answer to correct it. Every question also works on the keypad (age is typed and ended with #). After two misses the keypad choices are read out; long silences get a gentle prompt, then a polite goodbye.
- **Claude (optional):** with `ANTHROPIC_API_KEY` set, callers can speak freely after picking a language ("my husband died last year, is there any help?") and Claude answers in short spoken replies, streamed to Twilio word by word. Claude can only name schemes that `public/match.js` returns from `data/schemes.js` (its `find_schemes` and `scheme_details` tools), so it can't invent schemes, amounts or rules. It can also switch language and end the call. It uses `claude-opus-5-6` at low effort with the API's server-side fallback on, never asks for ID or bank numbers, and if the API fails mid-call the caller moves to the fixed questions. Without the key, the hotline runs the fixed questions only (`hotline/claude.js`).
- **Privacy:** no phone numbers, names or recordings are stored. Logs keep only the last six characters of the call id and the scheme ids that were read out. Every request from Twilio is checked against `TWILIO_AUTH_TOKEN`.

```mermaid
flowchart LR
  Caller((Caller on any phone)) -- PSTN --> Twilio[Twilio number]
  Twilio -- POST /voice --> TwiML[hotline/server.js returns ConversationRelay TwiML]
  Twilio <-- "speech-to-text / text-to-speech" --> Relay[Conversation Relay]
  Relay <-- "WebSocket /relay (JSON)" --> Flow[hotline/flow.js call flow]
  Relay <-- "WebSocket /relay (JSON)" --> AI[hotline/claude.js, when ANTHROPIC_API_KEY is set]
  AI -- "find_schemes, scheme_details" --> Match
  Flow --> Parse[public/parse.js] & Match[public/match.js] & Data[data/schemes.js]
```

### Run it

```
node hotline/server.js        # the website and the hotline on port 3000 (Node 18+; run npm install first for Claude)
node hotline/test.js          # 21 tests: call flows, signed webhooks and the WebSocket protocol (Node 22+)
node hotline/claude-test.js   # 13 tests of the Claude mode with a fake client (no key or network needed)
node hotline/simulate.js      # talk to the hotline by typing, no phone or Twilio account needed (Node 22+)
```

In the simulator, type what the caller says (for example `हिंदी` or `I am a farmer from Telangana, 34 years old`), or `#1` to press a key.

### Put it on a real number

See [hotline/LIVE-SETUP.md](hotline/LIVE-SETUP.md) for the full checklist with costs. In short:

1. Deploy somewhere that keeps WebSocket connections open: Render's free plan (`render.yaml` is included, and the `Keep hotline awake` GitHub workflow stops it sleeping), Render's always-on plan or any host for the Docker image. Vercel functions can't do this, so the Vercel site stays as it is.
2. Set `TWILIO_AUTH_TOKEN` to the account's auth token, and `ANTHROPIC_API_KEY` if you want Claude to answer. On Render (and Koyeb) the public address is picked up automatically; elsewhere set `PUBLIC_URL`.
3. In the Twilio Console, under the phone number's Voice settings, set "A call comes in" to Webhook, `https://YOUR-ADDRESS/voice`, HTTP POST.
4. Call the number. `GET /voice/health` shows the languages on offer.

## Install as a phone app (PWA)

Open the live link in Chrome on Android, tap the **Install** button in the header (or the browser menu, then Install app / Add to Home screen).
The app then opens full screen from the home screen, remembers your language, and can match schemes without internet (voice needs internet).
Other phone-app features: a tick-list of documents per scheme (saved on the phone), share a single scheme, bigger text (A+), and an offline notice.
For an Android .apk, paste the live link into pwabuilder.com.

## Scope and roadmap

Yojana Saathi is a curated starter set of 40 high-impact central and state schemes (the myScheme portal lists thousands). Each scheme's eligibility is hand-checked in `data/schemes.js`. The results screen links to https://www.myscheme.gov.in/ for everything else. Roadmap: add schemes state by state, and sync from an official source.

## Languages and states

The app now speaks 8 languages: English, Hindi, Marathi, Tamil, Telugu, Bengali, Gujarati and Kannada. State names are shown in the user's own language.

State schemes added (verified against official or government-linked sources, figures should be confirmed locally before applying):

- Telangana and Andhra Pradesh: Telugu
- West Bengal: Bengali
- Gujarat: Gujarati
- Karnataka: Kannada

Telugu, Bengali, Gujarati and Kannada text was written by Claude and needs a native-speaker review. The older national schemes still show their names in English in these four languages. Speech recognition for the four new languages uses the browser recogniser (Wispr Flow covers hi/en/mr/ta only).

## License

This project is licensed under the MIT License. See LICENSE.
