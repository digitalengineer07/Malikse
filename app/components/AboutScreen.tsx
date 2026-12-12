import { MaterialIcons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { useIsFocused, useRouter, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import React, { useState } from "react";
import { Image, Linking, Pressable, Share, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { localizeRole, useL } from "../src/i18n/localize";
import { useAuthStore } from "../src/store/authStore";
import { dashboardRoutes } from "../src/utils/accountRoutes";
import { websiteUrl } from "../src/utils/websiteUrl";
import AccountArtworkFooter from "./AccountArtworkFooter";
import { BrandLockup } from "./BrandLockup";
import GovernmentDisclaimerCard from "./GovernmentDisclaimerCard";
import NotificationBell from "./NotificationBell";
import { WorkflowScreen } from "./WorkflowUI";

type IconName = React.ComponentProps<typeof MaterialIcons>["name"];

export default function AboutScreen() {
  const router = useRouter();
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { language, tx } = useL();
  const user = useAuthStore(state => state.user);
  const [linkError, setLinkError] = useState("");

  const appVersion = Constants.expoConfig?.version || "3.1.5";
  const roleLabel = user ? localizeRole(user.role, language) : null;

  const openExternal = (url: string, fallbackMessage: string) => {
    setLinkError("");
    void Linking.openURL(url).catch(() => setLinkError(fallbackMessage));
  };

  const shareApp = () => {
    setLinkError("");
    void Share.share({
      message: tx(
        `Explore verified properties directly from owners on MalikSe (v${appVersion}): ${websiteUrl("/")}`,
        `MalikSe (v${appVersion}) पर सीधे मालिकों से सत्यापित प्रॉपर्टी देखें: ${websiteUrl("/")}`
      ),
    }).catch(() => { });
  };

  const highlights: { icon: IconName; title: string; detail: string }[] = [
    {
      icon: "verified-user",
      title: tx("Reviewed listings", "समीक्षित लिस्टिंग"),
      detail: tx(
        "Staff check KYC IDs, submitted docs, map pins & site visits when applicable. Verified reflects review, not legal title.",
        "टीम KYC पहचान, जमा कागज़ात, लोकेशन पिन व लागू होने पर साइट विज़िट जांचती है। सत्यापित बैज कानूनी हक़ की गारंटी नहीं है।"
      ),
    },
    {
      icon: "handshake",
      title: tx("Verified Real Estate", "सत्यापित रियल एस्टेट"),
      detail: tx(
        "Direct owner-to-buyer property discovery, revenue record verification, and advisor-guided chat.",
        "सीधे मालिक-खरीदार प्रॉपर्टी खोज, राजस्व अभिलेख जांच और सलाहकार-सहायता प्राप्त चैट।"
      ),
    },
    {
      icon: "language",
      title: tx("Simple bilingual UI", "सरल द्विभाषी ऐप"),
      detail: tx(
        "Switch seamlessly between English and simple Hindi across listings, insights, chat, and support.",
        "लिस्टिंग, इनसाइट्स, चैट और सहायता सहित हर पेज पर अंग्रेज़ी व सरल हिंदी चुनें।"
      ),
    },
    {
      icon: "support-agent",
      title: tx("Dedicated support", "समर्पित सहायता"),
      detail: tx(
        "Reach the MalikSe team anytime for account help, KYC verification queries, site visits, or listing support.",
        "खाते, KYC जांच, साइट विज़िट या लिस्टिंग से जुड़ी किसी भी मदद के लिए MalikSe टीम से जुड़ें।"
      ),
    },
  ];

  const links: { icon: IconName; title: string; subtitle: string; onPress: () => void }[] = [
    {
      icon: "public",
      title: tx("MalikSe website", "MalikSe वेबसाइट"),
      subtitle: websiteUrl("/").replace(/^https?:\/\//, ""),
      onPress: () => openExternal(websiteUrl("/"), tx("Could not open the MalikSe website.", "MalikSe वेबसाइट खुल नहीं सकी।")),
    },
    {
      icon: "support-agent",
      title: user?.role === "admin" ? tx("Support inbox", "सहायता इनबॉक्स") : tx("Help & support", "मदद और सहायता"),
      subtitle: user?.role === "admin"
        ? tx("Review & reply to support tickets", "सहायता अनुरोध देखें और जवाब दें")
        : tx("Talk to the MalikSe team", "MalikSe टीम से बात करें"),
      onPress: () => {
        setLinkError("");
        if (user?.role === "admin") router.navigate("/support" as Href);
        else openExternal(websiteUrl("/support"), tx("Could not open support page.", "सहायता पेज खुल नहीं सका।"));
      },
    },
    {
      icon: "mail-outline",
      title: tx("Support email", "सहायता ईमेल"),
      subtitle: "support@malikse.com",
      onPress: () => openExternal(
        "mailto:support@malikse.com",
        tx("Email us at support@malikse.com from your mail app.", "हमें अपने ईमेल ऐप से support@malikse.com पर लिखें।")
      ),
    },
    {
      icon: "lock-outline",
      title: tx("Privacy policy", "प्राइवेसी पॉलिसी"),
      subtitle: tx("How MalikSe handles your data", "डेटा सुरक्षा और प्राइवेसी जानकारी"),
      onPress: () => openExternal(websiteUrl("/privacy-policy"), tx("Could not open the privacy policy.", "प्राइवेसी पॉलिसी खुल नहीं सकी।")),
    },
    {
      icon: "gavel",
      title: tx("Terms & conditions", "नियम एवं शर्तें"),
      subtitle: tx("Platform usage & conduct rules", "प्लेटफ़ॉर्म उपयोग व आचरण नियम"),
      onPress: () => openExternal(websiteUrl("/terms-and-conditions"), tx("Could not open terms & conditions.", "नियम एवं शर्तें खुल नहीं सकीं।")),
    },
    {
      icon: "delete-outline",
      title: tx("Account & data deletion", "खाता और डेटा हटाना"),
      subtitle: tx("Request permanent account removal", "स्थायी खाता विलोपन का अनुरोध करें"),
      onPress: () => {
        setLinkError("");
        if (user) router.push("/delete-account" as Href);
        else openExternal(websiteUrl("/delete-account"), tx("Could not open account deletion page.", "खाता हटाने का पेज खुल नहीं सका।"));
      },
    },
  ];

  const header = (
    <View style={[styles.header, { paddingTop: insets.top + 14 }]}>
      {focused && <StatusBar style="light" />}
      <View pointerEvents="none" style={styles.heroSun} />
      <View pointerEvents="none" style={styles.heroRay} />
      <View style={styles.headerInner}>
        <View style={styles.toolbar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tx("Go back", "पीछे जाएं")}
            style={styles.headerButton}
            onPress={() => router.canGoBack() ? router.back() : router.replace("/(tabs)/profile" as Href)}
          >
            <MaterialIcons name="arrow-back" size={21} color="#fff" />
          </Pressable>
          <BrandLockup style={styles.brand} />
          <NotificationBell />
        </View>
        <View style={styles.heroTitleGroup}>
          <View style={styles.heroTitleCopy}>
            <View style={styles.heroTitleRow}>
              <View pointerEvents="none" style={styles.heroEmblem}>
                <MaterialIcons name="info-outline" size={21} color="#FCC61C" />
              </View>
              <Text accessibilityRole="header" style={styles.headerTitle}>{tx("About MalikSe", "MalikSe के बारे में")}</Text>
            </View>
            <Text style={styles.headerDescription}>
              {tx("Platform overview, key features, and helpful links.", "प्लेटफ़ॉर्म जानकारी, मुख्य विशेषताएं और उपयोगी लिंक।")}
            </Text>
          </View>
        </View>
      </View>
    </View>
  );

  return (
    <View style={styles.screen}>
      <WorkflowScreen title={tx("About MalikSe", "MalikSe के बारे में")} header={header} contentStyle={styles.scrollContent} backgroundColor={creamSurface}>
        <View style={styles.versionCard}>
          <View style={styles.brandShowcase}>
            <View style={styles.appIconFrame}>
              <Image source={require("../assets/images/icon.png")} style={styles.appIconImage} resizeMode="cover" accessible={false} />
            </View>
            <View style={styles.brandCopy}>
              <Text style={styles.brandName}>MalikSe.</Text>
              <Text style={styles.brandTagline}>
                {tx("Trusted real estate · Direct from owner", "भरोसेमंद प्रॉपर्टी · सीधे मालिक से सौदा")}
              </Text>
            </View>
          </View>

          <View style={styles.specGrid}>
            <View style={styles.specTile}>
              <Text style={styles.specLabel}>{tx("APP VERSION", "ऐप संस्करण")}</Text>
              <Text style={styles.specValue}>v{appVersion}</Text>
            </View>
            <View style={styles.specTile}>
              <Text style={styles.specLabel}>{tx("OPERATED BY", "संचालित संस्था")}</Text>
              <Text numberOfLines={1} style={styles.specValue}>AgHomesIndia</Text>
            </View>
            <View style={styles.specTile}>
              <Text style={styles.specLabel}>{tx("CATEGORY", "श्रेणी")}</Text>
              <Text numberOfLines={1} style={styles.specValue}>{tx("Real Estate", "रियल एस्टेट")}</Text>
            </View>
            <View style={styles.specTile}>
              <Text style={styles.specLabel}>{tx("LANGUAGES", "भाषाएं")}</Text>
              <Text numberOfLines={1} style={styles.specValue}>{tx("English · हिंदी", "अंग्रेज़ी · हिंदी")}</Text>
            </View>
            {roleLabel && (
              <View style={[styles.specTile, styles.roleSpecTile]}>
                <Text style={styles.specLabel}>{tx("ACCOUNT ROLE", "खाता भूमिका")}</Text>
                <Text numberOfLines={1} style={[styles.specValue, styles.roleSpecValue]}>{roleLabel}</Text>
              </View>
            )}
          </View>

          <View style={styles.cardActions}>
            <Pressable
              accessibilityRole="button"
              onPress={shareApp}
              style={({ pressed }) => [styles.shareButton, pressed && styles.pressed]}
            >
              <MaterialIcons name="share" size={18} color="#14263E" />
              <Text style={styles.shareButtonText}>{tx("Share app", "ऐप शेयर करें")}</Text>
            </Pressable>
            {user && user.role !== "user" && (
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push(dashboardRoutes[user.role] as Href)}
                style={({ pressed }) => [styles.workspaceButton, pressed && styles.pressed]}
              >
                <MaterialIcons name="dashboard" size={18} color="#FCC61C" />
                <Text style={styles.workspaceButtonText}>{tx("Open dashboard", "डैशबोर्ड खोलें")}</Text>
              </Pressable>
            )}
          </View>
        </View>

        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionIcon}>
              <MaterialIcons name="home-work" size={20} color="#14263E" />
            </View>
            <View style={styles.sectionCopy}>
              <Text style={styles.sectionTitle}>{tx("Built for clarity & trust", "स्पष्टता और भरोसे के लिए निर्मित")}</Text>
              <Text style={styles.sectionSub}>{tx("Everything available inside MalikSe", "MalikSe ऐप की मुख्य विशेषताएं")}</Text>
            </View>
          </View>
          <View style={styles.highlightGrid}>
            {highlights.map(item => (
              <View key={item.title} style={styles.highlightTile}>
                <View style={styles.highlightIcon}>
                  <MaterialIcons name={item.icon} size={18} color="#14263E" />
                </View>
                <Text style={styles.highlightTitle}>{item.title}</Text>
                <Text style={styles.highlightDetail}>{item.detail}</Text>
              </View>
            ))}
          </View>
        </View>

        <GovernmentDisclaimerCard includeSurveySource showEstimatesNote />

        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionIcon}>
              <MaterialIcons name="public" size={20} color="#14263E" />
            </View>
            <View style={styles.sectionCopy}>
              <Text style={styles.sectionTitle}>{tx("Resources & policies", "सहायता और नीतियां")}</Text>
              <Text style={styles.sectionSub}>{tx("Website, support & policy links", "वेबसाइट, सहायता और नीति लिंक")}</Text>
            </View>
          </View>
          {!!linkError && (
            <View accessibilityRole="alert" style={styles.errorBanner}>
              <Text style={styles.errorText}>{linkError}</Text>
            </View>
          )}
          <View style={styles.linkList}>
            {links.map((item, index) => (
              <Pressable
                key={item.title}
                accessibilityRole="button"
                onPress={item.onPress}
                style={({ pressed }) => [styles.linkRow, index > 0 && styles.linkSeparator, pressed && styles.pressed]}
              >
                <View style={styles.linkIcon}>
                  <MaterialIcons name={item.icon} size={20} color="#14263E" />
                </View>
                <View style={styles.linkCopy}>
                  <Text style={styles.linkTitle}>{item.title}</Text>
                  <Text numberOfLines={1} style={styles.linkSubtitle}>{item.subtitle}</Text>
                </View>
                <View style={styles.linkArrow}>
                  <MaterialIcons name="chevron-right" size={19} color="#14263E" />
                </View>
              </Pressable>
            ))}
          </View>
        </View>
      </WorkflowScreen>
      <View pointerEvents="none"><AccountArtworkFooter wavesOnly hideWhileTyping={false} /></View>
    </View>
  );
}

const navy = "#14263E";
const sun = "#FCC61C";
const sunSoft = "#FFF1C0";
const creamSurface = "#F7F4EC";
const border = "#DEDCD5";
const muted = "#536174";

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: creamSurface },
  scrollContent: { paddingBottom: 24, gap: 14 },
  header: { backgroundColor: navy, borderBottomLeftRadius: 34, borderBottomRightRadius: 34, overflow: "hidden" },
  heroSun: { position: "absolute", width: 178, height: 178, borderRadius: 89, right: -52, top: -58, backgroundColor: sun },
  heroRay: { position: "absolute", width: 74, height: 210, borderRadius: 40, right: 62, top: 70, backgroundColor: "#1C3556", transform: [{ rotate: "-30deg" }] },
  headerInner: { width: "100%", maxWidth: 1000, alignSelf: "center", paddingHorizontal: 20, paddingBottom: 18, gap: 14 },
  toolbar: { flexDirection: "row", alignItems: "center", gap: 10 },
  brand: { flex: 1, minWidth: 0 },
  headerButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" },
  heroTitleGroup: { paddingTop: 12, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.16)" },
  heroTitleRow: { flexDirection: "row", alignItems: "center", gap: 11 },
  heroTitleCopy: { gap: 6 },
  headerTitle: { flexShrink: 1, color: "#fff", fontFamily: "Fraunces", fontSize: 29, lineHeight: 35 },
  headerDescription: { color: "rgba(255,255,255,0.82)", fontFamily: "Manrope", fontSize: 13.5, lineHeight: 19 },
  heroEmblem: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.11)",
    borderWidth: 1,
    borderColor: "rgba(252,198,28,0.34)",
    alignItems: "center",
    justifyContent: "center",
  },
  versionCard: {
    backgroundColor: navy,
    borderRadius: 22,
    padding: 16,
    gap: 14,
    borderWidth: 1,
    borderColor: "rgba(252,198,28,0.26)",
    shadowColor: navy,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 14,
    elevation: 3,
  },
  brandShowcase: { flexDirection: "row", alignItems: "center", gap: 12 },
  appIconFrame: {
    width: 54,
    height: 54,
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: sun,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.3)",
  },
  appIconImage: { width: "100%", height: "100%" },
  brandCopy: { flex: 1, minWidth: 0, gap: 2 },
  brandName: { color: "#fff", fontFamily: "Fraunces", fontSize: 22, lineHeight: 27 },
  brandTagline: { color: "#D6E0EE", fontFamily: "Manrope", fontSize: 13, lineHeight: 18 },
  specGrid: { flexDirection: "row", flexWrap: "wrap", gap: 9 },
  specTile: {
    flexBasis: "46%",
    flexGrow: 1,
    minWidth: 132,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    gap: 3,
  },
  roleSpecTile: { backgroundColor: "rgba(252,198,28,0.14)", borderColor: "rgba(252,198,28,0.34)" },
  specLabel: { color: "rgba(255,255,255,0.68)", fontFamily: "ManropeBold", fontSize: 10.5, letterSpacing: 0.5 },
  specValue: { color: "#fff", fontFamily: "ManropeExtraBold", fontSize: 13.5, lineHeight: 19 },
  roleSpecValue: { color: sun },
  cardActions: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  shareButton: {
    flexGrow: 1,
    flexBasis: 140,
    minHeight: 46,
    borderRadius: 23,
    backgroundColor: sun,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    paddingHorizontal: 16,
  },
  shareButtonText: { color: navy, fontFamily: "ManropeExtraBold", fontSize: 14 },
  workspaceButton: {
    flexGrow: 1,
    flexBasis: 150,
    minHeight: 46,
    borderRadius: 23,
    backgroundColor: "rgba(255,255,255,0.12)",
    borderWidth: 1,
    borderColor: "rgba(252,198,28,0.34)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    paddingHorizontal: 16,
  },
  workspaceButtonText: { color: "#fff", fontFamily: "ManropeBold", fontSize: 14 },
  sectionCard: {
    backgroundColor: "#fff",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: border,
    padding: 16,
    gap: 14,
    shadowColor: navy,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  sectionIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: sunSoft, alignItems: "center", justifyContent: "center" },
  sectionCopy: { flex: 1, minWidth: 0, gap: 2 },
  sectionTitle: { color: navy, fontFamily: "Fraunces", fontSize: 19, lineHeight: 24 },
  sectionSub: { color: muted, fontFamily: "Manrope", fontSize: 12.5, lineHeight: 18 },
  highlightGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  highlightTile: {
    flexBasis: "46%",
    flexGrow: 1,
    minWidth: 136,
    paddingHorizontal: 11,
    paddingVertical: 13,
    gap: 6,
    borderRadius: 15,
    backgroundColor: "#FAF8F2",
    borderWidth: 1,
    borderColor: border,
  },
  highlightIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: sunSoft, alignItems: "center", justifyContent: "center" },
  highlightTitle: { color: navy, fontFamily: "ManropeExtraBold", fontSize: 13, lineHeight: 17.5 },
  highlightDetail: { color: muted, fontFamily: "Manrope", fontSize: 12, lineHeight: 17.5 },
  errorBanner: { padding: 10, borderRadius: 12, backgroundColor: "#FFF0F2", borderWidth: 1, borderColor: "#EAC3CA" },
  errorText: { color: "#A52239", fontFamily: "ManropeBold", fontSize: 12.5 },
  linkList: { borderRadius: 16, borderWidth: 1, borderColor: border, backgroundColor: "#FAF8F2", overflow: "hidden" },
  linkRow: { flexDirection: "row", alignItems: "center", gap: 11, minHeight: 60, paddingHorizontal: 12, paddingVertical: 10 },
  linkSeparator: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: border },
  linkIcon: { width: 36, height: 36, borderRadius: 11, backgroundColor: sunSoft, alignItems: "center", justifyContent: "center" },
  linkCopy: { flex: 1, minWidth: 0, gap: 2 },
  linkTitle: { color: navy, fontFamily: "ManropeBold", fontSize: 14, lineHeight: 19 },
  linkSubtitle: { color: muted, fontFamily: "Manrope", fontSize: 12.5, lineHeight: 17 },
  linkArrow: { width: 28, height: 28, borderRadius: 14, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.8 },
});
