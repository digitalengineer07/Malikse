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
      en: "Bihta & Western Patna",
      hi: "बिहटा एवं पश्चिमी पटना",
    },
    category: "bihta",
    listingDistrict: "Patna",
    district: { en: "Patna District · Bihta Anchal", hi: "पटना ज़िला · बिहटा अंचल" },
    catalyst: {
      en: "Bihta locality residential and commercial property listings",
      hi: "बिहटा क्षेत्र में आवासीय और व्यावसायिक प्रॉपर्टी लिस्टिंग",
    },
    officialCheckNote: {
      en: "Compare the asking price per square foot with nearby listings.",
      hi: "आसपास की लिस्टिंग में प्रति वर्ग फ़ीट माँगी गई कीमत की तुलना करें।",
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
      en: "Bailey Road and Danapur residential neighbourhoods and transit roads",
      hi: "बेली रोड और दानापुर के आवासीय क्षेत्र व मुख्य सड़क संपर्क",
    },
    officialCheckNote: {
      en: "Visit at different times to check traffic and road access.",
      hi: "अलग-अलग समय पर जाकर यातायात और पहुँच मार्ग देखें।",
    },
  },
  {
    id: "ringroad",
    name: {
      en: "Greater Patna Peripheral Belt",
      hi: "ग्रेटर पटना बाहरी क्षेत्र",
    },
    category: "ringroad",
    listingDistrict: "",
    district: { en: "Patna / Saran / Vaishali Belt", hi: "पटना / सारण / वैशाली बेल्ट" },
    catalyst: {
      en: "Connecting blocks and developing residential pockets around Patna",
      hi: "पटना के आसपास के प्रखंड और उभरते आवासीय क्षेत्र",
    },
    officialCheckNote: {
      en: "Ask the seller about access from the nearest public road.",
      hi: "विक्रेता से नज़दीकी सड़क से प्लॉट तक पहुँचने का रास्ता पूछें।",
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
      en: "Established residential neighbourhoods along Khagaul & Phulwari roads",
      hi: "खगौल और फुलवारी रोड के विकसित आवासीय इलाके",
    },
    officialCheckNote: {
      en: "Compare the plot measurements with the documents supplied by the seller.",
      hi: "प्लॉट की माप का मिलान विक्रेता के दस्तावेज़ों से करें।",
    },
  },
  {
    id: "rajgir",
    name: {
      en: "Rajgir - Nalanda Region",
      hi: "राजगीर - नालंदा क्षेत्र",
    },
    category: "rajgir",
    listingDistrict: "Nalanda",
    district: { en: "Nalanda District · Rajgir Anchal", hi: "नालंदा ज़िला · राजगीर अंचल" },
    catalyst: {
      en: "Residential plots, homes, and hospitality listings in Rajgir & Nalanda",
      hi: "राजगीर और नालंदा में आवासीय प्लॉट, घर और अन्य लिस्टिंग",
    },
    officialCheckNote: {
      en: "Confirm water and electricity availability during your visit.",
      hi: "मौके पर पानी और बिजली की उपलब्धता जाँचें।",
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
  // Older published corridors still contain retired valuation guidance in both languages.
  const corridors = (response.data?.corridors ?? initialCorridors).map(item => {
    const replacement = initialCorridors.find(c => c.id === item.id);
    const { en, hi } = item.officialCheckNote;
    const catText = `${item.catalyst?.en || ""} ${item.catalyst?.hi || ""}`;
    const hasOutdatedNote = /\bmvr\b|bhumijankari|भूमि जानकारी|सर्कि?ल (?:दर|रेट)/i.test(en + " " + hi);
    const hasUnsourcedInfra = /civil airport|metro corridor alignment|multi-lane ring road alignment|एयरपोर्ट|मेट्रो कॉरिडोर/i.test(catText);
    return {
      ...item,
      ...(hasUnsourcedInfra && replacement ? { name: replacement.name, catalyst: replacement.catalyst } : {}),
      ...(hasOutdatedNote
        ? {
            officialCheckNote: replacement?.officialCheckNote ?? {
              en: "Compare the listing details with the seller’s documents.",
              hi: "विक्रेता के दस्तावेज़ों से लिस्टिंग की जानकारी मिलाएँ।",
            },
          }
        : {}),
    };
  });
  return { ...initialInsights, ...response.data, corridors };
}

export async function publishWebsiteInsights(content: WebsiteInsights) {
  const response = await api.put<WebsiteInsights>("/website-insights", content);
  return response.data;
}
