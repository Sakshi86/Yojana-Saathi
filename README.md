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
- Wispr Flow speech-to-text is built in and turns on when `WISPR_API_KEY` is set. The WhatsApp agent and Sarvam/Bhashini speech are planned for the full build. `.env.example` lists the optional keys. The app shows "key not set" for them and still starts.
- No Aadhaar or phone numbers are collected. Nothing is stored.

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
