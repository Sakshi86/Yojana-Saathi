// The government records the app can ask a family to share, shaped after what DigiLocker holds.
// `docsId` links each one to the document list in data/schemes.js, so a scheme's "documents needed" can be ticked off.
const t = (en, hi) => ({ en, hi });

const DOC_TYPES = {
  aadhaar: { label: t('Aadhaar', 'आधार'), issuer: t('UIDAI', 'यूआईडीएआई'), docsId: ['aadhaar', 'age', 'resid'] },
  ration: { label: t('Ration card', 'राशन कार्ड'), issuer: t('Food and Civil Supplies Department', 'खाद्य एवं रसद विभाग'), docsId: ['ration'] },
  income: { label: t('Income certificate', 'आय प्रमाण पत्र'), issuer: t('Tehsildar (e-District)', 'तहसीलदार (ई-डिस्ट्रिक्ट)'), docsId: ['income'] },
  caste: { label: t('Caste certificate', 'जाति प्रमाण पत्र'), issuer: t('Tehsildar (e-District)', 'तहसीलदार (ई-डिस्ट्रिक्ट)'), docsId: ['caste'] },
  domicile: { label: t('Domicile certificate', 'निवास प्रमाण पत्र'), issuer: t('Tehsildar (e-District)', 'तहसीलदार (ई-डिस्ट्रिक्ट)'), docsId: ['resid'] },
  land: { label: t('Land record (Khatauni)', 'भूलेख (खतौनी)'), issuer: t('Revenue Department', 'राजस्व विभाग'), docsId: ['land'] },
  marksheet: { label: t('Class 12 marksheet', 'कक्षा 12 की अंकतालिका'), issuer: t('School board', 'शिक्षा बोर्ड'), docsId: ['school'] },
  birth: { label: t("Child's birth certificate", 'बच्चे का जन्म प्रमाण पत्र'), issuer: t('Civil Registration System', 'जन्म-मृत्यु पंजीकरण'), docsId: ['birth', 'age'] },
};

const DOC_IDS = Object.keys(DOC_TYPES);

module.exports = { DOC_TYPES, DOC_IDS, t };
