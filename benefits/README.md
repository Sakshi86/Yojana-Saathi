# Document fetch and pre-filled application packs

This folder adds a benefits-access flow to Yojana Saathi for NGO and CSC workers ("operators"):

1. The operator picks which government records to ask for and hands the family a consent screen.
2. The family sees who is asking and why, chooses what to share, and confirms with a one-time code on their own mobile.
3. The app fetches the shared records and builds a pre-filled application pack for five Uttar Pradesh schemes:
   PM-KISAN, old-age pension (IGNOAPS), post-matric scholarship, PM Ujjwala and Kanya Sumangala.
4. The operator adds what the records don't hold (mobile, work, bank name and IFSC, gas connection, course),
   sees which fields came from a government record, prints the pack, files it on the portal by hand, and
   notes the application number and a date to check its status.
5. When the family is handed over, the operator deletes their details. Only the first name, district,
   scheme results and filing dates stay, for follow-up.

Pages: `/operator.html` (operator view) and `/consent.html` (the family's consent screen).
API: `/api/benefits/{meta,consent-start,consent-request,consent-signin,consent-approve,fetch,pack}`, served on Vercel by one function, `api/benefits/[action].js`.

## What is real and what is a sample

| Part | State |
| --- | --- |
| Consent screen, purpose text, choose-what-to-share, deny | Real flow, shaped like DigiLocker's consent step |
| Records (Aadhaar, ration card, income, caste, domicile, land, marksheet, birth certificate) | **Sample records** of three made-up people. Every screen and the printout say so. |
| One-time code | **Sample**: the code is shown on screen (`123456`). A real provider sends it by SMS. |
| Eligibility and pack building | Real, using the scheme rules already in `data/schemes.js` |
| Form field lists, declarations and where to file | Drafted from public scheme pages; **confirm with each department** before use |
| Filing on a government portal | **Never done by the app.** The operator files by hand. |

Sample people (sign in on the consent screen):

- Kamla Devi, 9000000001: widow, 65, Barabanki. Old-age pension and Ujjwala come out ready once the family details are filled.
- Ramesh Pal, 9000000002: farmer with land, Sitapur, has a young daughter. PM-KISAN and Kanya Sumangala.
- Pooja Kumari, 9000000003: SC student, 19, Varanasi. Post-matric scholarship once the course is filled.

## How it fits together

- `providers/` holds the record providers behind one interface (`sendOtp`, `verifyOtp`, `listDocuments`,
  `fetchDocument`). `sample.js` is used by default. `digilocker.js` is a stub that returns "not set up yet";
  set `DOC_PROVIDER=digilocker` once it is written.
- `token.js` seals the consent request and the grant as short-lived AES-256-GCM tokens, so the server keeps
  no database and works on Vercel. A request lasts 15 minutes and a grant 30 minutes.
- `profile.js` turns fetched records plus what the family says into one profile, remembering where each
  value came from. `pack.js` checks eligibility and builds each pack. `pilot.js` lists the pilot state,
  schemes, form fields and declarations.
- `api.js` is the HTTP layer. Each fetch writes one `[benefits-audit]` log line with the consent id, the
  operator's organisation and the record types, never the contents.

## Privacy choices

- Records are fetched fresh for each pack with the grant and are not stored on the server.
- Case data lives only in the operator's browser storage and is deleted on "Handed over" or after 24 hours.
- Only the last four digits of Aadhaar are used. The bank account number is never asked for or stored;
  the pack says "copy from passbook".
- Signatures and declarations are listed for the family to complete themselves.

## Plugging in DigiLocker

1. Register as a DigiLocker Requester (needs a registered company) or use an authorised partner's API.
2. Fill in `providers/digilocker.js`: `authorizeUrl` for the consent redirect, `exchangeCode` for the
   token, then `listDocuments` and `fetchDocument` mapped to the doc types in `doc-types.js`.
3. Set `DOC_PROVIDER=digilocker`, `DIGILOCKER_CLIENT_ID`, `DIGILOCKER_CLIENT_SECRET`,
   `DIGILOCKER_REDIRECT_URI` and a `CONSENT_SECRET` of at least 16 characters.
4. With a real provider the consent happens on DigiLocker's own pages on the citizen's phone, so the
   same-device hand-over in this demo goes away.

## Known limits

- The consent screen opens on the operator's device in this demo; the family hands it back.
- Field lists are broad and need checking against each scheme's current form.
- Reminders for status checks show on the operator's dashboard only; nothing is sent.

Run the tests with `node benefits/test.js` (they also run as part of `node test.js`).
