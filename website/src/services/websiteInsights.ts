import api from "./authService";

export interface InsightArticle {
  title: string;
  body: string;
  titleHi: string;
  bodyHi: string;
  source: string;
}

export interface CorridorInsight {
  id: string;
  name: { en: string; hi: string };
  category: "patna" | "bihta" | "ringroad" | "rajgir";
  listingDistrict: string;
  district: { en: string; hi: string };
  catalyst: { en: string; hi: string };
  officialCheckNote: { en: string; hi: string };
}

export interface WebsiteInsights {
  revision: number;
  corridors: CorridorInsight[];
  guide: InsightArticle[];
  market: InsightArticle & { date: string };
}

const initialCorridors: CorridorInsight[] = [
  {
    id: "bihta",
    name: {
      en: "Bihta Growth Corridor",
      hi: "बिहटा विकास गलियारा",
    },
    category: "bihta",
    listingDistrict: "Patna",
    district: { en: "Patna District · Bihta Anchal", hi: "पटना ज़िला · बिहटा अंचल" },
    catalyst: {
      en: "Bihta Civil Airport, IIT Patna & Industrial Estate connectivity",
      hi: "बिहटा एयरपोर्ट, IIT पटना व औद्योगिक क्षेत्र कनेक्टिविटी",
    },
    officialCheckNote: {
      en: "Verify Mauza Jamabandi on Land Bihar and Anchal MVR circle rates on BhumiJankari.",
      hi: "Land Bihar पर मौज़ा जमाबंदी और भूमि जानकारी पर अंचल MVR सर्कल दर जांचें।",
    },
  },
  {
    id: "bailey",
    name: {
      en: "Bailey Road & Danapur",
      hi: "बेली रोड एवं दानापुर",
    },
    category: "patna",
    listingDistrict: "Patna",
    district: { en: "Patna District · Danapur / Sadar", hi: "पटना ज़िला · दानापुर / सदर" },
    catalyst: {
      en: "Patna Metro Corridor alignment & Danapur Junction transit access",
      hi: "पटना मेट्रो कॉरिडोर व दानापुर रेलवे जंक्शन पहुंच",
    },
    officialCheckNote: {
      en: "Confirm municipal holding, Khata/Khesra records, and official MVR valuation before signing.",
      hi: "हस्ताक्षर से पहले नगर निगम होल्डिंग, खाता/खेसरा व आधिकारिक MVR मूल्य जांचें।",
    },
  },
  {
    id: "ringroad",
    name: {
      en: "Patna Outer Ring Road",
      hi: "पटना आउटर रिंग रोड",
    },
    category: "ringroad",
    listingDistrict: "",
    district: { en: "Patna / Saran / Vaishali Belt", hi: "पटना / सारण / वैशाली बेल्ट" },
    catalyst: {
      en: "Multi-lane Ring Road alignment connecting peripheral semi-urban blocks",
      hi: "बाहरी प्रखंडों को जोड़ने वाला मल्टी-लेन रिंग रोड मार्ग",
    },
    officialCheckNote: {
      en: "Verify agricultural vs. commercial classification and road-acquisition status on government portals.",
      hi: "सरकारी पोर्टल पर भूमि किस्म (कृषि/आवासीय) व सड़क अधिग्रहण स्थिति अवश्य जांचें।",
    },
  },
  {
    id: "khagaul",
    name: {
      en: "Khagaul - Phulwari Sharif Link",
      hi: "खगौल - फुलवारी शरीफ लिंक",
    },
    category: "patna",
    listingDistrict: "Patna",
    district: { en: "Patna District · Phulwari / Danapur", hi: "पटना ज़िला · फुलवारी / दानापुर" },
    catalyst: {
      en: "Proximity to AIIMS Patna & established residential neighbourhoods",
      hi: "AIIMS पटना की निकटता व विकसित आवासीय क्षेत्र",
    },
    officialCheckNote: {
      en: "Inspect Register-II mutation entries and obtain an updated Non-Encumbrance Certificate (NEC).",
      hi: "रजिस्टर-II में दाखिल-खारिज और अद्यतन गैर-भार प्रमाण पत्र (NEC) जांचें।",
    },
  },
  {
    id: "rajgir",
    name: {
      en: "Rajgir - Nalanda Tourism Belt",
      hi: "राजगीर - नालंदा पर्यटन क्षेत्र",
    },
    category: "rajgir",
    listingDistrict: "Nalanda",
    district: { en: "Nalanda District · Rajgir Anchal", hi: "नालंदा ज़िला · राजगीर अंचल" },
    catalyst: {
      en: "Tourism, educational institutions & regional connectivity initiatives",
      hi: "पर्यटन, शैक्षणिक संस्थान व क्षेत्रीय संपर्क परियोजनाएं",
    },
    officialCheckNote: {
      en: "Check Jamabandi, LPC, and Sub-Registrar MVR category directly with Nalanda registration records.",
      hi: "नालंदा भूमि व निबंधन अभिलेखों में जमाबंदी, LPC व श्रेणी जांचें।",
    },
  },
];

export const initialInsights: WebsiteInsights = {
  revision: 0,
  corridors: initialCorridors,
  guide: [
    {
      title: "Check the land record",
      body: "Match the Khata and Khesra numbers with the Jamabandi. Check the mutation and Land Possession Certificate (LPC) status for the same parcel.",
      titleHi: "भूमि रिकॉर्ड जाँचें",
      bodyHi: "खाता और खेसरा नंबर जमाबंदी से मिलाएँ। उसी ज़मीन का दाखिल-खारिज और भूमि दखल कब्ज़ा प्रमाण पत्र (LPC) की स्थिति देखें।",
      source: "https://land.bihar.gov.in/landbihar/Default.aspx",
    },
    {
      title: "Match the map to the plot",
      body: "Find the parcel on the revenue map. At the site, compare its boundaries and access road with the deed. If the measurements differ, ask about an official survey.",
      titleHi: "नक्शे से प्लॉट मिलाएँ",
      bodyHi: "राजस्व नक्शे में प्लॉट खोजें। मौके पर चौहद्दी और रास्ते को दस्तावेज़ से मिलाएँ। माप अलग हो तो आधिकारिक मापी के बारे में पूछें।",
      source: "https://bhunaksha.bihar.gov.in/",
    },
    {
      title: "Check deeds and encumbrances",
      body: "Use eNibandhan to request a certified deed copy or an encumbrance certificate. Ask a local property lawyer to review the ownership history before you pay.",
      titleHi: "रजिस्ट्री और भार की जाँच करें",
      bodyHi: "प्रमाणित रजिस्ट्री प्रति या भार प्रमाण पत्र के लिए eNibandhan देखें। भुगतान से पहले स्थानीय वकील से स्वामित्व का इतिहास जँचवाएँ।",
      source: "https://enibandhan.bihar.gov.in/",
    },
    {
      title: "Verify the project, where applicable",
      body: "Search Bihar RERA with the project name or registration number. Compare the recorded promoter and project details with the seller’s information.",
      titleHi: "लागू होने पर प्रोजेक्ट की जाँच करें",
      bodyHi: "बिहार रेरा में प्रोजेक्ट का नाम या पंजीकरण नंबर खोजें। दर्ज प्रमोटर और प्रोजेक्ट की जानकारी विक्रेता से मिली जानकारी से मिलाएँ।",
      source: "https://rera.bihar.gov.in/Rptverifyregistration_project.aspx",
    },
  ],
  market: {
    title: "Bihar RERA’s July–September 2026 project progress reports",
    body: "Bihar RERA allowed extra filing time through 15 November 2026 for progress reports from ongoing registered projects. When comparing developments, check the latest filing available for each project.",
    titleHi: "बिहार रेरा की जुलाई–सितंबर 2026 प्रगति रिपोर्ट",
    bodyHi: "बिहार रेरा ने चालू पंजीकृत परियोजनाओं की प्रगति रिपोर्ट जमा करने के लिए 15 नवंबर 2026 तक अतिरिक्त समय दिया। परियोजनाओं की तुलना करते समय उनकी सबसे हाल की रिपोर्ट देखें।",
    date: "2026-11-15",
    source: "https://rera.bihar.gov.in/images/13112026175802_Scan_0203.pdf",
  },
};

export async function getWebsiteInsights(signal?: AbortSignal): Promise<WebsiteInsights> {
  const response = await api.get<WebsiteInsights | null>("/website-insights", { signal });
  return { ...initialInsights, ...response.data, corridors: response.data?.corridors ?? initialCorridors };
}

export async function publishWebsiteInsights(content: WebsiteInsights) {
  const response = await api.put<WebsiteInsights>("/website-insights", content);
  return response.data;
}
