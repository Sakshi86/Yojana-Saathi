# Putting the Yojana Saathi hotline on a live number

This is the checklist for giving the Twilio Voice AI Hackathon judges a real number to call.
Every step that signs up, upgrades or pays is done by you in your own accounts.
Prices and rules were read from Twilio's, Render's and the hackathon's own pages on December 19, 2026. The guide was brought up to date on December 22, when Claude was added, and on December 24, when the server moved from Koyeb to Render. Amounts are in US dollars.

## The free way: about $0 out of pocket

| Piece | Choice | Your cost |
| --- | --- | --- |
| Twilio account | upgraded with the hackathon's $25 credit code | $0, the code pays |
| Phone number | US local number, $1.15 a month for about 2 months | $0, paid from the $25 |
| Calls | about 8 cents a minute (Conversation Relay $0.07 plus $0.0085 incoming) | $0 for roughly 280 minutes |
| Server | Render's free plan, kept awake by a GitHub workflow | $0 |

Claude is optional and is the one piece that isn't free: see step 5b. Without it the hotline asks its fixed questions and everything above stays at $0.

What to know before choosing it:
- Twilio still asks for card details when you upgrade, even with a promo code. Keep auto-recharge off in Billing so the card is never charged.
- Render's free plan needs no card. It gives 750 free hours a month, enough for one server running all month; other free Render services in the same account share those hours.
- Render's free server sleeps after 15 minutes with no visits and takes about a minute to wake, longer than the 15 seconds Twilio waits. The `Keep hotline awake` workflow in this repo visits the server every 5 minutes so it stays awake. GitHub can run scheduled jobs late at busy times, so a call after a long gap may now and then fail; calling again a minute later works.
- The $25 lasts if testing stays modest: about 280 call minutes in total, for your tests, the demo video and the judges.
- The code must be redeemed by Jan 25, 2027, 5 PM PT, the same moment entries close. The rules don't say whether credit left in the account keeps working after that, so judges' calls up to Feb 16 could be charged to your card if it doesn't.

### Why the trial account can't be used
Twilio's free trial blocks Conversation Relay and Media Streams, the voice features the hackathon requires, and a trial number only accepts calls from up to five numbers you verify, so judges couldn't call it.

### If you want calls that always connect
Change `plan: free` to `plan: 0.5c-512mb` in `render.yaml` (Render's cheapest always-on plan, $7 a month) and the keep-awake workflow is no longer needed.
Koyeb's free instance is no longer offered: since Koyeb joined Mistral AI (Feb 2026), new Koyeb accounts can only take paid plans.

## Order of steps

### 1. Request the $25 credit code (done)
- Sent on Dec 19, 2026. Devpost Credits emailed the code on Dec 22. It must be used by Jan 25, 2027, 5 PM PT.
- For anyone else: the request form is linked on the hackathon's FAQ page (https://twilio.devpost.com/details/faqs), one per entrant, last day Jan 22, 2027, 12:00 PM PT, and no codes go out from Dec 23 to Jan 4.

### 2. Get the hotline code into the repo's main branch (done)
- Pull request 7 was merged on Dec 22. The server deploys from GitHub; the Vercel website is unchanged.

### 3. Upgrade Twilio and redeem the code
- On a trial account, Twilio's own help says promo codes go in during the upgrade: **Upgrade**, verify your phone, enter your address and card details, tap **Use Promo** and enter the code, turn **Automatic Recharge** off, then **Upgrade Account**.
- Devpost's mail also gives a path for an already upgraded account: **Billing**, **Billing** again, **Add more funds**, then the **Redeem promo code** tab.
- Twilio may first check your identity before it lets you upgrade. If the automatic check fails, it offers a manual review.
- Devpost's mail says the credit is a one-time grant and you're responsible for any charges beyond it.

### 4. Buy a US local number with Voice
- Console: Phone Numbers, Manage, **Buy a number**. Country: United States. Tick **Voice**. $1.15 a month, taken from the credit.
- Why the US: Twilio's Indian numbers are toll-free numbers that can only be dialled from inside India, and Twilio asks for an address outside India to buy one. Judges outside India could not call it.
- Calling a US number from an Indian mobile is an international call on your phone plan.

### 5. Put the server on Render (free)
This step doesn't need Twilio to be upgraded, so it can be done first.
- Sign up at render.com with **GitHub**. No card is needed for the free plan.
- Choose **New**, then **Blueprint**, and pick the Yojana-Saathi repo. Render reads `render.yaml` and shows one free web service, `yojana-saathi-hotline`.
- Render asks for the two secret values before it creates the service:
  - `TWILIO_AUTH_TOKEN`: from the Twilio Console's Account Info box. It lets the server check that calls really come from Twilio. It can be left empty for now and added later under the service's **Environment** tab.
  - `ANTHROPIC_API_KEY`: optional, see step 5b. Leave it empty to use the fixed questions.
- Tap **Apply** (or **Deploy Blueprint**). The first build takes a few minutes.
- Render shows the server's address at the top of the service page, usually `https://yojana-saathi-hotline.onrender.com`. Open that address with `/voice/health` on the end; it should list the languages.
- If Render's address is different from the usual one, add it in GitHub so the keep-awake workflow visits the right place: the repo's **Settings**, **Secrets and variables**, **Actions**, **Variables**, **New repository variable**, name `HOTLINE_URL`, value the address.
- To check the workflow, open the repo's **Actions** tab: **Keep hotline awake** should show a run every few minutes.

### 5b. Optional: let Claude answer callers
With Claude, callers can speak freely after picking a language instead of answering fixed questions. Claude only names schemes that the app's own matcher finds.
- Get an API key in the Claude Console (platform.claude.com): sign in, add billing, then API Keys, **Create Key**. This is your account, and calls to Claude are billed to it by usage, separately from Twilio.
- My rough estimate is 20 to 30 cents of Claude usage for a three-minute call (model `claude-opus-5-6`, low effort). Set a monthly spend limit in the Console to cap it.
- The model needs the Anthropic account's standard 30-day data retention, which is the default.
- In Render, open the service, then **Environment**, set `ANTHROPIC_API_KEY` and save; Render redeploys by itself. `/voice/health` then shows `"claude":"claude-opus-5-6"`.
- If the key is missing, wrong or out of credit, calls still work: the hotline falls back to the fixed questions. The API's server-side fallback is on, so if the model declines a request another Claude model answers instead.

### 6. Point the number at the server
The server does this itself. In Render, open the service, then **Environment**, and add `TWILIO_ACCOUNT_SID`
(the Account SID on the Twilio Console home page, starts with AC), `TWILIO_AUTH_TOKEN` and `TWILIO_NUMBER`
(the hotline number, like `+12767884709`). Save; Render restarts, and on start-up the server sets the number's
"A call comes in" to `https://YOUR-APP.onrender.com/voice` with POST through Twilio's API (see `linknumber.js`).
Open `/voice/health` and check it shows `"number":"linked"`. If it shows something else, it says why
(for example `Twilio refused the SID or token`). To do it by hand instead, set `LINK_NUMBER=off`, then in the
Console open the number's voice configuration: method **Webhook**, URL `https://YOUR-APP.onrender.com/voice`, **HTTP POST**, Save.

### 7. Test call
Call the number, pick Hindi or English, and answer the questions. In Render's **Logs** you see one line per call
(the last 6 characters of the call id and the schemes read out, no phone numbers). Keep test calls short to save the credit.

### 8. Keep it running until judging ends
The rules ask for the project to stay available, free to the judges, until Feb 16, 2027, 5:00 PM PT (Feb 17, 6:30 AM IST).
GitHub turns off scheduled workflows in a repo that has had no activity for 60 days, so make any small commit or merge before mid-February if the repo has been quiet.
After judging, release the number in Twilio, delete the Render service, and turn off the **Keep hotline awake** workflow in the Actions tab.

## If something goes wrong
- Twilio says "an application error has occurred": open `/voice/health`. If it takes about a minute to load, the server was asleep; check the Actions tab that **Keep hotline awake** is running and that `HOTLINE_URL` is right. If it doesn't load at all, the server is down.
- The call connects and hangs up at once: the account is probably still on trial (no Conversation Relay).
- The server log shows "bad signature": the Auth Token on the server doesn't match the Twilio account that owns the number.
- The log shows "Claude turn failed": the Anthropic key is wrong or out of credit. Callers are moved to the fixed questions, so calls keep working.

## Test call without dialling the US ("call me")

The hotline can ring your own phone, so a test call costs nothing on your phone bill (it uses your Twilio credit).

1. In Twilio, open **Voice > Settings > Geo permissions** and make sure **India** is switched on, then Save.
2. In Render, open the hotline service > **Environment** and add:
   - `TWILIO_ACCOUNT_SID`: the Account SID from the Twilio Console home page (starts with AC)
   - `TWILIO_AUTH_TOKEN`: the Auth Token from the same page (also turns on the signature check)
   - `TWILIO_NUMBER`: the hotline number, like `+12767884709`
   - `CALL_ME_TO`: your phone with the country code, like `+9198...`
   - `CALL_ME_KEY`: any word only you know
   Save; Render restarts the server.
3. Open https://YOUR-APP.onrender.com/voice/health and wait for `"callMe":true` and `"number":"linked"`.
4. Open https://YOUR-APP.onrender.com/voice/call-me, type your key and press **Call me**. Your phone rings within seconds.

It only ever rings `CALL_ME_TO`, at most once a minute.
