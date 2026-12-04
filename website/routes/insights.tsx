import { AppTheme } from "../constants/theme";
import TextInput from "../components/FormInput";
import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  useWindowDimensions,
} from "react-native";
import { useRouter } from "@/web/navigation";
import { MaterialIcons } from "@/web/icons";
import AppHeader from "../components/AppHeader";
import GovernmentDisclaimerCard from "../components/GovernmentDisclaimerCard";
import WebFooter from "../components/WebFooter";
import { useLanguageStore } from "../src/store/languageStore";
import { t } from "../src/i18n/translations";

interface CorridorInsight {
  id: string;
  name: { en: string; hi: string };
  category: "patna" | "bihta" | "ringroad" | "rajgir";
  district: { en: string; hi: string };
  catalyst: { en: string; hi: string };
  officialCheckNote: { en: string; hi: string };
}

const CORRIDOR_DATA: CorridorInsight[] = [
  {
    id: "bihta",
    name: {
      en: "Bihta Growth Corridor",
      hi: "बिहटा विकास गलियारा",
    },
    category: "bihta",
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

type AreaUnit = "kattha" | "decimal" | "sqft";
const SQFT_PER_PATNA_KATTHA = 1361.25;
const SQFT_PER_DECIMAL = 435.6;
const SQFT_PER_ACRE = 43560;
const SQFT_PER_SQM = 10.7639104;

export default function InsightsScreen() {
  const router = useRouter();
  const { language } = useLanguageStore();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 860;

  const [activeMainTab, setActiveMainTab] = useState<"rates" | "calculator" | "legal">("rates");
  const [corridorFilter, setCorridorFilter] = useState<"all" | "patna" | "bihta" | "ringroad" | "rajgir">("all");

  // Unit Converter & Custom Asking Budget State (Zero hardcoded govt tax rates)
  const [calcUnit, setCalcUnit] = useState<AreaUnit>("kattha");
  const [calcAreaValue, setCalcAreaValue] = useState<string>("2");
  const [customAskingRateSqFt, setCustomAskingRateSqFt] = useState<string>("");

  const filteredCorridors = CORRIDOR_DATA.filter((c) => {
    if (corridorFilter === "all") return true;
    return c.category === corridorFilter;
  });

  const numArea = Math.max(0, parseFloat(calcAreaValue) || 0);
  const areaInSqFt =
    calcUnit === "kattha"
      ? numArea * SQFT_PER_PATNA_KATTHA
      : calcUnit === "decimal"
        ? numArea * SQFT_PER_DECIMAL
        : numArea;
  const equivalentKattha = areaInSqFt / SQFT_PER_PATNA_KATTHA;
  const equivalentDecimal = areaInSqFt / SQFT_PER_DECIMAL;
  const equivalentAcre = areaInSqFt / SQFT_PER_ACRE;
  const equivalentSqM = areaInSqFt / SQFT_PER_SQM;
  const askingRateNum = Math.max(0, parseFloat(customAskingRateSqFt) || 0);
  const customAskingTotal = askingRateNum > 0 ? Math.round(areaInSqFt * askingRateNum) : 0;

  const formatRupees = (amt: number) => {
    if (!amt || amt <= 0) return "—";
    if (amt >= 10000000) return `₹${(amt / 10000000).toFixed(2)} Cr`;
    if (amt >= 100000) return `₹${(amt / 100000).toFixed(2)} L`;
    return `₹${amt.toLocaleString("en-IN")}`;
  };

  const openExternal = (url: string) => {
    if (typeof window !== "undefined") window.open(url, "_blank", "noopener,noreferrer");
  };

  return (
    <View style={styles.screen}>
      {/* Universal Brand AppHeader matching all other pages */}
      <AppHeader
        showBack={false}
        showNavLinks={true}
        showLanguageToggle={true}
        showPostPropertyBtn={true}
      />

      <ScrollView contentContainerStyle={styles.scrollContainer} showsVerticalScrollIndicator={false}>
        {/* Properly proportioned container (maxWidth: 1080px for desktop, 94% width) */}
        <View style={styles.container}>
          {/* ================= PAGE HEADER SECTION ================= */}
          <View style={styles.pageHeader}>
            <View style={styles.pageHeaderRow}>
              <View style={{ flex: 1, minWidth: isDesktop ? 260 : 0, width: isDesktop ? undefined : "100%" }}>
                <View style={styles.titleWithBadge}>
                  <Text style={styles.pageTitle}>
                    {t(language, "insights_page_title") || "Land Reference & Tools"}
                  </Text>
                  <View style={styles.verifiedBadge}>
                    <MaterialIcons name="insights" size={14} color="#059669" />
                    <Text style={styles.verifiedBadgeText}>
                      {language === "hi" ? "क्षेत्रफल गणक एवं आधिकारिक स्रोत" : "Area Tools & Official Portal Guide"}
                    </Text>
                  </View>
                </View>
                <Text style={styles.pageSubtitle}>
                  {t(language, "insights_page_subtitle") ||
                    "Bihar area unit converter, corridor explorer & official portal guide"}
                </Text>
              </View>
            </View>
          </View>

          <View style={{ marginBottom: 18 }}>
            <GovernmentDisclaimerCard showEstimatesNote />
          </View>

          {/* ================= 1. FACTUAL PLATFORM & OFFICIAL SOURCE SUMMARY ================= */}
          <View style={styles.metricsRow}>
            <View style={styles.metricCard}>
              <View style={styles.metricHeaderRow}>
                <Text style={styles.metricValue}>38</Text>
                <Text style={styles.metricUnit}>{language === "hi" ? "ज़िले" : "Districts"}</Text>
              </View>
              <Text style={styles.metricLabel}>{t(language, "insights_stat_avg_rate") || "Bihar Districts Covered"}</Text>
            </View>

            <View style={styles.metricCard}>
              <View style={styles.metricHeaderRow}>
                <Text style={[styles.metricValue, { color: "#059669" }]}>1,361.25</Text>
                <Text style={styles.metricUnit}>sq.ft</Text>
              </View>
              <Text style={styles.metricLabel}>
                {language === "hi" ? "मानक पटना कट्ठा संदर्भ (स्थानीय भिन्नता संभव)" : "Ref. Patna Kattha (varies locally)"}
              </Text>
            </View>

            <TouchableOpacity
              accessibilityRole="link"
              onPress={() => openExternal("https://land.bihar.gov.in/landbihar/Default.aspx")}
              style={styles.metricCard}
              activeOpacity={0.85}
            >
              <View style={styles.metricHeaderRow}>
                <Text style={[styles.metricValue, { color: "#D97706", fontSize: 17 }]}>Land Bihar</Text>
                <MaterialIcons name="open-in-new" size={15} color="#D97706" />
              </View>
              <Text style={styles.metricLabel}>
                {language === "hi" ? "खाता, खेसरा, जमाबंदी, LPC व दाखिल-खारिज" : "Khata, Khesra, Jamabandi, LPC & Mutation"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="link"
              onPress={() => openExternal("https://bhumijankari.bihar.gov.in/BiharPortal/Home.aspx")}
              style={styles.metricCard}
              activeOpacity={0.85}
            >
              <View style={styles.metricHeaderRow}>
                <Text style={[styles.metricValue, { color: "#2563EB", fontSize: 17 }]}>BhumiJankari</Text>
                <MaterialIcons name="open-in-new" size={15} color="#2563EB" />
              </View>
              <Text style={styles.metricLabel}>
                {language === "hi" ? "निबंधन अभिलेख, आधिकारिक MVR व स्टांप शुल्क" : "Registration Records, MVR & Stamp Duty"}
              </Text>
            </TouchableOpacity>
          </View>

          {/* ================= 2. MAIN SECTION SEGMENT PILLS ================= */}
          <View style={styles.segmentWrap}>
            <View style={styles.segmentTrack}>
              <TouchableOpacity
                style={[styles.segmentBtn, activeMainTab === "rates" && styles.segmentBtnActive]}
                onPress={() => setActiveMainTab("rates")}
                activeOpacity={0.8}
              >
                <MaterialIcons
                  name="explore"
                  size={18}
                  color={activeMainTab === "rates" ? "#065F46" : "#64748B"}
                />
                <Text style={[styles.segmentBtnText, activeMainTab === "rates" && styles.segmentBtnTextActive]}>
                  {t(language, "insights_tab_rates") || "Bihar Corridors"}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.segmentBtn, activeMainTab === "calculator" && styles.segmentBtnActive]}
                onPress={() => setActiveMainTab("calculator")}
                activeOpacity={0.8}
              >
                <MaterialIcons
                  name="calculate"
                  size={18}
                  color={activeMainTab === "calculator" ? "#065F46" : "#64748B"}
                />
                <Text style={[styles.segmentBtnText, activeMainTab === "calculator" && styles.segmentBtnTextActive]}>
                  {t(language, "insights_tab_calc") || "Area Converter & MVR Guide"}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.segmentBtn, activeMainTab === "legal" && styles.segmentBtnActive]}
                onPress={() => setActiveMainTab("legal")}
                activeOpacity={0.8}
              >
                <MaterialIcons
                  name="verified-user"
                  size={18}
                  color={activeMainTab === "legal" ? "#065F46" : "#64748B"}
                />
                <Text style={[styles.segmentBtnText, activeMainTab === "legal" && styles.segmentBtnTextActive]}>
                  {t(language, "insights_tab_legal") || "Due Diligence Guide"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* ================= 3. TAB CONTENT ================= */}
          {activeMainTab === "rates" && (
            <View style={styles.tabContentBlock}>
              {/* Corridor Category Filter Pills */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.corridorFiltersRow}>
                <TouchableOpacity
                  style={[styles.corridorChip, corridorFilter === "all" && styles.corridorChipActive]}
                  onPress={() => setCorridorFilter("all")}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.corridorChipText, corridorFilter === "all" && styles.corridorChipTextActive]}>
                    {t(language, "insights_corridor_all") || "All Corridors"}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.corridorChip, corridorFilter === "bihta" && styles.corridorChipActive]}
                  onPress={() => setCorridorFilter("bihta")}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.corridorChipText, corridorFilter === "bihta" && styles.corridorChipTextActive]}>
                    {t(language, "insights_corridor_bihta") || "Bihta Growth"}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.corridorChip, corridorFilter === "patna" && styles.corridorChipActive]}
                  onPress={() => setCorridorFilter("patna")}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.corridorChipText, corridorFilter === "patna" && styles.corridorChipTextActive]}>
                    {t(language, "insights_corridor_patna") || "Patna Core"}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.corridorChip, corridorFilter === "ringroad" && styles.corridorChipActive]}
                  onPress={() => setCorridorFilter("ringroad")}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.corridorChipText, corridorFilter === "ringroad" && styles.corridorChipTextActive]}>
                    {t(language, "insights_corridor_ringroad") || "Outer Ring Road"}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.corridorChip, corridorFilter === "rajgir" && styles.corridorChipActive]}
                  onPress={() => setCorridorFilter("rajgir")}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.corridorChipText, corridorFilter === "rajgir" && styles.corridorChipTextActive]}>
                    {t(language, "insights_corridor_rajgir") || "Rajgir / Nalanda"}
                  </Text>
                </TouchableOpacity>
              </ScrollView>

              {/* Corridor Insights Cards (No fabricated rate or growth figures) */}
              <View style={[styles.corridorGrid, isDesktop && styles.corridorGridDesktop]}>
                {filteredCorridors.map((item) => (
                  <View
                    key={item.id}
                    style={[styles.corridorCard, isDesktop && styles.corridorCardDesktop]}
                  >
                    <View style={styles.corridorHeader}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.corridorTitle}>
                          {item.name[language === "hi" ? "hi" : "en"]}
                        </Text>
                        <Text style={styles.corridorKatthaSub}>
                          {item.district[language === "hi" ? "hi" : "en"]}
                        </Text>
                      </View>
                      <TouchableOpacity
                        accessibilityRole="link"
                        onPress={() => openExternal("https://bhumijankari.bihar.gov.in/BiharPortal/Home.aspx")}
                        style={styles.growthPill}
                        activeOpacity={0.8}
                      >
                        <MaterialIcons name="open-in-new" size={14} color="#059669" />
                        <Text style={styles.growthPillText}>
                          {language === "hi" ? "आधिकारिक MVR जांचें" : "Check Official MVR"}
                        </Text>
                      </TouchableOpacity>
                    </View>

                    <View style={styles.catalystRow}>
                      <MaterialIcons name="bolt" size={16} color="#059669" />
                      <Text style={styles.catalystText}>
                        {item.catalyst[language === "hi" ? "hi" : "en"]}
                      </Text>
                    </View>

                    <View style={[styles.benchmarkStrip, { flexDirection: "column", alignItems: "flex-start", gap: 4 }]}>
                      <Text style={styles.benchmarkLabel}>
                        {language === "hi" ? "सत्यापन सुझाव" : "OFFICIAL VERIFICATION NOTE"}
                      </Text>
                      <Text style={{ fontSize: 12.5, lineHeight: 18, color: "#334155", fontWeight: "600" }}>
                        {item.officialCheckNote[language === "hi" ? "hi" : "en"]}
                      </Text>
                    </View>

                    <View style={[styles.corridorActionRow, { gap: 8 }]}>
                      <TouchableOpacity
                        style={styles.browseCorridorBtn}
                        onPress={() => router.push("/search")}
                        activeOpacity={0.85}
                      >
                        <Text style={styles.browseCorridorBtnText}>
                          {language === "hi" ? "समीक्षित प्रॉपर्टी देखें" : "Browse Reviewed Listings"}
                        </Text>
                        <MaterialIcons name="arrow-forward" size={16} color="#065F46" />
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </View>
            </View>
          )}

          {/* TAB 2: AREA UNIT CONVERTER & OFFICIAL CALCULATOR GUIDE */}
          {activeMainTab === "calculator" && (
            <View style={styles.tabContentBlock}>
              <View style={styles.calcCard}>
                <Text style={styles.calcHeading}>
                  {t(language, "insights_calc_title") || "Bihar Land Area Converter & Plot Budget Planner"}
                </Text>
                <Text style={styles.calcSubHeading}>
                  {t(language, "insights_calc_sub") ||
                    "Convert local Bihar units accurately and open BhumiJankari for official MVR & stamp-duty rates"}
                </Text>

                <View style={[styles.calcContentWrap, isDesktop && styles.calcContentWrapDesktop]}>
                  <View style={[styles.calcFormSide, isDesktop && styles.calcFormSideDesktop]}>
                    {/* Area Unit Selector */}
                    <View style={styles.formGroup}>
                      <View style={styles.areaLabelRow}>
                        <Text style={styles.formLabel}>
                          {t(language, "insights_area_label") || "Land Area"}
                        </Text>
                        <View style={styles.unitSwitcher}>
                          <TouchableOpacity
                            style={[styles.unitBtn, calcUnit === "kattha" && styles.unitBtnActive]}
                            onPress={() => setCalcUnit("kattha")}
                          >
                            <Text style={[styles.unitBtnText, calcUnit === "kattha" && styles.unitBtnTextActive]}>
                              {t(language, "insights_unit_kattha") || "Kattha"}
                            </Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[styles.unitBtn, calcUnit === "decimal" && styles.unitBtnActive]}
                            onPress={() => setCalcUnit("decimal")}
                          >
                            <Text style={[styles.unitBtnText, calcUnit === "decimal" && styles.unitBtnTextActive]}>
                              {language === "hi" ? "डिसमिल" : "Decimal"}
                            </Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[styles.unitBtn, calcUnit === "sqft" && styles.unitBtnActive]}
                            onPress={() => setCalcUnit("sqft")}
                          >
                            <Text style={[styles.unitBtnText, calcUnit === "sqft" && styles.unitBtnTextActive]}>
                              {t(language, "insights_unit_sqft") || "Sq.Ft"}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      </View>

                      <View style={styles.calcInputWrap}>
                        <TextInput
                          style={styles.calcInput}
                          keyboardType="numeric"
                          value={calcAreaValue}
                          onChangeText={setCalcAreaValue}
                          placeholder="e.g. 2"
                          placeholderTextColor="#94A3B8"
                        />
                        <Text style={styles.calcInputUnit}>
                          {calcUnit === "kattha"
                            ? language === "hi"
                              ? "कट्ठा (मानक पटना: 1,361.25 वर्गफ़ीट)"
                              : "Kattha (Ref Patna: 1,361.25 sq.ft)"
                            : calcUnit === "decimal"
                              ? language === "hi"
                                ? "डिसमिल (435.6 वर्गफ़ीट)"
                                : "Decimal (435.6 sq.ft)"
                              : language === "hi"
                                ? "वर्गफ़ीट"
                                : "sq.ft"}
                        </Text>
                      </View>
                      <Text style={{ fontSize: 11.5, color: "#64748B", lineHeight: 17 }}>
                        {language === "hi"
                          ? "नोट: बिहार में लग्गी की लंबाई के अनुसार ज़िले और अंचल के हिसाब से कट्ठा का आकार भिन्न होता है। कृपया स्थानीय निबंधन दस्तावेज़ से पुष्टि करें।"
                          : "Note: Local Kattha sizes vary across Bihar districts/anchals based on regional Laggi standards (1,361.25 sq.ft is the 5.5-haath reference)."}
                      </Text>
                    </View>

                    {/* Optional User-Entered Asking Price per Sq.Ft */}
                    <View style={styles.formGroup}>
                      <Text style={styles.formLabel}>
                        {language === "hi"
                          ? "वैकल्पिक: विक्रेता की अपेक्षित दर (₹ प्रति वर्गफ़ीट)"
                          : "Optional: Seller Asking Rate (₹ per sq.ft)"}
                      </Text>
                      <View style={styles.calcInputWrap}>
                        <TextInput
                          style={styles.calcInput}
                          keyboardType="numeric"
                          value={customAskingRateSqFt}
                          onChangeText={setCustomAskingRateSqFt}
                          placeholder={language === "hi" ? "अपेक्षित दर दर्ज करें (वैकल्पिक)" : "Enter asking ₹/sq.ft (optional)"}
                          placeholderTextColor="#94A3B8"
                        />
                        <Text style={styles.calcInputUnit}>₹ / sq.ft</Text>
                      </View>
                    </View>
                  </View>

                  {/* Right Column: Pure Unit Conversion & Official Calculator Guidance */}
                  <View style={[styles.resultsBox, isDesktop && styles.resultsBoxDesktop]}>
                    <View style={styles.resultItem}>
                      <Text style={styles.resultLabel}>
                        {t(language, "insights_est_market_val") || "Converted Area (Sq.Ft)"}
                      </Text>
                      <Text style={styles.resultValBig}>
                        {Math.round(areaInSqFt).toLocaleString("en-IN")} sq.ft
                      </Text>
                    </View>

                    <View style={styles.resultDivider} />

                    <View style={styles.resultItemSmall}>
                      <Text style={styles.resultSmallLabel}>
                        {language === "hi" ? "समतुल्य कट्ठा (मानक पटना संदर्भ)" : "Patna Reference Kattha"}
                      </Text>
                      <Text style={styles.resultSmallVal}>{equivalentKattha.toFixed(2)} Kattha</Text>
                    </View>

                    <View style={styles.resultItemSmall}>
                      <Text style={styles.resultSmallLabel}>
                        {language === "hi" ? "डिसमिल / डेसीमल (435.6 वर्गफ़ीट)" : "Decimal / Dismil (435.6 sq.ft)"}
                      </Text>
                      <Text style={styles.resultSmallVal}>{equivalentDecimal.toFixed(2)} Decimal</Text>
                    </View>

                    <View style={styles.resultItemSmall}>
                      <Text style={styles.resultSmallLabel}>
                        {language === "hi" ? "वर्ग मीटर / एकड़" : "Sq.Meter / Acre"}
                      </Text>
                      <Text style={styles.resultSmallVal}>
                        {equivalentSqM.toFixed(1)} m² · {equivalentAcre.toFixed(4)} Acre
                      </Text>
                    </View>

                    {customAskingTotal > 0 && (
                      <>
                        <View style={styles.resultDivider} />
                        <View style={styles.resultItemSmall}>
                          <Text style={[styles.resultSmallLabel, { fontWeight: "800", color: AppTheme.colors.text }]}>
                            {language === "hi" ? "आपकी दर्ज दर से कुल अनुमान" : "Total Budget (Your Entered Rate)"}
                          </Text>
                          <Text style={[styles.resultSmallVal, { fontWeight: "900", color: AppTheme.colors.text, fontSize: 16 }]}>
                            {formatRupees(customAskingTotal)}
                          </Text>
                        </View>
                      </>
                    )}

                    <View style={styles.resultDivider} />

                    <View style={[styles.brokerageSavingsHighlight, { backgroundColor: "#EFF6FF", borderColor: "#BFDBFE" }]}>
                      <MaterialIcons name="account-balance" size={24} color="#1D4ED8" />
                      <View style={{ flex: 1, gap: 4 }}>
                        <Text style={[styles.savingsTitle, { color: "#1E3A8A" }]}>
                          {language === "hi"
                            ? "आधिकारिक MVR, स्टांप शुल्क एवं निबंधन शुल्क"
                            : "Official MVR, Stamp Duty & Registration Fees"}
                        </Text>
                        <Text style={[styles.savingsSub, { color: "#1E40AF" }]}>
                          {language === "hi"
                            ? "सर्किल रेट (MVR), स्टांप शुल्क छूट और निबंधन शुल्क प्रखंड, मौज़ा, भूमि किस्म व नवीनतम सरकारी अधिसूचना पर निर्भर करते हैं। सटीक गणना के लिए आधिकारिक सरकारी कैलकुलेटर का उपयोग करें:"
                            : "MVR circle rates, stamp duty concessions, and registration fees depend on district, anchal, mauza, land category, and current government notifications. Use the official Bihar BhumiJankari portal:"}
                        </Text>
                      </View>
                    </View>

                    <TouchableOpacity
                      accessibilityRole="link"
                      onPress={() => openExternal("https://bhumijankari.bihar.gov.in/BiharPortal/Home.aspx")}
                      style={[styles.checkBadge, { marginTop: 4 }]}
                      activeOpacity={0.8}
                    >
                      <MaterialIcons name="open-in-new" size={14} color="#065F46" />
                      <Text style={styles.checkBadgeText}>
                        {language === "hi"
                          ? "आधिकारिक MVR और निबंधन कैलकुलेटर खोलें (bhumijankari.bihar.gov.in)"
                          : "Open Official MVR & Duty Portal: bhumijankari.bihar.gov.in"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            </View>
          )}

          {/* TAB 3: LEGAL DUE DILIGENCE GUIDE */}
          {activeMainTab === "legal" && (
            <View style={styles.tabContentBlock}>
              <View style={styles.legalHeader}>
                <Text style={styles.legalTitle}>
                  {t(language, "insights_legal_guide_title") || "4-Step Due Diligence Guide for Bihar Land"}
                </Text>
                <Text style={styles.legalSub}>
                  {t(language, "insights_legal_guide_sub") ||
                    "Independent checks on official portals to help verify property records before transacting"}
                </Text>
              </View>

              <View style={[styles.pillarsGrid, isDesktop && styles.pillarsGridDesktop]}>
                {/* Pillar 1: Jamabandi & Mutation */}
                <View style={[styles.pillarCard, isDesktop && styles.pillarCardDesktop]}>
                  <View style={styles.pillarHeader}>
                    <View style={styles.pillarNumberCircle}>
                      <Text style={styles.pillarNumber}>1</Text>
                    </View>
                    <Text style={styles.pillarCardTitle}>
                      {language === "hi" ? "जमाबंदी, खाता-खेसरा एवं दाखिल-खारिज" : "Khata, Khesra, Jamabandi & Mutation"}
                    </Text>
                  </View>
                  <Text style={styles.pillarCardDesc}>
                    {language === "hi"
                      ? "खरीद से पहले बिहार भूमि अभिलेख पोर्टल पर रजिस्टर-II में विक्रेता के नाम डिजिटल जमाबंदी, दाखिल-खारिज स्थिति और अद्यतन लगान रसीद / LPC अवश्य जांचें।"
                      : "Before purchasing, independently verify digitized Register-II Jamabandi, Khata/Khesra entries, mutation status, and current Land Possession Certificate (LPC) on Bihar's official land-record portal."}
                  </Text>
                  <TouchableOpacity
                    accessibilityRole="link"
                    onPress={() => openExternal("https://land.bihar.gov.in/landbihar/Default.aspx")}
                    style={styles.checkBadge}
                    activeOpacity={0.8}
                  >
                    <MaterialIcons name="open-in-new" size={14} color="#065F46" />
                    <Text style={styles.checkBadgeText}>
                      {language === "hi"
                        ? "आधिकारिक पोर्टल: land.bihar.gov.in/landbihar/Default.aspx"
                        : "Official portal: land.bihar.gov.in/landbihar/Default.aspx"}
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* Pillar 2: Khatiyan & CS/RS Survey */}
                <View style={[styles.pillarCard, isDesktop && styles.pillarCardDesktop]}>
                  <View style={styles.pillarHeader}>
                    <View style={styles.pillarNumberCircle}>
                      <Text style={styles.pillarNumber}>2</Text>
                    </View>
                    <Text style={styles.pillarCardTitle}>
                      {language === "hi" ? "खतियान व पारिवारिक हिस्सेदारी जांच" : "Khatiyan & Genealogy Review"}
                    </Text>
                  </View>
                  <Text style={styles.pillarCardDesc}>
                    {language === "hi"
                      ? "कैडस्ट्रल सर्वे (CS), रिवीजनल सर्वे (RS) और विशेष सर्वेक्षण दस्तावेज़ों का स्वतंत्र कानूनी सलाहकार से मिलान कराएं ताकि संयुक्त पारिवारिक या हिस्सेदारी विवाद न रहे।"
                      : "Have an independent lawyer review Cadastral Survey (CS), Revisional Survey (RS), Special Survey maps, and family genealogy records to ensure there are no undisclosed co-parcenary claims."}
                  </Text>
                  <View style={styles.checkBadge}>
                    <MaterialIcons name="description" size={15} color="#059669" />
                    <Text style={styles.checkBadgeText}>
                      {language === "hi" ? "स्वतंत्र कानूनी समीक्षा अनुशंसित" : "Independent Legal Check Advised"}
                    </Text>
                  </View>
                </View>

                {/* Pillar 3: Chauhaddi & Physical Location */}
                <View style={[styles.pillarCard, isDesktop && styles.pillarCardDesktop]}>
                  <View style={styles.pillarHeader}>
                    <View style={styles.pillarNumberCircle}>
                      <Text style={styles.pillarNumber}>3</Text>
                    </View>
                    <Text style={styles.pillarCardTitle}>
                      {language === "hi" ? "चौहद्दी, रास्ता व मौके की जांच" : "Boundaries (Chauhaddi), Access & Site Inspection"}
                    </Text>
                  </View>
                  <Text style={styles.pillarCardDesc}>
                    {language === "hi"
                      ? "दस्तावेज़ की चौहद्दी (उत्तर, दक्षिण, पूरब, पश्चिम) और सड़क की चौड़ाई का मौके पर स्वयं मिलान करें। MalikSe केवल अपनी आंतरिक समीक्षा करता है, कानूनी मालिकाना हक़ की गारंटी नहीं देता।"
                      : "Physically inspect the parcel boundaries (North, South, East, West) and approach road against deed descriptions. MalikSe reviews submitted listing info and coordinates site visits where applicable, without guaranteeing legal title."}
                  </Text>
                  <View style={styles.checkBadge}>
                    <MaterialIcons name="location-on" size={15} color="#059669" />
                    <Text style={styles.checkBadgeText}>
                      {language === "hi" ? "GPS पिन व मौके पर मिलान" : "Physical & Boundary Check"}
                    </Text>
                  </View>
                </View>

                {/* Pillar 4: Registration Records, MVR & NEC */}
                <View style={[styles.pillarCard, isDesktop && styles.pillarCardDesktop]}>
                  <View style={styles.pillarHeader}>
                    <View style={styles.pillarNumberCircle}>
                      <Text style={styles.pillarNumber}>4</Text>
                    </View>
                    <Text style={styles.pillarCardTitle}>
                      {language === "hi" ? "निबंधन अभिलेख, MVR व गैर-भार (NEC)" : "Registration Records, MVR & Non-Encumbrance"}
                    </Text>
                  </View>
                  <Text style={styles.pillarCardDesc}>
                    {language === "hi"
                      ? "भूमि जानकारी पोर्टल व अवर निबंधक कार्यालय से 13–30 वर्षों का गैर-भार प्रमाण पत्र (NEC), डीड रिकॉर्ड तथा आधिकारिक MVR व स्टांप शुल्क जांचें।"
                      : "Check registration deeds, MVR circle rates, applicable stamp duty, and obtain a 13-to-30-year Non-Encumbrance Certificate (NEC) via Bihar BhumiJankari and your local sub-registrar office."}
                  </Text>
                  <TouchableOpacity
                    accessibilityRole="link"
                    onPress={() => openExternal("https://bhumijankari.bihar.gov.in/BiharPortal/Home.aspx")}
                    style={styles.checkBadge}
                    activeOpacity={0.8}
                  >
                    <MaterialIcons name="open-in-new" size={14} color="#065F46" />
                    <Text style={styles.checkBadgeText}>
                      {language === "hi"
                        ? "आधिकारिक पोर्टल: bhumijankari.bihar.gov.in"
                        : "Official portal: bhumijankari.bihar.gov.in"}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          )}

          {/* ================= 4. BOTTOM ACTION CALLOUT ================= */}
          <View style={styles.bottomBanner}>
            <View style={styles.bottomBannerContent}>
              <View style={styles.bannerIconWrap}>
                <MaterialIcons name="map" size={28} color="#059669" />
              </View>
              <View style={{ flex: 1, minWidth: isDesktop ? 280 : 0, width: isDesktop ? undefined : "100%" }}>
                <Text style={styles.bannerTitle}>
                  {t(language, "insights_banner_title") || "Browse Reviewed Listings Across Bihar"}
                </Text>
                <Text style={styles.bannerSub}>
                  {t(language, "insights_banner_sub") ||
                    "Explore properties reviewed by MalikSe staff and contact assigned advisors directly."}
                </Text>
              </View>
            </View>

            <View style={styles.bannerBtnGroup}>
              <TouchableOpacity
                style={styles.bannerExploreBtn}
                onPress={() => router.push("/search")}
                activeOpacity={0.85}
              >
                <Text style={styles.bannerExploreBtnText}>
                  {t(language, "insights_btn_explore") || "Explore Verified Land"}
                </Text>
                <MaterialIcons name="arrow-forward" size={16} color="#FFFFFF" />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.bannerPostBtn}
                onPress={() => router.push("/listing/create")}
                activeOpacity={0.8}
              >
                <MaterialIcons name="add" size={17} color="#065F46" />
                <Text style={styles.bannerPostBtnText}>
                  {t(language, "insights_btn_post") || "Post Land (0% Brokerage)"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
        <WebFooter />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "transparent",
  },
  scrollContainer: {
    flexGrow: 1,
    justifyContent: "space-between",
  },
  /* Generous, well-proportioned container for desktop & tablet (maxWidth: 1080px, width: "94%") */
  container: {
    width: "94%",
    maxWidth: 1080,
    alignSelf: "center",
    paddingTop: 20,
  },

  /* Page Header Section */
  pageHeader: {
    marginBottom: 20,
  },
  pageHeaderRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
    flexWrap: "wrap",
  },
  titleWithBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flexWrap: "wrap",
  },
  pageTitle: {
    fontSize: 24,
    fontWeight: "900",
    color: AppTheme.colors.text,
    letterSpacing: -0.4,
  },
  verifiedBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#ECFDF5",
    borderWidth: 1,
    borderColor: "#A7F3D0",
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 9999,
  },
  verifiedBadgeText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#065F46",
  },
  pageSubtitle: {
    fontSize: 13.5,
    color: AppTheme.colors.textSecondary,
    marginTop: 4,
    lineHeight: 19,
  },

  /* 1. Key Metrics */
  metricsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 20,
  },
  metricCard: {
    flex: 1,
    minWidth: 160,
    backgroundColor: AppTheme.colors.card,
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: AppTheme.colors.border,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  metricHeaderRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 4,
  },
  metricValue: {
    fontSize: 22,
    fontWeight: "900",
    color: AppTheme.colors.text,
    letterSpacing: -0.5,
  },
  metricUnit: {
    fontSize: 12.5,
    color: AppTheme.colors.textSecondary,
    fontWeight: "700",
  },
  metricLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: AppTheme.colors.textSecondary,
    marginTop: 4,
    lineHeight: 16,
  },

  /* 2. Main Section Segment Pills */
  segmentWrap: {
    marginBottom: 20,
  },
  segmentTrack: {
    flexDirection: "row",
    backgroundColor: "#E2E8F0",
    padding: 4,
    borderRadius: 9999,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 9999,
  },
  segmentBtnActive: {
    backgroundColor: AppTheme.colors.card,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.09,
    shadowRadius: 3,
    elevation: 2,
  },
  segmentBtnText: {
    fontSize: 13.5,
    fontWeight: "600",
    color: AppTheme.colors.textSecondary,
  },
  segmentBtnTextActive: {
    color: "#065F46",
    fontWeight: "800",
  },

  tabContentBlock: {
    marginBottom: 24,
  },

  /* Corridor Filter Chips */
  corridorFiltersRow: {
    flexDirection: "row",
    marginBottom: 16,
  },
  corridorChip: {
    paddingVertical: 8,
    paddingHorizontal: 18,
    borderRadius: 9999,
    backgroundColor: AppTheme.colors.card,
    borderWidth: 1,
    borderColor: AppTheme.colors.border,
    marginRight: 10,
  },
  corridorChipActive: {
    backgroundColor: "#E6F4EA",
    borderColor: "#A7F3D0",
  },
  corridorChipText: {
    fontSize: 13,
    fontWeight: "600",
    color: AppTheme.colors.textSecondary,
  },
  corridorChipTextActive: {
    color: "#065F46",
    fontWeight: "800",
  },

  /* Corridor Cards Grid */
  corridorGrid: {
    gap: 16,
  },
  corridorGridDesktop: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
  corridorCard: {
    backgroundColor: AppTheme.colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: AppTheme.colors.border,
    padding: 20,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  corridorCardDesktop: {
    width: "48.8%",
  },
  corridorHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 14,
    gap: 10,
  },
  corridorTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: AppTheme.colors.text,
    letterSpacing: -0.3,
  },
  corridorKatthaSub: {
    fontSize: 14,
    color: "#059669",
    fontWeight: "700",
    marginTop: 4,
  },
  growthPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#ECFDF5",
    borderWidth: 1,
    borderColor: "#A7F3D0",
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 9999,
  },
  growthPillTop: {
    backgroundColor: "#E6F4EA",
    borderColor: "#6EE7B7",
  },
  growthPillText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#059669",
  },
  growthPillTextTop: {
    color: "#065F46",
    fontWeight: "800",
  },

  /* Benchmark Strip */
  benchmarkStrip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#F8FAFC",
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginBottom: 14,
  },
  benchmarkItem: {
    flex: 1,
  },
  benchmarkLabel: {
    fontSize: 11,
    color: AppTheme.colors.textSecondary,
    fontWeight: "600",
  },
  benchmarkVal: {
    fontSize: 14,
    fontWeight: "800",
    color: AppTheme.colors.text,
    marginTop: 2,
  },
  benchmarkDivider: {
    width: 1,
    height: 26,
    backgroundColor: "#E2E8F0",
    marginHorizontal: 10,
  },

  catalystRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 14,
  },
  catalystText: {
    fontSize: 13,
    color: AppTheme.colors.textSecondary,
    lineHeight: 18,
    flex: 1,
    fontWeight: "500",
  },
  corridorActionRow: {
    borderTopWidth: 1,
    borderTopColor: "#F1F5F9",
    paddingTop: 12,
    alignItems: "flex-end",
  },
  browseCorridorBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#E6F4EA",
    borderWidth: 1.5,
    borderColor: "#A7F3D0",
    paddingVertical: 7,
    paddingHorizontal: 16,
    borderRadius: 9999,
  },
  browseCorridorBtnText: {
    color: "#065F46",
    fontSize: 12.5,
    fontWeight: "800",
  },

  /* Calculator Styles */
  calcCard: {
    backgroundColor: AppTheme.colors.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: AppTheme.colors.border,
    padding: 24,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  calcHeading: {
    fontSize: 18,
    fontWeight: "900",
    color: AppTheme.colors.text,
    marginBottom: 4,
  },
  calcSubHeading: {
    fontSize: 13.5,
    color: AppTheme.colors.textSecondary,
    marginBottom: 20,
    lineHeight: 19,
  },
  calcContentWrap: {
    gap: 20,
  },
  calcContentWrapDesktop: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
  },
  calcFormSide: {
    width: "100%",
  },
  calcFormSideDesktop: {
    width: "48%",
  },
  formGroup: {
    marginBottom: 18,
  },
  formLabel: {
    fontSize: 13,
    fontWeight: "800",
    color: "#334155",
    marginBottom: 8,
  },
  calcCorridorScroll: {
    flexDirection: "row",
  },
  calcCorridorChip: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
    backgroundColor: "#F1F5F9",
    borderWidth: 1,
    borderColor: AppTheme.colors.border,
    marginRight: 8,
  },
  calcCorridorChipActive: {
    backgroundColor: "#E6F4EA",
    borderColor: "#A7F3D0",
  },
  calcCorridorChipText: {
    fontSize: 12.5,
    color: AppTheme.colors.textSecondary,
    fontWeight: "600",
  },
  calcCorridorChipTextActive: {
    color: "#065F46",
    fontWeight: "800",
  },
  areaLabelRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  unitSwitcher: {
    flexDirection: "row",
    backgroundColor: "#E2E8F0",
    padding: 2,
    borderRadius: 6,
    gap: 2,
  },
  unitBtn: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 4,
  },
  unitBtnActive: {
    backgroundColor: AppTheme.colors.card,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
  },
  unitBtnText: {
    fontSize: 11.5,
    color: AppTheme.colors.textSecondary,
    fontWeight: "700",
  },
  unitBtnTextActive: {
    color: "#065F46",
    fontWeight: "800",
  },
  calcInputWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F8FAFC",
    borderWidth: 1.5,
    borderColor: "#CBD5E1",
    borderRadius: 10,
    paddingHorizontal: 14,
  },
  calcInput: {
    flex: 1,
    height: 48,
    fontSize: 16,
    fontWeight: "800",
    color: AppTheme.colors.text,
    outlineStyle: "none" as any,
  },
  calcInputUnit: {
    fontSize: 12.5,
    color: AppTheme.colors.textSecondary,
    fontWeight: "600",
  },
  genderRow: {
    flexDirection: "row",
    gap: 12,
  },
  genderBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: AppTheme.colors.border,
  },
  genderBtnActive: {
    backgroundColor: "#E6F4EA",
    borderColor: "#A7F3D0",
  },
  genderBtnText: {
    fontSize: 12.5,
    color: AppTheme.colors.textSecondary,
    fontWeight: "600",
  },
  genderBtnTextActive: {
    color: "#065F46",
    fontWeight: "800",
  },

  /* Results Box */
  resultsBox: {
    backgroundColor: "#F8FAFC",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: AppTheme.colors.border,
    padding: 18,
    width: "100%",
  },
  resultsBoxDesktop: {
    width: "48%",
  },
  resultItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 6,
  },
  resultLabel: {
    fontSize: 14,
    fontWeight: "800",
    color: AppTheme.colors.text,
  },
  resultValBig: {
    fontSize: 22,
    fontWeight: "900",
    color: "#059669",
    letterSpacing: -0.5,
  },
  resultDivider: {
    height: 1,
    backgroundColor: "#E2E8F0",
    marginVertical: 10,
  },
  resultItemSmall: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 5,
  },
  resultSmallLabel: {
    fontSize: 13,
    color: AppTheme.colors.textSecondary,
    fontWeight: "500",
  },
  resultSmallVal: {
    fontSize: 13.5,
    fontWeight: "700",
    color: AppTheme.colors.text,
  },
  brokerageSavingsHighlight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#E6F4EA",
    borderRadius: 12,
    padding: 12,
    borderWidth: 1.5,
    borderColor: "#A7F3D0",
    marginTop: 14,
  },
  savingsTitle: {
    fontSize: 13,
    fontWeight: "800",
    color: "#065F46",
  },
  savingsSub: {
    fontSize: 11.5,
    color: "#047857",
    marginTop: 2,
    lineHeight: 16,
  },
  savingsAmt: {
    fontSize: 16,
    fontWeight: "900",
    color: "#065F46",
  },

  /* Legal Guide */
  legalHeader: {
    marginBottom: 16,
  },
  legalTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: AppTheme.colors.text,
    marginBottom: 4,
  },
  legalSub: {
    fontSize: 13.5,
    color: AppTheme.colors.textSecondary,
    lineHeight: 19,
  },
  pillarsGrid: {
    gap: 14,
  },
  pillarsGridDesktop: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
  pillarCard: {
    backgroundColor: AppTheme.colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: AppTheme.colors.border,
    padding: 18,
  },
  pillarCardDesktop: {
    width: "48.8%",
  },
  pillarHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 8,
  },
  pillarNumberCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#E6F4EA",
    borderWidth: 1,
    borderColor: "#A7F3D0",
    justifyContent: "center",
    alignItems: "center",
  },
  pillarNumber: {
    fontSize: 13,
    fontWeight: "800",
    color: "#065F46",
  },
  pillarCardTitle: {
    fontSize: 15.5,
    fontWeight: "800",
    color: AppTheme.colors.text,
  },
  pillarCardDesc: {
    fontSize: 13,
    color: AppTheme.colors.textSecondary,
    lineHeight: 20,
    marginBottom: 10,
  },
  checkBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#ECFDF5",
    alignSelf: "flex-start",
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  checkBadgeText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: "#065F46",
  },

  /* Bottom Banner */
  bottomBanner: {
    backgroundColor: AppTheme.colors.card,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: "#A7F3D0",
    padding: 22,
    marginTop: 10,
    shadowColor: "#059669",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  bottomBannerContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginBottom: 16,
  },
  bannerIconWrap: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: "#E6F4EA",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  bannerTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: AppTheme.colors.text,
  },
  bannerSub: {
    fontSize: 13,
    color: AppTheme.colors.textSecondary,
    marginTop: 3,
    lineHeight: 18,
  },
  bannerBtnGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flexWrap: "wrap",
  },
  bannerExploreBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: AppTheme.colors.primary,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 9999,
    shadowColor: "#059669",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
    elevation: 2,
  },
  bannerExploreBtnText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800",
  },
  bannerPostBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#E6F4EA",
    borderWidth: 1.5,
    borderColor: "#A7F3D0",
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: 9999,
  },
  bannerPostBtnText: {
    color: "#065F46",
    fontSize: 12.5,
    fontWeight: "800",
  },
});
