export type OfficialGovSource = {
  id: "biharbhumi" | "enibandhan" | "survey" | "rera";
  url: string;
  topic: { en: string; hi: string };
  label: { en: string; hi: string };
};

export const GOVERNMENT_DISCLAIMER = {
  title: {
    en: "MalikSe is a private marketplace and does not represent any government.",
    hi: "MalikSe एक निजी प्रॉपर्टी बाज़ार है। हम किसी सरकार का प्रतिनिधित्व नहीं करते।",
  },
  body: {
    en: "AgHomesIndia operates MalikSe independently of the Bihar and Indian governments. Our team reviews listings internally. We do not issue official records or certify ownership.",
    hi: "AgHomesIndia का MalikSe बिहार सरकार और भारत सरकार से स्वतंत्र है। हमारी टीम लिस्टिंग की आंतरिक समीक्षा करती है। हम सरकारी अभिलेख जारी नहीं करते और मालिकाना हक़ प्रमाणित नहीं करते।",
  },
  estimatesNote: {
    en: "Area conversions and budgets are estimates. Check the local unit size and original records independently.",
    hi: "क्षेत्रफल और बजट के परिणाम अनुमान हैं। स्थानीय माप और मूल अभिलेखों की अलग से जाँच करें।",
  },
} as const;

export const OFFICIAL_GOV_SOURCES: OfficialGovSource[] = [
  {
    id: "biharbhumi",
    url: "https://land.bihar.gov.in/landbihar/Default.aspx",
    topic: { en: "Land records", hi: "भूमि अभिलेख" },
    label: {
      en: "Bihar Land-Record Services — Dept. of Revenue & Land Reforms (Khata, Khesra, Jamabandi, LPC & Mutation)",
      hi: "बिहार भूमि अभिलेख सेवाएं — राजस्व एवं भूमि सुधार विभाग (खाता, खेसरा, जमाबंदी, LPC व दाखिल-खारिज)",
    },
  },
  {
    id: "enibandhan",
    url: "https://enibandhan.bihar.gov.in/",
    topic: { en: "Registration", hi: "निबंधन" },
    label: {
      en: "Bihar eNibandhan · Registration, certified copies and encumbrance certificates",
      hi: "बिहार ई-निबंधन · रजिस्ट्री, प्रमाणित प्रतियाँ और भार प्रमाण पत्र",
    },
  },
  {
    id: "rera",
    url: "https://rera.bihar.gov.in/",
    topic: { en: "Bihar RERA", hi: "बिहार रेरा" },
    label: {
      en: "Bihar RERA — Real Estate Project & Agent Registration Checks",
      hi: "बिहार रेरा — प्रोजेक्ट और एजेंट पंजीकरण जांच पोर्टल",
    },
  },
  {
    id: "survey",
    url: "https://surveyofindia.gov.in/",
    topic: { en: "Survey of India", hi: "भारतीय सर्वेक्षण" },
    label: {
      en: "Survey of India · General map reference",
      hi: "भारतीय सर्वेक्षण विभाग · सामान्य मानचित्र संदर्भ",
    },
  },
];
