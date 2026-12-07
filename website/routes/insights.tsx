import BiharCorridors from "../components/BiharCorridors";
import LandChecks from "../components/LandChecks";
import { Link, useSearchParams } from "react-router-dom";
import "./InsightsNextSteps.css";
import BiharAreaConverter from "../components/BiharAreaConverter";
import { FONT_BODY, FONT_DISPLAY } from "../constants/typography";
import { AppTheme } from "../constants/theme";
import React from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  useWindowDimensions,
} from "react-native";
import { MaterialIcons } from "@/web/icons";
import AppHeader from "../components/AppHeader";
import GovernmentDisclaimerCard from "../components/GovernmentDisclaimerCard";
import WebFooter from "../components/WebFooter";
import { useLanguageStore } from "../src/store/languageStore";
import { t } from "../src/i18n/translations";

export default function InsightsScreen() {
  const { language } = useLanguageStore();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 860;
  const isMobile = width < 640;

  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get("tab");
  const activeMainTab = tab === "calculator" || tab === "legal" ? tab : "rates";
  const setActiveMainTab = (next: "rates" | "calculator" | "legal") => {
    const params = new URLSearchParams(searchParams);
    if (next === "rates") params.delete("tab");
    else params.set("tab", next);
    setSearchParams(params, { replace: true, preventScrollReset: true });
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
        <View style={[styles.container, isMobile && styles.containerMobile]}>
          <View style={[styles.pageHeader, isMobile && styles.pageHeaderMobile]}>
            <View pointerEvents="none" accessible={false} style={[styles.headerWatermarkStripe, isMobile && styles.headerWatermarkStripeMobile]} />
            <View pointerEvents="none" accessible={false} style={[styles.headerWatermarkSun, isMobile && styles.headerWatermarkSunMobile]} />
            <Text accessibilityRole="header" style={[styles.pageTitle, isMobile && styles.pageTitleMobile]}>
              {t(language, "insights_page_title") || "Land Reference & Tools"}
            </Text>
            <Text style={styles.pageSubtitle}>
              {t(language, "insights_page_subtitle") ||
                "Bihar area unit converter, corridor explorer & official portal guide"}
            </Text>
          </View>

          <View style={[styles.overview, isDesktop && styles.overviewDesktop, isMobile && { gap: 9, marginBottom: 12 }]}>
            <View style={styles.disclosure}>
              <GovernmentDisclaimerCard showEstimatesNote compact variant="reference" />
            </View>
            <View style={[styles.metricsRow, isDesktop && styles.metricsColumn]}>
              <View style={styles.metricCard}>
                <View style={styles.metricCaption}>
                  <MaterialIcons name="place" size={15} color="#14263E" />
                  <Text style={styles.metricLabel}>{language === "hi" ? "बिहार में कवरेज" : "Bihar coverage"}</Text>
                </View>
                <View style={styles.metricHeaderRow}>
                  <Text style={styles.metricValue}>38</Text>
                  <Text style={styles.metricUnit}>{language === "hi" ? "ज़िले" : "districts"}</Text>
                </View>
              </View>
              <View style={[styles.metricCard, styles.metricReference]}>
                <View style={styles.metricCaption}>
                  <MaterialIcons name="straighten" size={15} color="#14263E" />
                  <Text style={styles.metricLabel}>{language === "hi" ? "पटना कट्ठा संदर्भ" : "Patna Kattha reference"}</Text>
                </View>
                <View style={styles.metricHeaderRow}>
                  <Text style={styles.metricValue}>1,361.25</Text>
                  <Text style={styles.metricUnit}>{language === "hi" ? "वर्ग फ़ीट" : "sq ft"}</Text>
                </View>
                <Text style={styles.metricUnit}>{language === "hi" ? "स्थानीय माप अलग हो सकते हैं" : "Varies locally"}</Text>
              </View>
            </View>
          </View>

          {/* ================= 2. MAIN SECTION SEGMENT PILLS ================= */}
          <View style={[styles.segmentWrap, isMobile && { marginBottom: 14 }]}>
            <View style={[styles.segmentTrack, isMobile && { gap: 3 }]}>
              <TouchableOpacity
                style={[styles.segmentBtn, isMobile && styles.segmentBtnMobile, activeMainTab === "rates" && styles.segmentBtnActive]}
                accessibilityRole="button"
                accessibilityLabel={t(language, "insights_tab_rates")}
                accessibilityState={{ selected: activeMainTab === "rates" }}
                onPress={() => setActiveMainTab("rates")}
                activeOpacity={0.8}
              >
                <MaterialIcons
                  name="explore"
                  size={18}
                  color={activeMainTab === "rates" ? "#805C00" : "#526174"}
                />
                <Text style={[styles.segmentBtnText, activeMainTab === "rates" && styles.segmentBtnTextActive]}>
                  {isMobile ? (language === "hi" ? "कॉरिडोर" : "Corridors") : (t(language, "insights_tab_rates") || "Bihar Corridors")}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.segmentBtn, isMobile && styles.segmentBtnMobile, activeMainTab === "calculator" && styles.segmentBtnActive]}
                accessibilityRole="button"
                accessibilityLabel={t(language, "insights_tab_calc")}
                accessibilityState={{ selected: activeMainTab === "calculator" }}
                onPress={() => setActiveMainTab("calculator")}
                activeOpacity={0.8}
              >
                <MaterialIcons
                  name="calculate"
                  size={18}
                  color={activeMainTab === "calculator" ? "#805C00" : "#526174"}
                />
                <Text style={[styles.segmentBtnText, activeMainTab === "calculator" && styles.segmentBtnTextActive]}>
                  {isMobile ? (language === "hi" ? "क्षेत्रफल गणक" : "Converter") : (t(language, "insights_tab_calc") || "Area Converter & MVR Guide")}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.segmentBtn, isMobile && styles.segmentBtnMobile, activeMainTab === "legal" && styles.segmentBtnActive]}
                accessibilityRole="button"
                accessibilityLabel={t(language, "insights_tab_legal")}
                accessibilityState={{ selected: activeMainTab === "legal" }}
                onPress={() => setActiveMainTab("legal")}
                activeOpacity={0.8}
              >
                <MaterialIcons
                  name="verified-user"
                  size={18}
                  color={activeMainTab === "legal" ? "#805C00" : "#526174"}
                />
                <Text style={[styles.segmentBtnText, activeMainTab === "legal" && styles.segmentBtnTextActive]}>
                  {isMobile ? (language === "hi" ? "भूमि जाँच" : "Land checks") : (t(language, "insights_tab_legal") || "Due Diligence Guide")}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* ================= 3. TAB CONTENT ================= */}
          {activeMainTab === "rates" && <BiharCorridors hindi={language === "hi"} compact={isMobile} />}

          {activeMainTab === "calculator" && (
            <View style={styles.tabContentBlock}>
              <BiharAreaConverter hindi={language === "hi"} />
            </View>
          )}

          {activeMainTab === "legal" && <LandChecks hindi={language === "hi"} />}

          <section className="insights-next" aria-labelledby="insights-next-title">
            <div className="insights-next-feature">
              <h2 id="insights-next-title" style={{ fontFamily: FONT_DISPLAY }}>
                {language === "hi" ? "बिहार में ज़मीन खोजें" : "Find land across Bihar"}
              </h2>
              <p>{language === "hi" ? "समीक्षित प्लॉट नक्शे पर देखें।" : "Browse reviewed plots on the map."}</p>
              <Link className="insights-next-primary" to="/search?type=land">
                {language === "hi" ? "नक्शा खोलें" : "Open the map"}
                <MaterialIcons name="arrow-forward" size={18} color="#14263E" />
              </Link>
            </div>
            <div className="insights-next-links">
              <Link to="/listing-review-terms">
                <span className="insights-next-icon"><MaterialIcons name="fact-check" size={20} color="#14263E" /></span>
                <span>
                  <strong>{language === "hi" ? "लिस्टिंग की समीक्षा कैसे होती है" : "How listing review works"}</strong>
                  <small>{language === "hi" ? "जानें कौन जाँच करता है और आगे क्या होता है।" : "See who reviews listings and what happens next."}</small>
                </span>
                <MaterialIcons name="arrow-forward" size={16} color="#526174" />
              </Link>
              <Link to="/post">
                <span className="insights-next-icon"><MaterialIcons name="add" size={20} color="#14263E" /></span>
                <span>
                  <strong>{language === "hi" ? "अपनी प्रॉपर्टी पोस्ट करें" : "Post your property"}</strong>
                  <small>{language === "hi" ? "स्थान, फ़ोटो और प्रॉपर्टी की जानकारी जोड़ें।" : "Add the location, photos, and property details."}</small>
                </span>
                <MaterialIcons name="arrow-forward" size={16} color="#526174" />
              </Link>
            </div>
          </section>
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

  pageHeader: {
    position: "relative",
    overflow: "hidden",
    backgroundColor: "#14263E",
    borderRadius: 22,
    paddingHorizontal: 28,
    paddingVertical: 24,
    marginBottom: 18,
    gap: 6,
  },
  containerMobile: { width: "100%", paddingHorizontal: 14, paddingTop: 14 },
  pageHeaderMobile: { paddingHorizontal: 15, paddingVertical: 15, borderRadius: 14, marginBottom: 12 },
  headerWatermarkStripe: {
    position: "absolute",
    top: -44,
    right: 87,
    width: 96,
    height: 238,
    borderRadius: 48,
    backgroundColor: "#1C3556",
    transform: [{ rotate: "-32deg" }],
  },
  headerWatermarkStripeMobile: { right: 18, width: 62, opacity: 0.7 },
  headerWatermarkSun: {
    position: "absolute",
    top: -101,
    right: -43,
    width: 205,
    height: 205,
    borderRadius: 103,
    backgroundColor: "#FCC61C",
  },
  headerWatermarkSunMobile: {
    top: -74,
    right: -53,
    width: 150,
    height: 150,
    borderRadius: 75,
    opacity: 0.22,
  },
  pageTitle: {
    fontFamily: FONT_DISPLAY,
    fontSize: 38,
    lineHeight: 44,
    fontWeight: "600",
    color: "#FFFFFF",
  },
  pageTitleMobile: { fontSize: 25, lineHeight: 30 },
  pageSubtitle: {
    fontFamily: FONT_BODY,
    color: "#DFE6F0",
    fontSize: 14,
    lineHeight: 21,
  },
  overview: { gap: 12, marginBottom: 18 },
  overviewDesktop: { flexDirection: "row", alignItems: "stretch" },
  disclosure: { flex: 1, minWidth: 0 },
  metricsRow: { flexDirection: "row", gap: 8 },
  metricsColumn: { flexDirection: "column", width: 230 },
  metricCard: {
    flex: 1,
    minWidth: 0,
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: "#E0E5EB",
  },
  metricReference: { backgroundColor: "#FFF8E1", borderColor: "#EAD7A4" },
  metricCaption: { flexDirection: "row", alignItems: "center", gap: 5 },
  metricHeaderRow: {
    flexDirection: "row",
    alignItems: "baseline",
    flexWrap: "wrap",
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
    flexShrink: 1,
    lineHeight: 16,
  },

  /* 2. Main Section Segment Pills */
  segmentWrap: {
    marginBottom: 20,
  },
  segmentTrack: {
    flexDirection: "row",
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DFE5ED",
    borderRadius: 12,
  },
  segmentBtn: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 46,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderBottomWidth: 3,
    borderBottomColor: "transparent",
    borderRadius: 10,
  },
  segmentBtnMobile: { flexDirection: "column", paddingHorizontal: 3, paddingVertical: 6, gap: 2 },
  segmentBtnActive: { backgroundColor: "#FFFAEB", borderBottomColor: "#D39E16" },
  segmentBtnText: { fontSize: 12, textAlign: "center", fontWeight: "600", color: "#526174", flexShrink: 1 },
  segmentBtnTextActive: { color: "#14263E", fontWeight: "800" },

  tabContentBlock: {
    marginBottom: 24,
  },

});
