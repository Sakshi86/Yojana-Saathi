// Placeholder for the real DigiLocker provider. It is NOT wired up yet: no credentials exist, and
// direct access needs a registered company approved as a DigiLocker Requester (or a reseller such as
// Cashfree, Decentro or Setu). It exists so the shape is clear and the swap is a one-file change.
//
// How the real one should work (same methods as providers/sample.js):
//   signIn: 'redirect'  - the citizen signs in on DigiLocker's own page (their mobile + OTP there) and
//                         ticks which documents to share; DigiLocker redirects back with a code.
//   authorizeUrl({ state, docs, redirectUri }) -> URL of DigiLocker's consent page
//   exchangeCode(code) -> { accessToken }       (kept only inside the encrypted grant token, never stored)
//   listDocuments(session) -> types issued to the citizen
//   fetchDocument(session, type) -> { type, uri, fields } parsed from the issuer's XML/JSON
// Settings it will read: DIGILOCKER_CLIENT_ID, DIGILOCKER_CLIENT_SECRET, DIGILOCKER_REDIRECT_URI,
// plus CONSENT_SECRET for the tokens. Documents must not be stored beyond the transaction.
const notReady = async () => {
  const e = new Error('The DigiLocker provider is not set up yet. Unset DOC_PROVIDER to use the sample records.');
  e.status = 501; throw e;
};

module.exports = {
  name: 'DigiLocker',
  isSample: false,
  signIn: 'redirect',
  sampleAccounts: () => [],
  authorizeUrl: notReady,
  exchangeCode: notReady,
  sendOtp: notReady,
  verifyOtp: notReady,
  listDocuments: notReady,
  fetchDocument: notReady,
};
