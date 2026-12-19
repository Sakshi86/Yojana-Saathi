# Putting the Yojana Saathi hotline on a live number

This is the checklist for giving the Twilio Voice AI Hackathon judges a real number to call.
Every step that signs up, upgrades or pays is done by you in your own accounts.
Prices were read from Twilio's and Render's pricing pages on December 19, 2026 and are in US dollars.

## What it costs

| Item | Price | For the hackathon |
| --- | --- | --- |
| Conversation Relay (speech in and out) | $0.07 a minute | needed for every call |
| Incoming call to a US local number | $0.0085 a minute | needed for every call |
| US local phone number | $1.15 a month | about 2 months, to Feb 16 |
| Render always-on server (0.5 CPU, 512 MB) | $7 a month | about 2 months, to Feb 16 |
| Hackathon credit code | minus $25 | covers about 300 call minutes, expires Jan 25, 2027 |

A call costs about 8 cents a minute. With the $25 code covering testing, expect roughly $16 to $20 of your own money:
about $14 for the server, about $2.30 for the number, and a few dollars for judges' calls after the code expires.

## Order of steps

### 1. Request the $25 credit code (do this first)
- You must be registered for the hackathon on Devpost (free).
- The request form is linked on the hackathon's FAQ page: https://twilio.devpost.com/details/faqs
- One request per entrant, first come first served, allow 3 business days.
- Twilio does not send codes from Dec 23 to Jan 4, so ask before Dec 23. Last day to ask is Jan 22, 2027, 12:00 PM PT.
- Answer the questions in full; the FAQ says short or off-topic answers may be declined.

### 2. Upload the hotline code to GitHub
Either unzip `yojana-saathi-with-phone-hotline.zip` over your copy of the repo and push,
or, in your clone, run `git am phone-hotline.patch` and push. Render deploys from GitHub, so this comes before step 5.

### 3. Get a paid Twilio account
- Free trials do not include Conversation Relay, so the hotline cannot run on a trial account.
- In the Twilio Console, open Billing, choose **Redeem promo code** and enter the code.
- Then use the **Upgrade** button (top of the Console). Twilio may ask for a card and a first top-up; the page shows the amount.
- If your account is already upgraded, choose that option on the request form and give your Account SID instead; Twilio adds the credit for you.

### 4. Buy a US local number with Voice
- Console: Phone Numbers, Manage, **Buy a number**. Country: United States. Tick **Voice**. $1.15 a month.
- Why the US: Twilio's Indian numbers are toll-free numbers that can only be dialled from inside India, and Twilio asks for an address outside India to buy one. Judges outside India could not call it.
- Calling a US number from an Indian mobile is an international call on your phone plan.

### 5. Put the server on Render
- Sign in to Render with GitHub, choose **New**, then **Blueprint**, and pick the Yojana-Saathi repo. It reads `render.yaml` (always-on plan, $7 a month).
- When asked for `TWILIO_AUTH_TOKEN`, paste the Auth Token from the Twilio Console's Account Info box. Keep it secret.
- Render sets the public address itself. After the deploy, open `https://YOUR-SERVICE.onrender.com/voice/health`; it should list the languages.

### 6. Point the number at the server
- Console: Phone Numbers, Manage, Active numbers, your number, **Voice configuration**.
- "A call comes in": **Webhook**, `https://YOUR-SERVICE.onrender.com/voice`, **HTTP POST**. Save.

### 7. Test call
Call the number, pick Hindi or English, and answer the questions. In Render's Logs you see one line per call
(last 6 characters of the call id and the schemes read out, no phone numbers).

### 8. Keep it running until judging ends
The rules ask for the project to stay available, free to the judges, until Feb 16, 2027, 5:00 PM PT (Feb 17, 6:30 AM IST).
After that you can suspend the Render service and release the number to stop the charges.

## If something goes wrong
- Twilio says "an application error has occurred": open `/voice/health`; if it doesn't load, the server is down or asleep.
- The call connects and hangs up at once: the account is probably still on trial (no Conversation Relay).
- Render log shows "bad signature": the Auth Token in Render doesn't match the Twilio account that owns the number.
