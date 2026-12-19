// SAMPLE document provider. Every person and record here is made up for the demo.
// It behaves like a DigiLocker consent flow (sign in with the citizen's mobile and a one-time code,
// list the citizen's issued documents, fetch the ones they allowed), so the rest of the app is written
// against the same interface a real provider will use (see providers/index.js and providers/digilocker.js).
const DEMO_OTP = '123456';

const PEOPLE = {
  'sample-kamla': {
    mobile: '9000000001',
    note: 'Widow, 65, Barabanki. Old-age pension and Ujjwala.',
    docs: {
      aadhaar: { name: 'Kamla Devi', dob: '1961-03-15', gender: 'F', last4: '4821',
        address: { line: 'House 12, Purwa Tola', village: 'Ramnagar', district: 'Barabanki', state: 'Uttar Pradesh', pincode: '225401' } },
      ration: { cardNo: 'SAMPLE-RC-0912', scheme: 'AAY', head: 'Kamla Devi',
        members: [{ name: 'Kamla Devi', relation: 'self', age: 65 }, { name: 'Late Shiv Prasad', relation: 'husband (deceased)', age: null }, { name: 'Raju', relation: 'son', age: 34 }] },
      income: { certNo: 'SAMPLE-INC-77310', annualIncome: 46000, issuedOn: '2026-06-02', validTill: '2027-06-01' },
      caste: { certNo: 'SAMPLE-CST-11820', category: 'OBC', issuedOn: '2019-01-11' },
      domicile: { certNo: 'SAMPLE-DOM-55102', since: '1980', issuedOn: '2024-04-18' },
    },
  },
  'sample-ramesh': {
    mobile: '9000000002',
    note: 'Small farmer, 38, Sitapur, with a daughter born in 2022. PM-KISAN and Kanya Sumangala.',
    docs: {
      aadhaar: { name: 'Ramesh Pal', dob: '1988-07-02', gender: 'M', last4: '3307',
        address: { line: 'Ward 3', village: 'Khairabad', district: 'Sitapur', state: 'Uttar Pradesh', pincode: '261131' } },
      ration: { cardNo: 'SAMPLE-RC-4417', scheme: 'PHH', head: 'Geeta Pal',
        members: [{ name: 'Geeta Pal', relation: 'wife', age: 33 }, { name: 'Ramesh Pal', relation: 'self', age: 38 }, { name: 'Anjali Pal', relation: 'daughter', age: 4 }, { name: 'Ram Kishore Pal', relation: 'father', age: 67 }] },
      income: { certNo: 'SAMPLE-INC-80455', annualIncome: 92000, issuedOn: '2026-03-21', validTill: '2027-03-20' },
      land: { khataNo: 'SAMPLE-KH-00271', village: 'Khairabad', areaHectare: 0.81, share: 'Sole owner', updatedOn: '2026-02-09' },
      birth: { childName: 'Anjali Pal', dob: '2022-09-10', gender: 'F', regNo: 'SAMPLE-BR-2022-1189', mother: 'Geeta Pal', father: 'Ramesh Pal' },
    },
  },
  'sample-pooja': {
    mobile: '9000000003',
    note: 'SC student, 19, Varanasi, in first-year BA. Post-Matric Scholarship.',
    docs: {
      aadhaar: { name: 'Pooja Kumari', dob: '2007-01-20', gender: 'F', last4: '9154',
        address: { line: 'Lane 4, Shivpur', village: 'Shivpur', district: 'Varanasi', state: 'Uttar Pradesh', pincode: '221003' } },
      ration: { cardNo: 'SAMPLE-RC-6630', scheme: 'PHH', head: 'Sarita Devi',
        members: [{ name: 'Sarita Devi', relation: 'mother', age: 44 }, { name: 'Mohan Lal', relation: 'father', age: 48 }, { name: 'Pooja Kumari', relation: 'self', age: 19 }] },
      income: { certNo: 'SAMPLE-INC-90021', annualIncome: 150000, issuedOn: '2026-07-14', validTill: '2027-07-13' },
      caste: { certNo: 'SAMPLE-CST-40877', category: 'SC', issuedOn: '2021-08-30' },
      domicile: { certNo: 'SAMPLE-DOM-31254', since: '2007', issuedOn: '2025-05-07' },
      marksheet: { board: 'UP Board (sample)', year: 2025, rollNo: 'SAMPLE-2511870', percentage: 78.4, className: '12' },
    },
  },
};

const findByMobile = (mobile) => {
  const m = String(mobile || '').replace(/\D/g, '').slice(-10);
  return Object.keys(PEOPLE).find((id) => PEOPLE[id].mobile === m);
};
const mask = (m) => 'XXXXXX' + m.slice(-4);

module.exports = {
  name: 'Sample records (not DigiLocker)',
  isSample: true,
  signIn: 'otp', // the citizen signs in on the consent screen with their own mobile and a one-time code

  // Shown on the consent screen so a demo can be run without real accounts.
  sampleAccounts: () => Object.keys(PEOPLE).map((id) => ({ mobile: PEOPLE[id].mobile, name: PEOPLE[id].docs.aadhaar.name, note: PEOPLE[id].note })),

  // A real provider sends the code by SMS. The sample one always uses 123456 and says so.
  async sendOtp(mobile) {
    const id = findByMobile(mobile);
    if (!id) { const e = new Error('No sample account has this mobile number. Use one of the sample numbers shown.'); e.status = 404; throw e; }
    return { maskedMobile: mask(PEOPLE[id].mobile), demoOtp: DEMO_OTP };
  },

  // Returns an account reference that later calls use. Real providers return an access token here.
  async verifyOtp(mobile, otp) {
    const id = findByMobile(mobile);
    if (!id || String(otp || '').trim() !== DEMO_OTP) { const e = new Error('The code is not right. Please try again.'); e.status = 401; throw e; }
    return { account: id };
  },

  // Which document types this person has in their locker.
  async listDocuments(session) {
    const p = PEOPLE[session && session.account];
    return p ? Object.keys(p.docs) : [];
  },

  // One document's details, as the issuer published them.
  async fetchDocument(session, type) {
    const p = PEOPLE[session && session.account];
    if (!p || !p.docs[type]) return null;
    return { type, sample: true, uri: 'sample://' + session.account + '/' + type, fields: JSON.parse(JSON.stringify(p.docs[type])) };
  },
};
