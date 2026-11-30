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

## How it works

- `public/` is the mobile-first voice app. It uses the browser Web Speech API for listening and speaking.
- `server.js` is a small Node server with `/api/match` (eligibility matching) and `/api/schemes`.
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
- The WhatsApp agent and cloud speech (Sarvam/Bhashini) are planned for the full build. `.env.example` lists the optional keys. The app shows "key not set" for them and still starts.
- No Aadhaar or phone numbers are collected. Nothing is stored.
