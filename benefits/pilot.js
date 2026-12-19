// The pilot: one state, five schemes. Each scheme lists the fields its application asks for and where
// each value comes from. Field lists follow the public application forms in broad terms; confirm the exact
// form with each department before a real pilot. Eligibility rules are read from data/schemes.js.
const { t } = require('./doc-types');

const PILOT_STATE = { id: 'uttar pradesh', label: t('Uttar Pradesh', 'उत्तर प्रदेश') };

// f(key, en, hi, opts): a form field filled from the profile key of the same name.
// opts.required (default true), opts.passbook (value is copied from the passbook at filing time and never stored).
const f = (key, en, hi, opts) => ({ key, label: t(en, hi), required: true, ...(opts || {}) });

const BANK = [
  f('bankName', 'Bank name', 'बैंक का नाम'),
  f('ifsc', 'IFSC code', 'आईएफ़एससी कोड'),
  f('account', 'Bank account number', 'बैंक खाता संख्या', { passbook: true }),
];
const AADHAAR4 = f('aadhaarLast4', 'Aadhaar (last 4 digits; the full number is checked by OTP on the portal)', 'आधार (आख़िरी 4 अंक; पूरा नंबर पोर्टल पर ओटीपी से जाँचा जाता है)');

const PILOT_SCHEMES = [
  {
    id: 'pm-kisan',
    submit: t('PM-KISAN portal (New Farmer Registration) through a CSC', 'पीएम-किसान पोर्टल (नया किसान पंजीकरण), सीएससी के ज़रिए'),
    fields: [
      f('name', 'Farmer name (as in Aadhaar)', 'किसान का नाम (आधार के अनुसार)'), f('gender', 'Gender', 'लिंग'), f('dob', 'Date of birth', 'जन्म तिथि'),
      f('cat', 'Category', 'वर्ग'), f('relative', "Father's or husband's name", 'पिता या पति का नाम'),
      f('address', 'Address', 'पता'), f('district', 'District', 'ज़िला'), f('pincode', 'PIN code', 'पिन कोड'), AADHAAR4,
      f('mobile', 'Mobile number', 'मोबाइल नंबर'), ...BANK,
      f('khataNo', 'Khata / Khatauni number', 'खाता / खतौनी संख्या'), f('landArea', 'Land area', 'ज़मीन का रकबा'),
    ],
    declarations: [t('Self-declaration on the PM-KISAN exclusions (income tax, government job, large pension), signed by the farmer.', 'पीएम-किसान की अपात्रता (आयकर, सरकारी नौकरी, बड़ी पेंशन) पर स्व-घोषणा, किसान खुद हस्ताक्षर करें।')],
  },
  {
    id: 'ignoaps',
    submit: t('UP old-age pension application (social welfare pension portal) or the block office', 'यूपी वृद्धावस्था पेंशन आवेदन (समाज कल्याण पेंशन पोर्टल) या ब्लॉक कार्यालय'),
    fields: [
      f('name', 'Applicant name', 'आवेदक का नाम'), f('dob', 'Date of birth', 'जन्म तिथि'), f('age', 'Age', 'आयु'), f('gender', 'Gender', 'लिंग'),
      f('relative', "Father's or husband's name", 'पिता या पति का नाम'), f('address', 'Address', 'पता'), f('district', 'District', 'ज़िला'),
      f('pincode', 'PIN code', 'पिन कोड'), AADHAAR4, f('incomeAnnual', 'Family income a year (₹)', 'परिवार की सालाना आय (₹)'),
      f('incomeCertNo', 'Income certificate number', 'आय प्रमाण पत्र संख्या'),
      f('rationCardNo', 'Ration card number', 'राशन कार्ड संख्या'), f('rationScheme', 'Ration card type', 'राशन कार्ड का प्रकार'),
      f('mobile', 'Mobile number', 'मोबाइल नंबर'), ...BANK,
    ],
    declarations: [t('The applicant confirms they get no other government pension, and signs the form.', 'आवेदक पुष्टि करें कि उन्हें कोई दूसरी सरकारी पेंशन नहीं मिलती, और फ़ॉर्म पर हस्ताक्षर करें।')],
  },
  {
    id: 'postmatric',
    submit: t('UP scholarship portal (Post-Matric), then the college verifies it', 'यूपी छात्रवृत्ति पोर्टल (पोस्ट-मैट्रिक), फिर कॉलेज सत्यापन करता है'),
    fields: [
      f('name', 'Student name', 'छात्र/छात्रा का नाम'), f('dob', 'Date of birth', 'जन्म तिथि'), f('gender', 'Gender', 'लिंग'),
      f('cat', 'Category (caste certificate needed)', 'वर्ग (जाति प्रमाण पत्र ज़रूरी)'), f('casteCertNo', 'Caste certificate number', 'जाति प्रमाण पत्र संख्या'),
      f('relative', "Father's or husband's name", 'पिता या पति का नाम'), f('address', 'Address', 'पता'), f('district', 'District', 'ज़िला'),
      f('incomeAnnual', 'Family income a year (₹)', 'परिवार की सालाना आय (₹)'), f('incomeCertNo', 'Income certificate number', 'आय प्रमाण पत्र संख्या'),
      f('domicileCertNo', 'Domicile certificate number', 'निवास प्रमाण पत्र संख्या'), f('lastExam', 'Last exam passed', 'पिछली परीक्षा'),
      f('course', 'Course now studying', 'अभी का कोर्स'), f('institution', 'College or institute', 'कॉलेज या संस्थान'), f('courseYear', 'Year of course', 'कोर्स का वर्ष'),
      f('mobile', 'Mobile number', 'मोबाइल नंबर'), ...BANK,
    ],
    declarations: [t('The student signs the scholarship declaration; the college then verifies the application online.', 'छात्र/छात्रा छात्रवृत्ति घोषणा पर हस्ताक्षर करें; फिर कॉलेज ऑनलाइन सत्यापन करता है।')],
  },
  {
    id: 'ujjwala',
    submit: t('Nearest LPG distributor, or the PMUY portal', 'नज़दीकी गैस एजेंसी, या पीएमयूवाई पोर्टल'),
    fields: [
      f('name', 'Applicant name (a woman of the household)', 'आवेदिका का नाम (घर की महिला)'), f('dob', 'Date of birth', 'जन्म तिथि'), f('gender', 'Gender', 'लिंग'),
      f('address', 'Address', 'पता'), f('district', 'District', 'ज़िला'), f('pincode', 'PIN code', 'पिन कोड'), AADHAAR4,
      f('rationCardNo', 'Ration card number', 'राशन कार्ड संख्या'), f('rationScheme', 'Ration card type', 'राशन कार्ड का प्रकार'),
      f('members', 'Household members (from the ration card)', 'परिवार के सदस्य (राशन कार्ड से)'),
      f('mobile', 'Mobile number', 'मोबाइल नंबर'), ...BANK,
    ],
    declarations: [t('The woman applicant declares at the gas agency that no one in the household has an LPG connection. Aadhaar of the adult members is checked there.', 'आवेदिका गैस एजेंसी पर घोषणा करें कि घर में किसी के पास गैस कनेक्शन नहीं है। वहीं बालिग सदस्यों का आधार जाँचा जाता है।')],
  },
  {
    id: 'kanya-sumangala',
    submit: t('Kanya Sumangala portal, through the block or a CSC', 'कन्या सुमंगला पोर्टल, ब्लॉक या सीएससी के ज़रिए'),
    fields: [
      f('childName', "Daughter's name", 'बेटी का नाम'), f('childDob', "Daughter's date of birth", 'बेटी की जन्म तिथि'), f('childRegNo', 'Birth registration number', 'जन्म पंजीकरण संख्या'),
      f('mother', "Mother's name", 'माँ का नाम'), f('father', "Father's name", 'पिता का नाम'), f('name', 'Applicant (parent) name', 'आवेदक (माता-पिता) का नाम'),
      f('address', 'Address', 'पता'), f('district', 'District', 'ज़िला'), f('incomeAnnual', 'Family income a year (₹)', 'परिवार की सालाना आय (₹)'),
      f('incomeCertNo', 'Income certificate number', 'आय प्रमाण पत्र संख्या'), f('rationCardNo', 'Ration card number', 'राशन कार्ड संख्या'),
      f('children', 'Children under 18 (from the ration card)', '18 साल से छोटे बच्चे (राशन कार्ड से)'),
      f('mobile', 'Mobile number', 'मोबाइल नंबर'), ...BANK,
    ],
    declarations: [t('The parent declares the number of children in the family and signs the form.', 'माता-पिता परिवार में बच्चों की संख्या की घोषणा करें और फ़ॉर्म पर हस्ताक्षर करें।')],
  },
];

module.exports = { PILOT_STATE, PILOT_SCHEMES };
