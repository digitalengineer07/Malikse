export type OfficialGovSource = {
  id: "biharbhumi" | "enibandhan" | "survey" | "rera";
  url: string;
  shortUrl: string;
  label: { en: string; hi: string };
};

export const GOVERNMENT_DISCLAIMER = {
  title: {
    en: "Independent Private Platform — Not a Government Entity",
    hi: "निजी प्लेटफ़ॉर्म सूचना — सरकारी संस्था नहीं",
  },
  body: {
    en: "MalikSe (operated by AgHomesIndia) is an independent private real estate marketplace and does not represent any government entity. It is not affiliated with, endorsed, or authorized by the Government of Bihar, Government of India, or any government department.",
    hi: "MalikSe (AgHomesIndia द्वारा संचालित) एक स्वतंत्र निजी प्रॉपर्टी मार्केटप्लेस है और यह किसी भी सरकारी संस्था का प्रतिनिधित्व नहीं करता है (not a government entity)। यह बिहार सरकार, भारत सरकार या किसी सरकारी विभाग से संबद्ध या अधिकृत नहीं है।",
  },
  estimatesNote: {
    en: "Area unit conversions and market guides shown here are for general informational reference only. Always verify official land records, MVR rates, stamp duty, and registration details directly on official government portals.",
    hi: "यहाँ दिखाए गए क्षेत्रफल रूपांतरण और बाज़ार गाइड केवल सामान्य जानकारी के लिए हैं। कृपया आधिकारिक भूमि अभिलेख, MVR दरें, स्टांप शुल्क व निबंधन विवरण सीधे आधिकारिक सरकारी पोर्टल पर जांचें।",
  },
} as const;

export const OFFICIAL_GOV_SOURCES: OfficialGovSource[] = [
  {
    id: "biharbhumi",
    url: "https://land.bihar.gov.in/landbihar/Default.aspx",
    shortUrl: "land.bihar.gov.in/landbihar/Default.aspx",
    label: {
      en: "Bihar Land-Record Services — Dept. of Revenue & Land Reforms (Khata, Khesra, Jamabandi, LPC & Mutation)",
      hi: "बिहार भूमि अभिलेख सेवाएं — राजस्व एवं भूमि सुधार विभाग (खाता, खेसरा, जमाबंदी, LPC व दाखिल-खारिज)",
    },
  },
  {
    id: "enibandhan",
    url: "https://bhumijankari.bihar.gov.in/BiharPortal/Home.aspx",
    shortUrl: "bhumijankari.bihar.gov.in/BiharPortal/Home.aspx",
    label: {
      en: "BhumiJankari Bihar — Dept. of Registration (Registration Records, MVR Circle Rates & Stamp-Duty Calculator)",
      hi: "भूमि जानकारी बिहार — निबंधन विभाग (निबंधन अभिलेख, MVR सर्कल रेट एवं स्टांप शुल्क कैलकुलेटर)",
    },
  },
  {
    id: "rera",
    url: "https://rera.bihar.gov.in/",
    shortUrl: "rera.bihar.gov.in",
    label: {
      en: "Bihar RERA — Real Estate Project & Agent Registration Checks",
      hi: "बिहार रेरा — प्रोजेक्ट और एजेंट पंजीकरण जांच पोर्टल",
    },
  },
  {
    id: "survey",
    url: "https://surveyofindia.gov.in/",
    shortUrl: "surveyofindia.gov.in",
    label: {
      en: "Survey of India — Official Boundary & Mapping Reference",
      hi: "भारतीय सर्वेक्षण विभाग — आधिकारिक मानचित्र व सीमा संदर्भ पोर्टल",
    },
  },
];
