# Putting the Yojana Saathi hotline on a live number

This is the checklist for giving the Twilio Voice AI Hackathon judges a real number to call.
Every step that signs up, upgrades or pays is done by you in your own accounts.
Prices and rules were read from Twilio's, Koyeb's, Render's and the hackathon's own pages on December 19, 2026, and the guide was brought up to date on December 22, when Claude was added. Amounts are in US dollars.

## The free way: about $0 out of pocket

| Piece | Choice | Your cost |
| --- | --- | --- |
| Twilio account | upgraded with the hackathon's $25 credit code | $0, the code pays |
| Phone number | US local number, $1.15 a month for about 2 months | $0, paid from the $25 |
| Calls | about 8 cents a minute (Conversation Relay $0.07 plus $0.0085 incoming) | $0 for roughly 280 minutes |
| Server | Koyeb's free instance | $0 |

Claude is optional and is the one piece that isn't free: see step 5b. Without it the hotline asks its fixed questions and everything above stays at $0.

What to know before choosing it:
- Twilio still asks for card details when you upgrade, even with a promo code. Keep auto-recharge off in Billing so the card is never charged.
- Koyeb may ask for a card at sign-up to check you're a real person; its free instance is never charged.
- The $25 lasts if testing stays modest: about 280 call minutes in total, for your tests, the demo video and the judges.
- The code must be redeemed by Jan 25, 2027, 5 PM PT, the same moment entries close. The rules don't say whether credit left in the account keeps working after that, so judges' calls up to Feb 16 could be charged to your card if it doesn't.
- Koyeb's free server goes to sleep after an hour with no calls and wakes in 1 to 5 seconds, inside the 15 seconds Twilio waits. The caller just hears a short pause before the welcome.

### Why the trial account can't be used
Twilio's free trial blocks Conversation Relay and Media Streams, the voice features the hackathon requires, and a trial number only accepts calls from up to five numbers you verify, so judges couldn't call it.

### If you'd rather not use Koyeb
Render's always-on plan costs $7 a month (`render.yaml` is included). Render's free plan sleeps after 15 quiet minutes and takes about a minute to wake, longer than Twilio waits, so the first call after a quiet spell fails.

## Order of steps

### 1. Request the $25 credit code (done)
- Sent on Dec 19, 2026; Devpost's ID check passed on Dec 22, and the code should arrive by email from credits@devpost.com in about 3 business days. Check spam too.
- On a trial account the code comes by email; on an already upgraded account Devpost adds the credit for you.
- For anyone else: the request form is linked on the hackathon's FAQ page (https://twilio.devpost.com/details/faqs), one per entrant, last day Jan 22, 2027, 12:00 PM PT, and no codes go out from Dec 23 to Jan 4.

### 2. Get the hotline code into the repo's main branch
Merge the pull request that adds the hotline (the GitHub app or website on a phone can do this).
Without a pull request: unzip `yojana-saathi-with-phone-hotline.zip` over your copy of the repo and push,
or run `git am phone-hotline.patch` in a clone and push. The server deploys from GitHub, so this comes before step 5.
Merging changes nothing on the Vercel website: the hotline only runs where the Dockerfile runs.

### 3. Upgrade Twilio with the code
- In the Twilio Console, use the **Upgrade** button and enter the promo code when asked. Twilio asks for card details here.
- Then open Billing and make sure auto-recharge is off.
- If your account is already upgraded, choose that option on the request form and give your Account SID instead; Twilio adds the credit for you.

### 4. Buy a US local number with Voice
- Console: Phone Numbers, Manage, **Buy a number**. Country: United States. Tick **Voice**. $1.15 a month, taken from the credit.
- Why the US: Twilio's Indian numbers are toll-free numbers that can only be dialled from inside India, and Twilio asks for an address outside India to buy one. Judges outside India could not call it.
- Calling a US number from an Indian mobile is an international call on your phone plan.

### 5. Put the server on Koyeb (free)
- Sign up at Koyeb (GitHub sign-in works), choose **Create Web Service**, then **GitHub**, and pick the Yojana-Saathi repo.
- Builder: **Dockerfile** (the repo has one). Instance: **Free**. Region: Washington, D.C. or Frankfurt.
- Exposed port: leave the default **8000**; Koyeb tells the server which port to use.
- Environment variable: `TWILIO_AUTH_TOKEN`, pasted from the Twilio Console's Account Info box. Mark it as a secret.
- Koyeb gives the server its own address and the hotline picks it up by itself. After the deploy, open `https://YOUR-APP.koyeb.app/voice/health`; it should list the languages.

### 5b. Optional: let Claude answer callers
With Claude, callers can speak freely after picking a language instead of answering fixed questions. Claude only names schemes that the app's own matcher finds.
- Get an API key in the Claude Console (platform.claude.com): sign in, add billing, then API Keys, **Create Key**. This is your account, and calls to Claude are billed to it by usage, separately from Twilio.
- My rough estimate is 20 to 30 cents of Claude usage for a three-minute call (model `claude-opus-5-6`, low effort). Set a monthly spend limit in the Console to cap it.
- The model needs the Anthropic account's standard 30-day data retention, which is the default.
- In Koyeb, add a second environment variable `ANTHROPIC_API_KEY`, marked as a secret, and redeploy. `/voice/health` then shows `"claude":"claude-opus-5-6"`.
- If the key is missing, wrong or out of credit, calls still work: the hotline falls back to the fixed questions. The API's server-side fallback is on, so if the model declines a request another Claude model answers instead.

### 6. Point the number at the server
- Console: Phone Numbers, Manage, Active numbers, your number, **Voice configuration**.
- "A call comes in": **Webhook**, `https://YOUR-APP.koyeb.app/voice`, **HTTP POST**. Save.

### 7. Test call
Call the number, pick Hindi or English, and answer the questions. In Koyeb's logs you see one line per call
(the last 6 characters of the call id and the schemes read out, no phone numbers). Keep test calls short to save the credit.

### 8. Keep it running until judging ends
The rules ask for the project to stay available, free to the judges, until Feb 16, 2027, 5:00 PM PT (Feb 17, 6:30 AM IST).
After that, release the number in Twilio and delete the Koyeb service.

## If something goes wrong
- Twilio says "an application error has occurred": open `/voice/health`; if it doesn't load, the server is down.
- The call connects and hangs up at once: the account is probably still on trial (no Conversation Relay).
- The server log shows "bad signature": the Auth Token on the server doesn't match the Twilio account that owns the number.
- The log shows "Claude turn failed": the Anthropic key is wrong or out of credit. Callers are moved to the fixed questions, so calls keep working.
