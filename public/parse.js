// Turns spoken text into answers. Kept separate from app.js so it can be tested with `node test.js`.
// Works in the browser (window.Parse) and in Node (module.exports).
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports && typeof window === 'undefined';
  // In the browser, i18n.js (loaded first) declares STATES and TAG_WORDS as page-level constants.
  /* global STATES, TAG_WORDS */
  const D = isNode ? require('./i18n.js') : { STATES: STATES, TAG_WORDS: TAG_WORDS };
  const STATE_LIST = D.STATES, TAG_LIST = D.TAG_WORDS;

  // ---------- text helpers ----------
  const DEV_DIGITS = '०१२३४५६७८९';
  const OTHER_DIGITS = ['০১২৩৪৫৬৭৮৯', '૦૧૨૩૪૫૬૭૮૯', '౦౧౨౩౪౫౬౭౮౯', '೦೧೨೩೪೫೬೭೮೯', '௦௧௨௩௪௫௬௭௮௯']; // Bengali, Gujarati, Telugu, Kannada, Tamil
  const isAscii = (w) => /^[\x00-\x7f]+$/.test(w);
  const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // Lower case, Devanagari digits to 0-9, "80,000" to "80000", punctuation to spaces.
  function norm(t) {
    let s = String(t || '').toLowerCase();
    s = s.replace(/[०-९]/g, (d) => String(DEV_DIGITS.indexOf(d)));
    for (const set of OTHER_DIGITS) s = s.split('').map((c) => (set.includes(c) ? String(set.indexOf(c)) : c)).join('');
    s = s.replace(/(\d),(?=\d)/g, '$1');
    s = s.replace(/[₹]/g, ' ').replace(/[!?;:"()[\]{}।|,]/g, ' ').replace(/\.(?!\d)/g, ' ');
    return s.replace(/\s+/g, ' ').trim();
  }
  // Whole-word match for English/romanised words ("up" must not match "group").
  // Non-Latin words (Hindi, Tamil) are matched between spaces, because \b does not work for those scripts
  // ("कम" must not match "कमाई").
  function hasWord(s, w) {
    w = w.trim().toLowerCase();
    if (!isAscii(w)) return (' ' + s + ' ').includes(' ' + w + ' ');
    return new RegExp('(^|[^a-z0-9])' + esc(w) + '($|[^a-z0-9])').test(s);
  }
  // Word-start match, used for keywords so "children" matches "child" and "betiyon" matches "beti".
  function hasStart(s, w) {
    w = w.trim().toLowerCase();
    if (!isAscii(w)) return (' ' + s).includes(' ' + w);
    return new RegExp('(^|[^a-z0-9])' + esc(w)).test(s);
  }
  const anyWord = (s, list) => list.some((w) => hasWord(s, w));
  const anyStart = (s, list) => list.some((w) => hasStart(s, w));

  // Remove words the person said "no" to: "scholarship nahi", "vidhwa nahi hoon", "no loan", "not a farmer".
  const NEG_AFTER = '(?:nahi|nahin|nahee|नहीं|नही|नाही|இல்லை)';
  function stripNegations(s) {
    return s
      .replace(new RegExp('(\\S+)\\s+(?:chahiye\\s+)?' + NEG_AFTER + '(?=\\s|$)', 'g'), ' ')
      .replace(/(^|\s)(?:no|not|never|without|dont need|don't need|do not need)\s+(?:a\s+|an\s+|the\s+)?\S+/g, ' ')
      .replace(/\s+/g, ' ').trim();
  }

  // ---------- numbers ----------
  const EN_NUM = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  // Round Hindi tens, common when people say their age.
  const HI_TENS = { bees: 20, tees: 30, chalis: 40, chaalis: 40, pachas: 50, pachaas: 50, saath: 60, sath: 60, sattar: 70, assi: 80, nabbe: 90,
    'बीस': 20, 'तीस': 30, 'चालीस': 40, 'पचास': 50, 'साठ': 60, 'सत्तर': 70, 'अस्सी': 80, 'नब्बे': 90 };
  // Small numbers used with "lakh" / "hazaar" ("do lakh", "ढाई लाख").
  const SMALL = { ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, dedh: 1.5, dhai: 2.5, sava: 1.25,
    'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पांच': 5, 'पाँच': 5, 'डेढ़': 1.5, 'डेढ': 1.5, 'ढाई': 2.5 };

  // "forty five" -> "45", "one hundred" -> "100", "pachas" -> "50".
  function wordsToDigits(s) {
    const toks = s.split(' ');
    const out = [];
    for (let i = 0; i < toks.length; i++) {
      let w = toks[i];
      if (HI_TENS[w] !== undefined) { out.push(String(HI_TENS[w])); continue; }
      const parts = w.split('-');
      if (parts.every((p) => EN_NUM[p] !== undefined || p === 'hundred')) {
        let total = 0, cur = 0, j = i, used = false;
        while (j < toks.length) {
          const ps = toks[j].split('-');
          if (!ps.every((p) => EN_NUM[p] !== undefined || p === 'hundred' || (p === 'and' && used))) break;
          for (const p of ps) { if (p === 'hundred') cur = (cur || 1) * 100; else if (p !== 'and') cur += EN_NUM[p]; }
          used = true; j++;
        }
        total += cur; out.push(String(total)); i = j - 1; continue;
      }
      out.push(w);
    }
    return out.join(' ');
  }

  // ---------- parsers (spoken text -> value, or null) ----------
  function parseState(t) {
    const s = norm(t);
    const hit = STATE_LIST.find((st) => [st.en, st.hi, ...st.alt].some((w) => (isAscii(w) ? hasWord(s, w) : hasStart(s, w))));
    return hit ? hit.id : null;
  }

  function parseGender(t) {
    const s = norm(t);
    if (anyWord(s, ['woman', 'women', 'female', 'lady', 'mother', 'wife', 'widow', 'girl', 'mahila', 'aurat', 'ladki', 'stri', 'महिला', 'औरत', 'स्त्री', 'लड़की', 'मां', 'माँ', 'विधवा', 'பெண்', 'మహిళ', 'స్త్రీ', 'ఆడ', 'মহিলা', 'নারী', 'মেয়ে', 'મહિલા', 'સ્ત્રી', 'બહેન', 'ಮಹಿಳೆ', 'ಹೆಣ್ಣು'])) return 'F';
    if (anyWord(s, ['man', 'male', 'men', 'gents', 'husband', 'father', 'purush', 'aadmi', 'mard', 'पुरुष', 'आदमी', 'मर्द', 'ஆண்', 'పురుషుడు', 'మగ', 'পুরুষ', 'ছেলে', 'પુરુષ', 'ભાઈ', 'ಪುರುಷ', 'ಗಂಡು'])) return 'M';
    if (anyWord(s, ['other', 'transgender', 'kinnar', 'अन्य', 'किन्नर', 'மற்றவை'])) return 'O';
    return null;
  }

  // strict = true (used for the first, free answer): only take a number that is clearly an age,
  // e.g. "45 saal", "45 years", "age 45", "umar 45". Otherwise "2 children" or "5 lakh loan" would become the age.
  function parseAge(t, strict) {
    const s = wordsToDigits(norm(t));
    const AGE_AFTER = '(?:saal|sal|years?|yrs?|year old|varsh|baras|वर्ष|साल|बरस|வயது|సంవత్సరాల|ఏళ్ళు|ఏళ్లు|বছর|વર્ષ|વરસ|ವರ್ಷ|ವಯಸ್ಸು)';
    const AGE_BEFORE = '(?:age|umar|umr|umra|vay|उम्र|उमर|आयु|वय|வயது|వయసు|বয়স|ઉંમર|ವಯಸ್ಸು)';
    let m = s.match(new RegExp('(\\d{1,3})\\s*' + AGE_AFTER)) || s.match(new RegExp(AGE_BEFORE + '\\s*(?:is|hai|है|मेरी|meri)?\\s*(\\d{1,3})'))
      || s.match(/(?:^| )(?:i am|i'm|im|main|मैं)\s+(\d{1,3})(?!\d)(?!\s*(?:lakh|lac|thousand|hazaar|rupees|children|kids|bachche|लाख|हज़ार|बच्चे))/);
    if (!m && !strict) {
      // Age question: take the first number that is not money or a count ("2 lakh", "3 children").
      const re = /(\d{1,3})(?!\d)(\s+\S+)?/g; let x;
      while ((x = re.exec(s))) {
        const next = (x[2] || '').trim();
        if (/^(lakh|lac|lakhs|hazaar|hazar|thousand|rupees?|rs|बच्चे|लाख|हज़ार|हजार|children|kids|bachche|bachhe|acre|bigha)/.test(next)) continue;
        m = x; break;
      }
    }
    if (!m) return null;
    const n = parseInt(m[1], 10);
    return n >= 1 && n <= 110 ? n : null;
  }

  // Income -> lower end of the range the person is in: 0 (under 1 lakh), 100000 (1 to 3 lakh), 300000 (over 3 lakh).
  function amounts(s) {
    const UNIT = '(lakh|lakhs|lac|lacs|लाख|లక్షల|లక్ష|লাখ|লক্ষ|લાખ|ಲಕ್ಷ|thousand|hazaar|hazar|hajar|हज़ार|हजार|k)';
    const smallWords = Object.keys(SMALL).map(esc).join('|');
    const re = new RegExp('(?<![a-z0-9])(\\d+(?:\\.\\d+)?|' + smallWords + ')(?![a-z0-9])\\s*' + UNIT + '?(?![a-z0-9])', 'g');
    const raw = []; let m;
    while ((m = re.exec(s))) {
      const word = m[1];
      const n = SMALL[word] !== undefined ? SMALL[word] : parseFloat(word);
      if (!isNaN(n)) raw.push({ n, unit: m[2] || null, small: SMALL[word] !== undefined });
    }
    // "ek se teen lakh", "1 to 3 lakh": a bare small number takes the unit said after it.
    for (let i = raw.length - 2; i >= 0; i--) if (!raw[i].unit && raw[i].n <= 20 && raw[i + 1].unit) raw[i].unit = raw[i + 1].unit;
    const out = [];
    for (const r of raw) {
      if (r.small && !r.unit) continue; // "do" on its own is not a number
      let n = r.n;
      if (r.unit && /lakh|lac|लाख|లక్ష|লাখ|লক্ষ|લાખ|ಲಕ್ಷ/.test(r.unit)) n *= 100000;
      else if (r.unit) n *= 1000;
      else if (n <= 20) n *= 100000; // "2", "1.5" said in answer to an income question means lakh
      out.push(n);
    }
    return out;
  }
  const bucket = (n) => (n < 100000 ? 0 : n <= 300000 ? 100000 : 300000);
  function parseIncome(t) {
    const s = wordsToDigits(norm(t));
    const nums = amounts(s);
    const less = anyWord(s, ['less', 'under', 'below', 'upto', 'up to', 'kam', 'tak', 'कम', 'तक', 'नीचे', 'తక్కువ', 'কম', 'ઓછું', 'ઓછી', 'ಕಡಿಮೆ']);
    const more = anyWord(s, ['more', 'above', 'over', 'zyada', 'jyada', 'jada', 'adhik', 'ज़्यादा', 'ज्यादा', 'अधिक', 'ऊपर', 'ఎక్కువ', 'বেশি', 'વધુ', 'વધારે', 'ಹೆಚ್ಚು']);
    const range = nums.length >= 2 && (/(^| )(between|to|se|से|and)( |$)/.test(s) || /\d\s*-\s*\d/.test(s));
    if (/no income|kuch nahi|koi aamdani nahi|कोई आमदनी नहीं|nothing/.test(s)) return 0;
    if (range) return bucket(Math.min(...nums));
    if (nums.length) {
      const n = nums[0];
      if (less) return 0;
      if (more) return n >= 300000 ? 300000 : n >= 100000 ? 100000 : 0;
      return bucket(n);
    }
    if (less) return 0;
    if (more) return 300000;
    return null;
  }

  function parseOcc(t) {
    const s = norm(t);
    if (anyStart(s, ['farmer', 'farming', 'kisan', 'kheti', 'किसान', 'खेती', 'शेतकरी', 'விவசாய', 'రైతు', 'వ్యవసాయ', 'কৃষক', 'চাষ', 'ખેડૂત', 'ખેડુત', 'ખેતી', 'ರೈತ', 'ಕೃಷಿ'])) return 'farmer';
    if (anyStart(s, ['student', 'padhai', 'padh', 'vidyarthi', 'college', 'school', 'छात्र', 'विद्यार्थी', 'पढ़ाई', 'மாணவ', 'విద్యార్థి', 'చదువు', 'ছাত্র', 'વિદ્યાર્થી', 'ವಿದ್ಯಾರ್ಥಿ'])) return 'student';
    if (anyStart(s, ['labour', 'mazdoor', 'majdoor', 'daily wage', 'dihadi', 'driver', 'rickshaw', 'construction', 'factory', 'maid', 'helper', 'kaamwali', 'kaam wali', 'clean', 'safai', 'guard', 'watchman', 'mistri', 'mason', 'दिहाड़ी', 'मज़दूर', 'मजदूर', 'कामगार', 'ड्राइवर', 'रिक्शा', 'தொழிலாளி', 'కూలీ', 'কুলি', 'শ্রমিক', 'দিনমজুর', 'મજૂર', 'ಕೂಲಿ', 'ಕಾರ್ಮಿಕ'])) return 'labourer';
    if (anyWord(s, ['shop', 'shopkeeper', 'business', 'dukan', 'dukaan', 'vendor', 'thela', 'rehdi', 'vyapar', 'दुकान', 'व्यवसाय', 'व्यापार', 'ठेला', 'దుకాణం', 'వ్యాపార', 'দোকান', 'ব্যবসা', 'દુકાન', 'વ્યવસાય', 'ಅಂಗಡಿ', 'ವ್ಯಾಪಾರ', 'தொழில்'])) return 'business';
    if (anyWord(s, ['home', 'housewife', 'homemaker', 'ghar', 'gharelu', 'grihini', 'गृहिणी', 'घर', 'இல்லத்தரசி', 'గృహిణి', 'গৃহবধূ', 'গৃহিণী', 'ગૃહિણી', 'ಗೃಹಿಣಿ'])) return 'homemaker';
    if (anyWord(s, ['other', 'unemployed', 'berozgar', 'no work', 'nothing', 'koi nahi', 'kuch nahi', 'teacher', 'job', 'naukri', 'service', 'retired', 'अन्य', 'बेरोज़गार', 'बेरोजगार', 'नौकरी', 'कुछ नहीं'])) return 'other';
    return null;
  }

  // Speech engines write spoken letters in many ways ("S C", "s.c.", "essie", "एस सी", "एससी"), so each
  // category has a list of phrases plus a list of "squashed" forms (all spaces removed) for short answers.
  const CAT_WORDS = {
    SC: { words: ['ఎస్సీ', 'షెడ్యూల్డ్ కులం', 'এসসি', 'তফসিলি জাতি', 'એસસી', 'અનુસૂચિત જાતિ', 'ಎಸ್‌ಸಿ', 'ಪರಿಶಿಷ್ಟ ಜಾತಿ', 'sc', 's c', 'scheduled caste', 'scheduled castes', 'dalit', 'harijan', 'ess see', 'ess c', 'es c', 'es see', 'essie', 'अनुसूचित जाति', 'अनुसूचित जातियां', 'दलित', 'हरिजन', 'एस सी', 'एस सि', 'अनुसूचित जमाती', 'பட்டியல் இனம்', 'பட்டியலினம்', 'எஸ்சி', 'எஸ் சி'],
      squash: ['sc', 'esc', 'essie', 'essc', 'escee', 'एससी', 'एसएसी', 'एसी', 'எஸ்சி'] },
    ST: { words: ['ఎస్టీ', 'గిరిజన', 'এসটি', 'উপজাতি', 'আদিবাসী', 'એસટી', 'આદિવાસી', 'અનુસૂચિત જનજાતિ', 'ಎಸ್‌ಟಿ', 'ಪರಿಶಿಷ್ಟ ಪಂಗಡ', 'ಬುಡಕಟ್ಟು', 'st', 's t', 'scheduled tribe', 'scheduled tribes', 'tribal', 'tribe', 'adivasi', 'ess tee', 'ess t', 'es t', 'es tee', 'est', 'आदिवासी', 'अनुसूचित जनजाति', 'जनजाति', 'ट्राइबल', 'एस टी', 'एस टि', 'पारधी', 'பழங்குடி', 'பழங்குடியினர்', 'எஸ்டி', 'எஸ் டி'],
      squash: ['st', 'est', 'esti', 'esty', 'estee', 'एसटी', 'एसटि', 'எஸ்டி'] },
    OBC: { words: ['ఓబీసీ', 'వెనుకబడిన', 'ওবিসি', 'অনগ্রসর', 'ઓબીસી', 'પછાત', 'ಒಬಿಸಿ', 'ಹಿಂದುಳಿದ', 'obc', 'o b c', 'oh bee see', 'o be c', 'o bc', 'ob c', 'other backward', 'backward', 'backward class', 'ओबीसी', 'ओ बी सी', 'पिछड़ा', 'पिछडा', 'पिछड़ा वर्ग', 'अन्य पिछड़ा वर्ग', 'इतर मागास', 'मागासवर्गीय', 'பிற்படுத்தப்பட்ட', 'பிசி', 'எம்பிசி', 'ஓபிசி'],
      squash: ['obc', 'obcee', 'obsee', 'ओबीसी', 'ओबिसी', 'ஓபிசி'] },
    General: { words: ['జనరల్', 'ఓసీ', 'సాధారణ', 'জেনারেল', 'সাধারণ', 'જનરલ', 'સામાન્ય', 'ಜನರಲ್', 'ಸಾಮಾನ್ಯ', 'general', 'jenral', 'genral', 'janral', 'generel', 'jeneral', 'gen', 'general category', 'unreserved', 'open category', 'open', 'forward', 'upper caste', 'सामान्य', 'जनरल', 'जनरेल', 'जेनरल', 'जैनरल', 'अनारक्षित', 'खुला प्रवर्ग', 'खुला', 'ओपन', 'जनरल कैटेगरी', 'பொது', 'பொதுப் பிரிவு', 'ஜெனரல்', 'ஜெனரல் '],
      squash: ['general', 'janral', 'जनरल', 'ஜெனரல்'] },
    Minority: { words: ['మైనారిటీ', 'ముస్లిం', 'క్రైస్తవ', 'সংখ্যালঘু', 'মাইনরিটি', 'মুসলিম', 'લઘુમતી', 'મુસ્લિમ', 'ખ્રિસ્તી', 'ಅಲ್ಪಸಂಖ್ಯಾತ', 'ಮುಸ್ಲಿಂ', 'ಕ್ರಿಶ್ಚಿಯನ್', 'minority', 'minorities', 'minorty', 'minoriti', 'minorit', 'muslim', 'muslims', 'christian', 'sikh', 'buddhist', 'jain', 'parsi', 'zoroastrian', 'अल्पसंख्यक', 'अल्पसंख्याक', 'माइनॉरिटी', 'माइनोरिटी', 'मायनॉरिटी', 'मुस्लिम', 'मुसलमान', 'ईसाई', 'सिख', 'बौद्ध', 'जैन', 'पारसी', 'सिक्ख', 'ख्रिश्चन', 'சிறுபான்மை', 'சிறுபான்மையினர்', 'முஸ்லிம்', 'கிறிஸ்தவர்'],
      squash: ['minority', 'minorities', 'माइनॉरिटी', 'माइनोरिटी'] },
  };
  function parseCat(t) {
    const s = norm(t);
    if (/(pata nahi|pata nahin|don't know|dont know|not sure|पता नहीं|मालूम नहीं)/.test(s)) return 'skip';
    const squashed = s.replace(/\s+/g, '');
    for (const k of ['SC', 'ST', 'OBC', 'General', 'Minority']) {
      const c = CAT_WORDS[k];
      if (anyWord(s, c.words) || c.squash.includes(squashed)) return k;
    }
    // Fallback for words the engine splits or glues oddly: look inside short answers.
    if (squashed.length <= 24) {
      if (/(अल्पसंख्य|माइनॉर|माइनोर|minorit)/.test(squashed)) return 'Minority';
      if (/(जनरल|सामान्य|general)/.test(squashed)) return 'General';
      if (/(ओबीसी|obc|पिछड)/.test(squashed)) return 'OBC';
      if (/(जनजाति|आदिवासी|tribe|tribal|एसटी)/.test(squashed)) return 'ST';
      if (/(जाति|एससी|dalit|दलित)/.test(squashed)) return 'SC';
    }
    if (anyWord(s, ['skip', 'nahi', 'nahin', 'no', 'chhodo', 'chodo', 'छोड़ो', 'छोड़ें', 'छोड़', 'नहीं', 'वगळा', 'தவிர்'])) return 'skip';
    return null;
  }

  function parseYN(t) {
    const s = norm(t);
    if (anyWord(s, ['no', 'nahi', 'nahin', 'nope', 'galat', 'wrong', 'नहीं', 'नही', 'नाही', 'गलत', 'இல்லை', 'కాదు', 'లేదు', 'వద్దు', 'না', 'নয়', 'ভুল', 'ના', 'નહીં', 'ખોટું', 'ಇಲ್ಲ', 'ಅಲ್ಲ', 'ಬೇಡ'])) return false;
    if (anyWord(s, ['yes', 'yeah', 'yep', 'haan', 'han', 'ha', 'haanji', 'ji', 'ok', 'okay', 'sahi', 'right', 'correct', 'sure', 'bilkul', 'theek', 'thik', 'ho', 'hoy',
      'हाँ', 'हां', 'जी', 'सही', 'बिल्कुल', 'ठीक', 'होय', 'हो', 'ஆம்', 'சரி', 'అవును', 'ఔను', 'సరే', 'হ্যাঁ', 'হ্যা', 'ঠিক', 'હા', 'હાજી', 'બરાબર', 'સાચું', 'ಹೌದು', 'ಸರಿ'])) return true;
    return null;
  }

  function parseLang(t) {
    const s = norm(t);
    if (/hindi|हिन्दी|हिंदी|ஹிந்தி/.test(s)) return 'hi';
    if (/english|अंग्रेज़ी|अंग्रेजी|इंग्लिश|ஆங்கிலம்/.test(s)) return 'en';
    if (/marathi|मराठी|மராத்தி/.test(s)) return 'mr';
    if (/tamil|तमिल|தமிழ்/.test(s)) return 'ta';
    if (/telugu|तेलुगु|తెలుగు/.test(s)) return 'te';
    if (/bengali|bangla|बंगाली|বাংলা/.test(s)) return 'bn';
    if (/gujarati|गुजराती|ગુજરાતી/.test(s)) return 'gu';
    if (/kannada|कन्नड़|कन्नड|ಕನ್ನಡ/.test(s)) return 'kn';
    return null;
  }

  function parseCommand(t) {
    const s = norm(t);
    if (/(start again|start over|restart|shuru|naya|new search|फिर से शुरू|शुरू|पुन्हा सुरू|மீண்டும் தொடங்கு|మళ్లీ మొదలు|আবার শুরু|ફરી શરૂ|ಮತ್ತೆ ಪ್ರಾರಂಭ)/.test(s)) return 'restart';
    if (/(repeat|again|dobara|phir se|दोबारा|फिर से|पुन्हा|மீண்டும்|మళ్లీ|আবার|ફરી|ಮತ್ತೆ)/.test(s)) return 'repeat';
    if (/(slow|dheere|dhire|धीरे|हळू|மெதுவாக|నెమ్మదిగా|আস্তে|ધીમે|ನಿಧಾನ)/.test(s)) return 'slow';
    if (/(next|agla|agli|aage|अगला|अगली|आगे|पुढे|அடுத்து|తర్వాత|পরের|આગળ|ಮುಂದಿನ)/.test(s)) return 'next';
    if (/(apply|kaise|kahan|where|कैसे|कहाँ|आवेदन|अर्ज|விண்ணப்ப|ఎక్కడ|কোথায়|ક્યાં|ಎಲ್ಲಿ)/.test(s) || /how (do|can|to)/.test(s)) return 'apply';
    if (/(language|bhasha|भाषा|மொழி|భాష|ভাষা|ભાષા|ಭಾಷೆ)/.test(s)) return 'lang';
    if (/(^| )(stop|band|bas|बंद|बस|thank|thanks|dhanyavad|धन्यवाद|ఆపు|ధన్యవాదాలు|বন্ধ|ধন্যবাদ|બંધ|આભાર|ನಿಲ್ಲಿಸು|ಧನ್ಯವಾದ)( |$)/.test(s)) return 'stop';
    const yn = parseYN(t);
    return yn === true ? 'yes' : yn === false ? 'no' : null;
  }

  // The first answer is free speech, e.g. "Main Bihar se hoon, vidhwa hoon, 45 saal" (mixed languages).
  // schemes: the scheme list, used to spot scheme names the person said ("ration card", "ujjwala").
  function extractOpen(text, schemes) {
    const s = stripNegations(norm(text));
    const tags = Object.keys(TAG_LIST).filter((k) => anyStart(s, TAG_LIST[k]));
    if (tags.includes('girl') && !tags.includes('child')) tags.push('child');
    const hints = (schemes || []).filter((x) => (x.syn || []).some((w) => hasStart(s, w))).map((x) => x.id);
    const out = { tags, hints, state: parseState(s), age: parseAge(s, true) };
    if (tags.includes('widow') || tags.includes('pregnant') || anyWord(s, ['woman', 'female', 'mahila', 'aurat', 'महिला', 'औरत'])) out.gender = 'F';
    else if (anyWord(s, ['man', 'male', 'purush', 'aadmi', 'पुरुष', 'आदमी'])) out.gender = 'M';
    if (tags.includes('farmer')) out.occ = 'farmer';
    else if (tags.includes('student')) out.occ = 'student';
    else if (tags.includes('worker')) out.occ = 'labourer';
    else if (tags.includes('business')) out.occ = 'business';
    const any = tags.length || hints.length || out.state || out.age || out.gender;
    return any ? out : null;
  }

  const api = { norm, stripNegations, parseState, parseGender, parseAge, parseIncome, parseOcc, parseCat, parseYN, parseLang, parseCommand, extractOpen };
  if (isNode) module.exports = api; else root.Parse = api;
})(typeof window !== 'undefined' ? window : globalThis);
