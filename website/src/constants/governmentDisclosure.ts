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
    en: "MalikSe (operated by AgHomesIndia) is a private real estate platform and does not represent a government entity. It is not affiliated with, endorsed, or authorized by the Government of Bihar, Government of India, or any government department.",
    hi: "MalikSe (AgHomesIndia द्वारा संचालित) एक निजी प्रॉपर्टी प्लेटफ़ॉर्म है और यह किसी भी सरकारी संस्था का प्रतिनिधित्व नहीं करता है (not a government entity)। यह बिहार सरकार, भारत सरकार या किसी सरकारी विभाग से संबद्ध या अधिकृत नहीं है।",
  },
  estimatesNote: {
    en: "Any Circle Rate (MVR), stamp duty, registration calculation, or land-record summary shown here is for general informational reference only. Always verify official records directly on government portals.",
    hi: "यहाँ दिखाए गए MVR (सर्किल रेट), स्टांप शुल्क, निबंधन अनुमान या ज़मीन संबंधी विवरण केवल सामान्य जानकारी के लिए हैं। कृपया आधिकारिक सरकारी पोर्टल पर स्वयं पुष्टि करें।",
  },
} as const;

export const OFFICIAL_GOV_SOURCES: OfficialGovSource[] = [
  {
    id: "biharbhumi",
    url: "https://biharbhumi.bihar.gov.in/",
    shortUrl: "biharbhumi.bihar.gov.in",
    label: {
      en: "Bihar Bhumi Portal — Dept. of Revenue & Land Reforms (Jamabandi, Mutation, LPC, Bhu-Naksha)",
      hi: "बिहार भूमि पोर्टल — राजस्व एवं भूमि सुधार विभाग (जमाबंदी, दाखिल-खारिज, LPC, भू-नक्शा)",
    },
  },
  {
    id: "enibandhan",
    url: "https://enibandhan.bihar.gov.in/",
    shortUrl: "enibandhan.bihar.gov.in",
    label: {
      en: "e-Nibandhan Bihar — Dept. of Registration (Stamp Duty, Registry & MVR Guidelines)",
      hi: "ई-निबंधन बिहार — निबंधन विभाग (स्टांप शुल्क, रजिस्ट्री एवं MVR दिशानिर्देश)",
    },
  },
  {
    id: "rera",
    url: "https://rera.bihar.gov.in/",
    shortUrl: "rera.bihar.gov.in",
    label: {
      en: "Bihar RERA — Real Estate Regulatory Authority Portal",
      hi: "बिहार रेरा — रियल एस्टेट विनियामक प्राधिकरण पोर्टल",
    },
  },
  {
    id: "survey",
    url: "https://surveyofindia.gov.in/",
    shortUrl: "surveyofindia.gov.in",
    label: {
      en: "Survey of India — Official Boundary & Mapping Portal",
      hi: "भारतीय सर्वेक्षण विभाग — आधिकारिक मानचित्र व सीमा संदर्भ पोर्टल",
    },
  },
];
