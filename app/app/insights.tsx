import { AppTheme } from "../constants/theme";
import React, { useState } from "react";
import {
  Alert,
  Linking,
  Pressable,
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  useWindowDimensions,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { Redirect, useIsFocused, useRouter } from "expo-router";
import { MaterialIcons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BrandLockup } from "../components/BrandLockup";
import BottomNav from "../components/BottomNav";
import GovernmentDisclaimerCard from "../components/GovernmentDisclaimerCard";
import NotificationBell from "../components/NotificationBell";
import { useLanguageStore } from "../src/store/languageStore";
import { t } from "../src/i18n/translations";
import { OFFICIAL_GOV_SOURCES, type OfficialGovSource } from "../src/constants/governmentDisclosure";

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
      en: "Bihta & Western Patna",
      hi: "बिहटा एवं पश्चिमी पटना",
    },
    category: "bihta",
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

type AreaUnit = "kattha" | "decimal" | "sqft";
const SQFT_PER_PATNA_KATTHA = 1361.25;
const SQFT_PER_DECIMAL = 435.6;
const SQFT_PER_ACRE = 43560;
const SQFT_PER_SQM = 10.7639104;

// Temporarily hidden from the app UI; set to true to re-enable "Land Reference & Tools" in the future.
const LAND_REFERENCE_PAGE_ENABLED = false;

export default function InsightsScreen() {
  if (!LAND_REFERENCE_PAGE_ENABLED) {
    return <Redirect href="/home" />;
  }
  return <InsightsScreenContent />;
}

function InsightsScreenContent() {
  const router = useRouter();
  const focused = useIsFocused();
  const { language, toggleLanguage } = useLanguageStore();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 860;

  const [activeMainTab, setActiveMainTab] = useState<"rates" | "calculator" | "legal">("calculator");
  const [corridorFilter, setCorridorFilter] = useState<"all" | "patna" | "bihta" | "ringroad" | "rajgir">("all");

  const openPortal = async (id: OfficialGovSource["id"]) => {
    const source = OFFICIAL_GOV_SOURCES.find(item => item.id === id);
    if (!source) return;
    try {
      await Linking.openURL(source.url);
    } catch {
      Alert.alert(language === "hi" ? "ब्राउज़र में यह पता खोलें" : "Open this address in your browser", source.url);
    }
  };
  const [calcUnit, setCalcUnit] = useState<AreaUnit>("kattha");
  const [calcAreaValue, setCalcAreaValue] = useState<string>("2");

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

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContainer,
          { paddingBottom: Math.max(insets.bottom, 16) + 104 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Full-Bleed Deep Navy Hero Header matching other MalikSe pages */}
        <View style={[styles.heroHeader, { paddingTop: insets.top + 14 }]}>
          {focused && <StatusBar style="light" />}
          <View pointerEvents="none" style={styles.heroSun} />
          <View pointerEvents="none" style={styles.heroRay} />
          <View style={styles.heroInner}>
            <View style={styles.heroToolbar}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={language === "hi" ? "वापस जाएं" : "Go back"}
                style={styles.heroIconBtn}
                onPress={() => (router.canGoBack() ? router.back() : router.replace("/home"))}
              >
                <MaterialIcons name="arrow-back" size={21} color="#FFFFFF" />
              </Pressable>
              <BrandLockup style={styles.heroBrand} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={language === "hi" ? "Switch to English" : "हिंदी में बदलें"}
                style={styles.langPill}
                onPress={() => void toggleLanguage()}
              >
                <Text style={styles.langPillText}>{language === "hi" ? "EN" : "हिं"}</Text>
              </Pressable>
              <NotificationBell />
            </View>

            <View style={styles.heroTitleGroup}>
              <Text accessibilityRole="header" style={styles.heroTitle}>
                {t(language, "insights_page_title") || "Land Reference & Tools"}
              </Text>
              <Text style={styles.heroSubtitle}>
                {t(language, "insights_page_subtitle") ||
                  "Bihar area unit converter, area guide & official portals"}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.container}>
          {/* ================= 1. FACTUAL SUMMARY METRICS ================= */}
          <View style={styles.metricsRow}>
            <View style={styles.metricCard}>
              <View style={styles.metricHeaderRow}>
                <Text style={styles.metricValue}>{CORRIDOR_DATA.length}</Text>
                <Text style={styles.metricUnit}>{language === "hi" ? "क्षेत्र" : "Areas"}</Text>
              </View>
              <Text style={styles.metricLabel}>{t(language, "insights_stat_avg_rate") || "Featured areas"}</Text>
            </View>

            <View style={styles.metricCard}>
              <View style={styles.metricHeaderRow}>
                <Text style={[styles.metricValue, { color: "#0B8A3E" }]}>1,361.25</Text>
                <Text style={styles.metricUnit}>sq.ft</Text>
              </View>
              <Text style={styles.metricLabel}>
                {language === "hi" ? "मानक पटना कट्ठा संदर्भ" : "Ref. Patna Kattha"}
              </Text>
            </View>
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
                  size={16}
                  color={activeMainTab === "rates" ? "#FCC61C" : "#536174"}
                />
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  style={[styles.segmentBtnText, activeMainTab === "rates" && styles.segmentBtnTextActive]}
                >
                  {language === "hi" ? "प्रमुख क्षेत्र" : "Areas"}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.segmentBtn, activeMainTab === "calculator" && styles.segmentBtnActive]}
                onPress={() => setActiveMainTab("calculator")}
                activeOpacity={0.8}
              >
                <MaterialIcons
                  name="calculate"
                  size={16}
                  color={activeMainTab === "calculator" ? "#FCC61C" : "#536174"}
                />
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  style={[styles.segmentBtnText, activeMainTab === "calculator" && styles.segmentBtnTextActive]}
                >
                  {language === "hi" ? "क्षेत्रफल गणक" : "Area Converter"}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.segmentBtn, activeMainTab === "legal" && styles.segmentBtnActive]}
                onPress={() => setActiveMainTab("legal")}
                activeOpacity={0.8}
              >
                <MaterialIcons
                  name="verified-user"
                  size={16}
                  color={activeMainTab === "legal" ? "#FCC61C" : "#536174"}
                />
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  style={[styles.segmentBtnText, activeMainTab === "legal" && styles.segmentBtnTextActive]}
                >
                  {language === "hi" ? "कानूनी गाइड" : "Legal Guide"}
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
                    </View>

                    <View style={styles.catalystRow}>
                      <MaterialIcons name="place" size={16} color="#14263E" />
                      <Text style={styles.catalystText}>
                        {item.catalyst[language === "hi" ? "hi" : "en"]}
                      </Text>
                    </View>

                    <View style={styles.tipStrip}>
                      <Text style={styles.tipLabel}>
                        {language === "hi" ? "खरीदार सुझाव" : "BUYER TIP"}
                      </Text>
                      <Text style={styles.tipText}>
                        {item.officialCheckNote[language === "hi" ? "hi" : "en"]}
                      </Text>
                    </View>

                    <View style={styles.corridorActionRow}>
                      <TouchableOpacity
                        style={styles.browseCorridorBtn}
                        onPress={() => router.push("/search")}
                        activeOpacity={0.85}
                      >
                        <Text style={styles.browseCorridorBtnText}>
                          {language === "hi" ? "लिस्टिंग देखें" : "Browse Listings"}
                        </Text>
                        <MaterialIcons name="arrow-forward" size={15} color="#FCC61C" />
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </View>
            </View>
          )}

          {/* TAB 2: BIHAR LAND AREA CONVERTER */}
          {activeMainTab === "calculator" && (
            <View style={styles.tabContentBlock}>
              <View style={styles.calcCard}>
                <Text style={styles.calcHeading}>
                  {language === "hi" ? "बिहार भूमि क्षेत्रफल गणक" : "Bihar Land Area Converter"}
                </Text>
                <Text style={styles.calcSubHeading}>
                  {language === "hi"
                    ? "कट्ठा, डिसमिल, वर्गफ़ीट, वर्ग मीटर और एकड़ में भूमि क्षेत्रफल बदलें।"
                    : "Convert land measurements between Kattha, Decimal, Sq.Ft, Sq.Meter, and Acre."}
                </Text>

                <View style={[styles.calcContentWrap, isDesktop && styles.calcContentWrapDesktop]}>
                  <View style={[styles.calcFormSide, isDesktop && styles.calcFormSideDesktop]}>
                    {/* Area Unit Selector */}
                    <View style={styles.formGroup}>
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

                      <View style={styles.calcInputWrap}>
                        <TextInput
                          accessibilityLabel={t(language, "insights_area_label") || "Land Area"}
                          style={styles.calcInput}
                          keyboardType="decimal-pad"
                          value={calcAreaValue}
                          onChangeText={setCalcAreaValue}
                          placeholder="0"
                          placeholderTextColor="#94A3B8"
                          selectionColor="#14263E"
                        />
                        <View style={styles.calcInputUnitBadge}>
                          <Text style={styles.calcInputUnit}>
                            {calcUnit === "kattha"
                              ? language === "hi"
                                ? "कट्ठा · पटना मानक"
                                : "Kattha · Patna ref."
                              : calcUnit === "decimal"
                                ? language === "hi"
                                  ? "डिसमिल · 435.6 sq.ft"
                                  : "Decimal · 435.6 sq.ft"
                                : language === "hi"
                                  ? "वर्गफ़ीट"
                                  : "Sq.Ft"}
                          </Text>
                        </View>
                      </View>
                      <View style={styles.calcHintRow}>
                        <MaterialIcons name="info-outline" size={14} color="#536174" />
                        <Text style={styles.calcHintNote}>
                          {language === "hi"
                            ? "कट्ठा ज़िले के अनुसार बदलता है (पटना संदर्भ: 1,361.25 वर्गफ़ीट)।"
                            : "Kattha varies by district; 1,361.25 sq.ft is the Patna reference."}
                        </Text>
                      </View>
                    </View>
                  </View>

                  {/* Converted Unit Results Grid */}
                  <View style={[styles.resultsBox, isDesktop && styles.resultsBoxDesktop]}>
                    <View style={styles.resultHighlightRow}>
                      <Text style={styles.resultLabel}>
                        {t(language, "insights_est_market_val") || "Converted Area (Sq.Ft)"}
                      </Text>
                      <Text style={styles.resultValBig}>
                        {Math.round(areaInSqFt).toLocaleString("en-IN")} sq.ft
                      </Text>
                    </View>

                    <View style={styles.resultTileGrid}>
                      <View style={styles.resultTile}>
                        <Text style={styles.resultTileLabel}>
                          {language === "hi" ? "पटना कट्ठा" : "PATNA KATTHA"}
                        </Text>
                        <Text style={styles.resultTileVal}>{equivalentKattha.toFixed(2)} Kattha</Text>
                      </View>

                      <View style={styles.resultTile}>
                        <Text style={styles.resultTileLabel}>
                          {language === "hi" ? "डिसमिल (435.6 वर्गफ़ीट)" : "DECIMAL / DISMIL"}
                        </Text>
                        <Text style={styles.resultTileVal}>{equivalentDecimal.toFixed(2)} Decimal</Text>
                      </View>

                      <View style={styles.resultTile}>
                        <Text style={styles.resultTileLabel}>
                          {language === "hi" ? "वर्ग मीटर" : "SQ. METER"}
                        </Text>
                        <Text style={styles.resultTileVal}>{equivalentSqM.toFixed(1)} m²</Text>
                      </View>

                      <View style={styles.resultTile}>
                        <Text style={styles.resultTileLabel}>
                          {language === "hi" ? "एकड़" : "ACRE"}
                        </Text>
                        <Text style={styles.resultTileVal}>{equivalentAcre.toFixed(4)} Acre</Text>
                      </View>
                    </View>
                  </View>
                </View>
              </View>
            </View>
          )}

          {/* TAB 3: LEGAL DUE DILIGENCE GUIDE */}
          {activeMainTab === "legal" && (
            <View style={styles.tabContentBlock}>
              <View style={styles.legalHeaderCard}>
                <Text style={styles.legalTitle}>
                  {language === "hi" ? "बिहार भूमि जाँच गाइड (4 चरण)" : "4-Step Bihar Land Due Diligence Guide"}
                </Text>
                <Text style={styles.legalSub}>
                  {language === "hi"
                    ? "खरीद से पहले आधिकारिक पोर्टल और स्वतंत्र विशेषज्ञों से ज़रूरी जाँच।"
                    : "Essential independent checks on official portals before completing a property deal."}
                </Text>
              </View>

              <View style={[styles.pillarsGrid, isDesktop && styles.pillarsGridDesktop]}>
                {/* Step 1: Jamabandi & Mutation */}
                <View style={[styles.pillarCard, isDesktop && styles.pillarCardDesktop]}>
                  <View style={styles.pillarHeader}>
                    <View style={styles.pillarNumberCircle}>
                      <Text style={styles.pillarNumber}>1</Text>
                    </View>
                    <Text style={styles.pillarCardTitle}>
                      {language === "hi" ? "खाता, खेसरा, जमाबंदी व दाखिल-खारिज" : "Khata, Khesra & Jamabandi"}
                    </Text>
                  </View>
                  <Text style={styles.pillarCardDesc}>
                    {language === "hi"
                      ? "बिहार भूमि पोर्टल पर रजिस्टर-II जमाबंदी, दाखिल-खारिज और अद्यतन लगान/LPC की पुष्टि करें।"
                      : "Verify digitized Register-II Jamabandi, Khata/Khesra, mutation status, and latest LPC on Bihar's official portal."}
                  </Text>
                  <TouchableOpacity
                    accessibilityRole="link"
                    accessibilityLabel="Official portal: https://land.bihar.gov.in/landbihar/Default.aspx"
                    onPress={() => void openPortal("biharbhumi")}
                    style={styles.checkLinkBadge}
                    activeOpacity={0.82}
                  >
                    <MaterialIcons name="open-in-new" size={14} color="#FCC61C" />
                    <Text style={styles.checkLinkBadgeText}>
                      {language === "hi"
                        ? "आधिकारिक पोर्टल: land.bihar.gov.in"
                        : "Official portal: land.bihar.gov.in"}
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* Step 2: Khatiyan & Genealogy */}
                <View style={[styles.pillarCard, isDesktop && styles.pillarCardDesktop]}>
                  <View style={styles.pillarHeader}>
                    <View style={styles.pillarNumberCircle}>
                      <Text style={styles.pillarNumber}>2</Text>
                    </View>
                    <Text style={styles.pillarCardTitle}>
                      {language === "hi" ? "खतियान व सर्वे नक्शा जाँच" : "Khatiyan & Survey Maps"}
                    </Text>
                  </View>
                  <Text style={styles.pillarCardDesc}>
                    {language === "hi"
                      ? "CS/RS सर्वे नक्शे और पारिवारिक वंशावली का स्वतंत्र वकील से मिलान कराएँ ताकि हिस्सेदारी विवाद न हो।"
                      : "Have an independent lawyer check CS/RS survey records and family genealogy to rule out shared title claims."}
                  </Text>
                  <View style={styles.checkBadge}>
                    <MaterialIcons name="gavel" size={14} color="#14263E" />
                    <Text style={styles.checkBadgeText}>
                      {language === "hi" ? "स्वतंत्र कानूनी समीक्षा अनुशंसित" : "Independent Legal Check Advised"}
                    </Text>
                  </View>
                </View>

                {/* Step 3: Boundaries & Site Inspection */}
                <View style={[styles.pillarCard, isDesktop && styles.pillarCardDesktop]}>
                  <View style={styles.pillarHeader}>
                    <View style={styles.pillarNumberCircle}>
                      <Text style={styles.pillarNumber}>3</Text>
                    </View>
                    <Text style={styles.pillarCardTitle}>
                      {language === "hi" ? "चौहद्दी, रास्ता व साइट विज़िट" : "Boundaries & On-Site Check"}
                    </Text>
                  </View>
                  <Text style={styles.pillarCardDesc}>
                    {language === "hi"
                      ? "दस्तावेज़ की चौहद्दी व सड़क की चौड़ाई का मौके पर मिलान करें। MalikSe केवल आंतरिक समीक्षा करता है।"
                      : "Inspect plot boundaries (Chauhaddi) and road width against the deed on-site. MalikSe provides internal review only."}
                  </Text>
                  <View style={styles.checkBadge}>
                    <MaterialIcons name="location-on" size={14} color="#14263E" />
                    <Text style={styles.checkBadgeText}>
                      {language === "hi" ? "मौके पर भौतिक मिलान करें" : "Physical & Boundary Check"}
                    </Text>
                  </View>
                </View>

                {/* Step 4: Deeds & Encumbrances */}
                <View style={[styles.pillarCard, isDesktop && styles.pillarCardDesktop]}>
                  <View style={styles.pillarHeader}>
                    <View style={styles.pillarNumberCircle}>
                      <Text style={styles.pillarNumber}>4</Text>
                    </View>
                    <Text style={styles.pillarCardTitle}>
                      {language === "hi" ? "रजिस्ट्री व भार प्रमाण पत्र (EC)" : "Deeds & Encumbrances (EC)"}
                    </Text>
                  </View>
                  <Text style={styles.pillarCardDesc}>
                    {language === "hi"
                      ? "प्रमाणित रजिस्ट्री प्रतियों और भार प्रमाण पत्र की जाँच बिहार ई-निबंधन पोर्टल पर करें।"
                      : "Request certified deed copies and encumbrance certificates on Bihar's official eNibandhan portal."}
                  </Text>
                  <TouchableOpacity
                    accessibilityRole="link"
                    accessibilityLabel="Official portal: https://enibandhan.bihar.gov.in/"
                    onPress={() => void openPortal("enibandhan")}
                    style={styles.checkLinkBadge}
                    activeOpacity={0.82}
                  >
                    <MaterialIcons name="open-in-new" size={14} color="#FCC61C" />
                    <Text style={styles.checkLinkBadgeText}>
                      {language === "hi"
                        ? "आधिकारिक पोर्टल: enibandhan.bihar.gov.in"
                        : "Official portal: enibandhan.bihar.gov.in"}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          )}

          {/* ================= 4. DISCLAIMER & OFFICIAL PORTALS ================= */}
          <View style={{ marginBottom: 14 }}>
            <GovernmentDisclaimerCard compact includeSurveySource showEstimatesNote />
          </View>

          {/* ================= 5. BOTTOM ACTION CALLOUT ================= */}
          <View style={styles.bottomBanner}>
            <View style={styles.bottomBannerContent}>
              <View style={styles.bannerIconWrap}>
                <MaterialIcons name="map" size={26} color="#14263E" />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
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
                  {t(language, "insights_btn_explore") || "Browse listings"}
                </Text>
                <MaterialIcons name="arrow-forward" size={16} color="#FCC61C" />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.bannerPostBtn}
                onPress={() => router.push("/listing/create")}
                activeOpacity={0.8}
              >
                <MaterialIcons name="add" size={17} color="#14263E" />
                <Text style={styles.bannerPostBtnText}>
                  {t(language, "insights_btn_post") || "Post your property"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </ScrollView>

      {/* Floating Dock Navigation on Web / Bottom Bar on Mobile */}
      <BottomNav />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#F7F4EC",
  },
  scrollContainer: {
    paddingBottom: 104,
  },
  heroHeader: {
    backgroundColor: "#14263E",
    borderBottomLeftRadius: 34,
    borderBottomRightRadius: 34,
    overflow: "hidden",
  },
  heroSun: {
    position: "absolute",
    width: 178,
    height: 178,
    borderRadius: 89,
    right: -52,
    top: -58,
    backgroundColor: "#FCC61C",
  },
  heroRay: {
    position: "absolute",
    width: 74,
    height: 210,
    borderRadius: 40,
    right: 62,
    top: 70,
    backgroundColor: "#1C3556",
    transform: [{ rotate: "-30deg" }],
  },
  heroInner: {
    width: "100%",
    maxWidth: 1080,
    alignSelf: "center",
    paddingHorizontal: 18,
    paddingBottom: 18,
    gap: 12,
  },
  heroToolbar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  heroBrand: {
    flex: 1,
    minWidth: 0,
  },
  heroIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  langPill: {
    height: 36,
    minWidth: 42,
    paddingHorizontal: 11,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.14)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.22)",
    alignItems: "center",
    justifyContent: "center",
  },
  langPillText: {
    color: "#FFFFFF",
    fontFamily: "ManropeBold",
    fontSize: 12.5,
  },
  heroTitleGroup: {
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.16)",
    gap: 5,
  },
  heroTitle: {
    color: "#FFFFFF",
    fontFamily: "Fraunces",
    fontSize: 25,
    lineHeight: 31,
  },
  heroSubtitle: {
    color: "rgba(255,255,255,0.82)",
    fontFamily: "Manrope",
    fontSize: 13.5,
    lineHeight: 19,
  },
  container: {
    width: "100%",
    maxWidth: 1080,
    alignSelf: "center",
    paddingHorizontal: 16,
    paddingTop: 16,
  },

  /* 1. Key Metrics */
  metricsRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 14,
  },
  metricCard: {
    flex: 1,
    minWidth: 0,
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: "#DEDCD5",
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
    marginBottom: 14,
  },
  segmentTrack: {
    flexDirection: "row",
    backgroundColor: "#EBE7DC",
    borderWidth: 1,
    borderColor: "#DEDCD5",
    padding: 4,
    borderRadius: 16,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 42,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 12,
  },
  segmentBtnActive: {
    backgroundColor: "#14263E",
  },
  segmentBtnText: {
    flexShrink: 1,
    fontSize: 12.5,
    fontWeight: "700",
    color: "#536174",
  },
  segmentBtnTextActive: {
    color: "#FFFFFF",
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
    paddingHorizontal: 16,
    borderRadius: 9999,
    backgroundColor: AppTheme.colors.cardSolid,
    borderWidth: 1,
    borderColor: AppTheme.colors.border,
    marginRight: 8,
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
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#DEDCD5",
    padding: 18,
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
    fontSize: 13,
    color: "#536174",
    fontWeight: "700",
    marginTop: 3,
  },
  catalystRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    marginBottom: 12,
  },
  catalystText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    color: "#1E293B",
    fontWeight: "600",
  },
  tipStrip: {
    backgroundColor: "#F7F4EC",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E4DFD4",
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 3,
    marginBottom: 14,
  },
  tipLabel: {
    fontSize: 10.5,
    fontWeight: "800",
    color: "#14263E",
    letterSpacing: 0.6,
  },
  tipText: {
    fontSize: 12.5,
    lineHeight: 18,
    color: "#334155",
    fontWeight: "600",
  },
  corridorActionRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
  },
  browseCorridorBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#14263E",
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: 9999,
  },
  browseCorridorBtnText: {
    color: "#FCC61C",
    fontSize: 12.5,
    fontWeight: "800",
  },

  /* Calculator Styles */
  calcCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#DEDCD5",
    padding: 18,
  },
  calcHeading: {
    fontFamily: "ManropeBold",
    fontSize: 18,
    color: "#14263E",
    marginBottom: 4,
  },
  calcSubHeading: {
    fontSize: 13,
    color: "#536174",
    marginBottom: 16,
    lineHeight: 19,
  },
  calcContentWrap: {
    gap: 16,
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
    gap: 10,
  },
  formLabel: {
    fontSize: 13,
    fontWeight: "800",
    color: "#14263E",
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
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    marginBottom: 8,
  },
  unitSwitcher: {
    flexDirection: "row",
    backgroundColor: "#EBE7DC",
    borderWidth: 1,
    borderColor: "#DEDCD5",
    padding: 4,
    borderRadius: 12,
    gap: 4,
  },
  unitBtn: {
    flex: 1,
    minHeight: 38,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 9,
  },
  unitBtnActive: {
    backgroundColor: "#14263E",
  },
  unitBtnText: {
    fontSize: 12.5,
    color: "#536174",
    fontWeight: "700",
  },
  unitBtnTextActive: {
    color: "#FCC61C",
    fontWeight: "800",
  },
  calcInputWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FFFFFF",
    borderWidth: 1.5,
    borderColor: "#D6D1C4",
    borderRadius: 14,
    paddingLeft: 14,
    paddingRight: 8,
    minHeight: 52,
  },
  calcHintRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
    paddingTop: 2,
  },
  calcHintNote: {
    flex: 1,
    fontSize: 12,
    color: "#536174",
    lineHeight: 17,
  },
  calcInput: {
    flex: 1,
    minWidth: 0,
    height: 48,
    paddingVertical: 0,
    fontSize: 18,
    fontWeight: "800",
    color: "#14263E",
    outlineStyle: "none" as any,
  },
  calcInputUnitBadge: {
    backgroundColor: "#F7F4EC",
    borderWidth: 1,
    borderColor: "#DEDCD5",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
  },
  calcInputUnit: {
    fontSize: 12,
    color: "#14263E",
    fontWeight: "700",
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
    backgroundColor: "#F7F4EC",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#DEDCD5",
    padding: 14,
    gap: 12,
    width: "100%",
  },
  resultsBoxDesktop: {
    width: "48%",
  },
  resultHighlightRow: {
    backgroundColor: "#14263E",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  resultLabel: {
    fontSize: 13.5,
    fontWeight: "700",
    color: "#FFFFFF",
    flexShrink: 1,
  },
  resultValBig: {
    fontSize: 20,
    fontWeight: "900",
    color: "#FCC61C",
    letterSpacing: -0.4,
  },
  resultTileGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  resultTile: {
    flexGrow: 1,
    flexBasis: "47%",
    minWidth: 125,
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#DEDCD5",
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 3,
  },
  resultTileLabel: {
    fontSize: 10.5,
    fontWeight: "800",
    color: "#536174",
    letterSpacing: 0.4,
  },
  resultTileVal: {
    fontSize: 14.5,
    fontWeight: "800",
    color: "#14263E",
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
  legalHeaderCard: {
    marginBottom: 14,
    paddingHorizontal: 2,
    gap: 4,
  },
  legalTitle: {
    fontFamily: "ManropeBold",
    fontSize: 18,
    color: "#14263E",
  },
  legalSub: {
    fontSize: 13,
    color: "#536174",
    lineHeight: 18.5,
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
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#DEDCD5",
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
    backgroundColor: "#FFF1C0",
    borderWidth: 1,
    borderColor: "rgba(252,198,28,0.45)",
    justifyContent: "center",
    alignItems: "center",
  },
  pillarNumber: {
    fontSize: 13,
    fontWeight: "800",
    color: "#14263E",
  },
  pillarCardTitle: {
    flex: 1,
    fontFamily: "ManropeBold",
    fontSize: 15.5,
    color: "#14263E",
  },
  pillarCardDesc: {
    fontSize: 13,
    color: "#536174",
    lineHeight: 19.5,
    marginBottom: 12,
  },
  checkBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#F7F4EC",
    alignSelf: "flex-start",
    maxWidth: "100%",
    paddingVertical: 7,
    paddingHorizontal: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#DEDCD5",
  },
  checkBadgeText: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: "700",
    color: "#14263E",
  },
  checkLinkBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#14263E",
    alignSelf: "flex-start",
    maxWidth: "100%",
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  checkLinkBadgeText: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: "700",
    color: "#FCC61C",
  },

  /* Bottom Banner */
  bottomBanner: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#DEDCD5",
    padding: 18,
    marginTop: 4,
  },
  bottomBannerContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginBottom: 16,
  },
  bannerIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: "#FFF1C0",
    justifyContent: "center",
    alignItems: "center",
  },
  bannerTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: "#14263E",
  },
  bannerSub: {
    fontSize: 13,
    color: "#536174",
    marginTop: 3,
    lineHeight: 18,
  },
  bannerBtnGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flexWrap: "wrap",
  },
  bannerExploreBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#14263E",
    paddingVertical: 11,
    paddingHorizontal: 18,
    borderRadius: 9999,
  },
  bannerExploreBtnText: {
    color: "#FCC61C",
    fontSize: 13,
    fontWeight: "800",
  },
  bannerPostBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#FCC61C",
    paddingVertical: 11,
    paddingHorizontal: 16,
    borderRadius: 9999,
  },
  bannerPostBtnText: {
    color: "#14263E",
    fontSize: 12.5,
    fontWeight: "800",
  },
});
