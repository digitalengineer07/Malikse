import { BrandLockup, brandHeader } from "./BrandLockup";
import NotificationFailures from "./NotificationFailures";
import NotificationBell from "./NotificationBell";
import { marketplaceBackground } from "../constants/theme";
import React from "react";
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View, Linking, Share } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { useIsFocused, useRouter, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuthStore } from "../src/store/authStore";
import type { UserRole } from "../src/types/auth.types";
import { authService } from "../src/services/authService";
import { localizeRole, useL } from "../src/i18n/localize";
import BottomNav from "./BottomNav";

type Section = {
  title: string;
  description: string;
  route?: Href;
  icon?: React.ComponentProps<typeof MaterialIcons>["name"];
};
const icons: React.ComponentProps<typeof MaterialIcons>["name"][] = ["space-dashboard", "fact-check", "home-work", "add-home-work", "folder-open", "swap-horiz"];
const navy = "#14263E";
const yellow = "#FCC61C";
const muted = "#536174";

export default function RoleDashboard({ role, title, subtitle: _subtitle, sections = [], workspace }: {
  role: UserRole; title: string; subtitle: string; sections?: Section[]; workspace?: React.ReactElement;
}) {
  const router = useRouter();
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { user, authState } = useAuthStore();
  const { language, toggleLanguage, tx } = useL();
  const { width } = useWindowDimensions();
  const compact = width < 680;
  const cardWidth = compact ? "100%" : width < 1000 || sections.length === 2 ? "48%" : "31.8%";
  const isAdvisor = role === "advisor";
  const usesFloatingDock = ["user", "agent", "malikse"].includes(role);
  const fixedStatusInset = isAdvisor || role === "admin";
  const reviewRoute = isAdvisor ? sections[0]?.route : undefined;
  const hasAccess = authState === "AUTHENTICATED" && user?.role === role;
  const localizedRole = localizeRole(role, language);

  React.useEffect(() => {
    if (hasAccess) {
      void authService.getMe().catch(() => {});
    }
  }, [hasAccess]);

  return <View style={styles.screen}>
    {focused && <StatusBar style="light" />}
    {fixedStatusInset && <View pointerEvents="none" style={[styles.advisorStatusInset, { height: insets.top }]} />}
    <ScrollView contentContainerStyle={{ paddingBottom: hasAccess ? (usesFloatingDock ? Math.max(insets.bottom, 16) + 108 : 20) : insets.bottom + 24 }}>
      <View style={[styles.header, { paddingTop: fixedStatusInset ? 14 : insets.top + 14 }]}>
        <View style={styles.sun} pointerEvents="none" />
        <View style={styles.ray} pointerEvents="none" />
        <View style={[styles.headerInner, compact && styles.horizontalCompact]}>
          <View style={[styles.topline, hasAccess && styles.toplineWithContent]}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx("Go back", "पीछे जाएं")} style={styles.back}
              onPress={() => router.canGoBack() ? router.back() : router.replace("/home")}>
              <MaterialIcons name="arrow-back" size={22} color="#fff" />
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx("MalikSe home", "MalikSe होम")} style={styles.brand}
              onPress={() => router.replace("/home")}>
              <BrandLockup />
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={language === "en" ? "Switch language to Hindi" : "Switch language to English"}
              style={styles.language} onPress={toggleLanguage}>
              <MaterialIcons name="translate" size={16} color="#fff" />
              <Text style={styles.languageText}>{language === "en" ? "हि" : "EN"}</Text>
            </TouchableOpacity>
            {hasAccess && <NotificationBell />}
          </View>
          {hasAccess && (
            <View style={styles.titleRow}>
              <Text accessibilityRole="header" style={styles.title}>{title}</Text>
              <View style={styles.rolePill}><View style={styles.roleDot} /><Text style={styles.roleText}>{localizedRole}</Text></View>
            </View>
          )}
        </View>
      </View>
      <View style={[styles.content, compact && styles.horizontalCompact]}>
      {!hasAccess ? (
        <View style={styles.accessPanel}>
          <View style={styles.iconBox}><MaterialIcons name="lock-outline" size={24} color={navy} /></View>
          <Text accessibilityRole="header" style={styles.sectionTitle}>{tx(`Sign in as ${localizedRole}`, `${localizedRole} खाते से साइन इन करें`)}</Text>
          <Text style={styles.cardDescription}>{tx(`This dashboard is available to the ${localizedRole} role.`, `यह डैशबोर्ड केवल ${localizedRole} खाते के लिए उपलब्ध है।`)}</Text>
          <TouchableOpacity accessibilityRole="button" style={styles.primaryButton} onPress={() => router.replace("/login")}>
            <Text style={styles.buttonLabel}>{tx("Go to sign in", "साइन इन पर जाएं")}</Text><MaterialIcons name="arrow-forward" size={18} color={navy} />
          </TouchableOpacity>
        </View>
      ) : <>
      {workspace ?? <>
      <View style={styles.hero}>
        <Image source={require("../assets/saved_villa_house.jpg")} style={styles.heroBackground} resizeMode="cover" />
        <View style={styles.heroShade} />
        <View style={[styles.heroCopy, isAdvisor && styles.advisorHeroCopy]}><View style={styles.welcomeRow}><View style={styles.avatar}><Text style={styles.avatarText}>{user.name?.charAt(0).toUpperCase()}</Text></View><Text style={styles.welcome}>{tx(`Welcome, ${user.name}`, `स्वागत है, ${user.name}`)}</Text></View>
          {reviewRoute ? (
            <>
              <Text accessibilityRole="header" style={[styles.heroTitle, styles.advisorHeroTitle]}>{tx("Property reviews", "प्रॉपर्टी जांच")}</Text>
              <Text style={styles.heroDescription}>{tx("Open assigned work or revisit past decisions.", "अपने काम खोलें या पिछले निर्णय देखें।")}</Text>
              <View style={styles.accountActions}>
                <TouchableOpacity accessibilityRole="button" style={styles.primaryButton} onPress={() => router.push(reviewRoute)}>
                  <Text style={styles.buttonLabel}>{tx("Open reviews", "जांच खोलें")}</Text>
                  <MaterialIcons name="arrow-forward" size={18} color={navy} />
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="button" style={styles.advisorMarketplaceButton} onPress={() => router.replace("/home")}>
                  <Text style={[styles.buttonLabel, styles.advisorMarketplaceLabel]}>{tx("Explore properties", "प्रॉपर्टी देखें")}</Text>
                  <MaterialIcons name="north-east" size={17} color="#fff" />
                </TouchableOpacity>
              </View>
            </>
          ) : <>
            <Text style={styles.heroTitle}>{tx("A place for\nyour next chapter.", "आपके अगले कदम\nका भरोसेमंद ठिकाना।")}</Text>
            <Text style={styles.heroDescription}>{tx("Your properties, your people, and the tools you need to move forward.", "आपकी प्रॉपर्टी, आपकी टीम और आगे बढ़ने के ज़रूरी साधन।")}</Text>
            <TouchableOpacity accessibilityRole="button" style={styles.primaryButton} onPress={() => router.replace("/home")}><Text style={styles.buttonLabel}>{tx("Explore verified properties", "सत्यापित प्रॉपर्टी देखें")}</Text><MaterialIcons name="north-east" size={18} color={navy} /></TouchableOpacity>
          </>}
        </View>

      </View>
      {role === "advisor" && (
        <View style={styles.advisorCard}>
          <View style={styles.advisorCardHeader}>
            <View style={styles.iconBox}><MaterialIcons name="badge" size={22} color={navy} /></View>
            <View style={styles.advisorCodePanel}>
              <Text accessibilityRole="header" style={styles.advisorCodeLabel}>{tx("Advisor ID", "एडवाइज़र ID")}</Text>
              <Text selectable={Boolean(user.advisorCode)} style={styles.advisorCodeText}>{user.advisorCode || tx("ID unavailable", "ID उपलब्ध नहीं")}</Text>
            </View>
          </View>
          <Text style={styles.advisorCardDescription}>{tx("Share this code with sellers so they can assign their listing to you.", "यह कोड विक्रेताओं को दें ताकि वे अपनी लिस्टिंग आपसे जोड़ सकें।")}</Text>
          {Boolean(user.assignedDistricts?.length) && (
            <Text style={styles.advisorCardDescription}>{tx("Assigned districts:", "सौंपे गए ज़िले:")} {user.assignedDistricts?.join(", ")}</Text>
          )}
          {Boolean(user.advisorCode) && (
            <View style={styles.accountActions}>
              <TouchableOpacity
                accessibilityRole="button"
                style={styles.primaryButton}
                onPress={() => {
                  Share.share({ message: tx(`My MalikSe Advisor ID is ${user.advisorCode}. Enter it when posting your property on MalikSe.`, `मेरा MalikSe एडवाइज़र ID ${user.advisorCode} है। MalikSe पर प्रॉपर्टी जोड़ते समय इसे दर्ज करें।`) }).catch(() => {});
                }}
              >
                <MaterialIcons name="share" size={17} color={navy} />
                <Text style={styles.buttonLabel}>{tx("Share ID", "ID शेयर करें")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={tx("Share Advisor ID on WhatsApp", "WhatsApp पर एडवाइज़र ID भेजें")}
                style={styles.profileButton}
                onPress={() => {
                  const message = tx(`Use my MalikSe Advisor ID *${user.advisorCode}* when posting your property on MalikSe.`, `MalikSe पर प्रॉपर्टी जोड़ते समय मेरा एडवाइज़र ID *${user.advisorCode}* उपयोग करें।`);
                  Linking.openURL("https://wa.me/?text=" + encodeURIComponent(message)).catch(() => {});
                }}
              >
                <MaterialIcons name="chat" size={17} color={navy} />
                <Text style={styles.buttonLabel}>WhatsApp</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      )}
      {isAdvisor ? <Text accessibilityRole="header" style={styles.sectionTitle}>{tx("Workspace tools", "काम के विकल्प")}</Text> : <View style={styles.sectionHeading}><View><Text style={styles.eyebrow}>{tx("YOUR TOOLS", "आपके विकल्प")}</Text><Text accessibilityRole="header" style={styles.sectionTitle}>{tx("Make your next move.", "आगे की शुरुआत करें।")}</Text></View><Text style={styles.sectionNote}>{tx("Built around your role", "आपकी भूमिका के अनुसार")}</Text></View>}
      {isAdvisor ? (
        <View style={styles.advisorTools}>
          {sections.map((section, index) => (
            <TouchableOpacity
              key={section.title}
              accessibilityRole="button"
              accessibilityState={{ disabled: !section.route }}
              disabled={!section.route}
              onPress={() => section.route && router.push(section.route)}
              style={[styles.advisorTool, index === 0 && styles.advisorReviewTile]}
            >
              <View style={styles.advisorTileTop}>
                <MaterialIcons name={section.icon || (index === 0 ? "fact-check" : "home-work")} size={24} color={navy} />
                <MaterialIcons name={section.route ? "north-east" : "schedule"} size={17} color={muted} />
              </View>
              <Text style={styles.cardTitle}>{section.title}</Text>

            </TouchableOpacity>
          ))}
        </View>
      ) : (
      <View style={styles.grid}>{sections.map((section, index) => <TouchableOpacity key={section.title} accessibilityRole="button" accessibilityState={{ disabled: !section.route }} style={[styles.card, { width: cardWidth }, index === 0 && styles.primaryCard, !section.route && styles.disabledCard]} disabled={!section.route} onPress={() => section.route && router.push(section.route)}>
        <View style={styles.cardTop}><View style={[styles.iconBox, index === 0 && styles.primaryIcon]}><MaterialIcons name={icons[index % icons.length]} size={24} color={navy} /></View><Text style={styles.cardIndex}>{String(index + 1).padStart(2, "0")}</Text></View>
        <Text style={styles.cardTitle}>{section.title}</Text>
        <View style={styles.cardBottom}><Text style={styles.cardAction}>{section.route ? tx("Open workspace", "कार्यक्षेत्र खोलें") : tx("Coming later", "जल्द उपलब्ध होगा")}</Text><View style={styles.arrowCircle}><MaterialIcons name={section.route ? "north-east" : "schedule"} size={18} color="#111827" /></View></View>
      </TouchableOpacity>)}</View>
      )}
      </>}
      {role === "admin" && focused && <NotificationFailures />}
      <View style={[styles.accountBar, compact && styles.accountCompact, (isAdvisor || workspace) && styles.advisorAccount]}>
        <View style={styles.accountTop}>
          <View style={styles.accountIdentity}>
            <View style={styles.accountIcon}><MaterialIcons name="person-outline" size={24} color={isAdvisor ? navy : "#345A76"} /></View>
            <View style={{ flexShrink: 1 }}>
              <Text accessibilityRole="header" style={styles.accountTitle}>{tx("Your account", "आपका खाता")}</Text>
              {!(isAdvisor || workspace) && <Text style={styles.accountDescription}>{tx("Profile details and session settings", "प्रोफ़ाइल जानकारी और खाता सेटिंग्स")}</Text>}
            </View>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tx("About MalikSe", "MalikSe के बारे में")}
            style={styles.aboutPill}
            onPress={() => router.push("/about" as Href)}
          >
            <MaterialIcons name="info-outline" size={16} color={navy} />
            <Text style={styles.aboutPillLabel}>{tx("About", "ऐप जानकारी")}</Text>
          </TouchableOpacity>
        </View>
        <View style={[styles.accountActions, (isAdvisor || workspace) && styles.advisorAccountActions]}>
          <TouchableOpacity
            accessibilityRole="button"
            style={[styles.profileButton, (isAdvisor || workspace) && [styles.advisorAccountAction, styles.advisorProfileAction]]}
            onPress={() => router.push("/profile")}
          >
            <Text style={styles.buttonLabel}>{tx("My profile", "मेरी प्रोफ़ाइल")}</Text>
            <MaterialIcons name="north-east" size={15} color={navy} />
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            style={[styles.signOut, (isAdvisor || workspace) && styles.advisorAccountAction]}
            onPress={() => { authService.logout().finally(() => router.replace("/login")); }}
          >
            {(isAdvisor || workspace) && <MaterialIcons name="logout" size={16} color={navy} />}
            <Text style={styles.signOutLabel}>{tx("Sign out", "लॉग आउट")}</Text>
          </TouchableOpacity>
        </View>
      </View>
      </>}
      </View>
    </ScrollView>{hasAccess && <BottomNav themedStaff />}
  </View>;
}

const surface = {
  backgroundColor: "#fff",
  borderWidth: 1,
  borderColor: "rgba(20,38,62,0.12)",
  borderRadius: 22,
  shadowColor: navy,
  shadowOffset: { width: 0, height: 6 },
  shadowOpacity: 0.08,
  shadowRadius: 14,
  elevation: 2,
} as const;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: marketplaceBackground },
  header: { backgroundColor: navy, borderBottomLeftRadius: 34, borderBottomRightRadius: 34, overflow: "hidden" },
  headerInner: { width: "100%", maxWidth: 1200, alignSelf: "center", paddingHorizontal: 32, paddingBottom: 24, gap: 8 },
  horizontalCompact: { paddingHorizontal: 20 },
  sun: { position: "absolute", width: 150, height: 150, borderRadius: 75, right: -64, top: -72, backgroundColor: "rgba(252,198,28,0.22)" },
  ray: { position: "absolute", width: 76, height: 214, borderRadius: 40, right: 62, top: 66, backgroundColor: "#1C3556", transform: [{ rotate: "-30deg" }] },
  topline: { flexDirection: "row", gap: 8, alignItems: "center", marginBottom: 10 },
  back: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#244268", alignItems: "center", justifyContent: "center" },
  brand: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, minHeight: 42, minWidth: 0 },
  language: { flexDirection: "row", gap: 4, minWidth: 52, height: 40, paddingHorizontal: 10, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.14)", borderWidth: 1, borderColor: "rgba(255,255,255,0.24)", alignItems: "center", justifyContent: "center" },
  languageText: { color: "#fff", fontSize: 12.5, fontFamily: "ManropeExtraBold" },
  toplineWithContent: { marginBottom: brandHeader.gap - 6 },
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" },
  eyebrow: { color: muted, fontFamily: "ManropeExtraBold", fontSize: 10, letterSpacing: 1.3 },
  onNavy: { color: "#E7EDF5" },
  rolePill: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 5, paddingHorizontal: 11, backgroundColor: "#FCC61C", borderRadius: 20 },
  roleDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: navy },
  roleText: { textTransform: "capitalize", color: navy, fontSize: 12, fontFamily: "ManropeExtraBold" },
  title: { color: "#fff", fontSize: brandHeader.headingSize, lineHeight: brandHeader.headingLineHeight, fontFamily: "Fraunces" },
  subtitle: { color: "#E7EDF5", fontFamily: "Manrope", fontSize: 14, lineHeight: 21, maxWidth: 680 },
  content: { width: "100%", maxWidth: 1200, alignSelf: "center", paddingHorizontal: 32, paddingTop: 20, gap: 18 },
  hero: { borderRadius: 24, backgroundColor: navy, overflow: "hidden" },
  heroBackground: { ...StyleSheet.absoluteFill, width: "100%", height: "100%" },
  heroShade: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(20,38,62,0.76)" },
  heroCopy: { padding: 20, gap: 12 },
  welcomeRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  avatar: { backgroundColor: "#FFF1C0", height: 32, width: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 13, color: navy, fontFamily: "ManropeExtraBold" },
  welcome: { fontSize: 13, fontFamily: "ManropeBold", color: "#fff", flexShrink: 1 },
  heroTitle: { fontSize: 28, lineHeight: 34, fontFamily: "Fraunces", color: "#fff" },
  heroDescription: { color: "#E7EDF5", fontSize: 14, lineHeight: 21, fontFamily: "Manrope", maxWidth: 420 },
  primaryButton: { maxWidth: "100%", alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, paddingVertical: 10, paddingHorizontal: 16, backgroundColor: yellow, borderRadius: 24 },
  buttonLabel: { color: navy, fontSize: 13, fontFamily: "ManropeExtraBold", flexShrink: 1 },
  sectionHeading: { flexWrap: "wrap", flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 8 },
  sectionTitle: { color: navy, fontFamily: "Fraunces", fontSize: 24, marginTop: 3 },
  sectionNote: { color: muted, fontFamily: "Manrope", fontSize: 12, flexShrink: 1 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 14 },
  card: { ...surface, padding: 16, gap: 8 },
  primaryCard: { borderColor: "#E6B622" },
  disabledCard: { backgroundColor: "#FAF8F2" },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  iconBox: { width: 44, height: 44, borderRadius: 14, backgroundColor: "#FFF1C0", alignItems: "center", justifyContent: "center" },
  primaryIcon: { backgroundColor: yellow },
  cardIndex: { color: muted, fontSize: 11, fontFamily: "ManropeBold" },
  cardTitle: { color: navy, fontSize: 17, lineHeight: 23, fontFamily: "ManropeExtraBold" },
  cardDescription: { color: muted, fontSize: 13, lineHeight: 20, fontFamily: "Manrope" },
  cardBottom: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: "auto" },
  cardAction: { color: navy, fontSize: 12, fontFamily: "ManropeBold" },
  arrowCircle: { width: 36, height: 36, borderRadius: 18, backgroundColor: marketplaceBackground, alignItems: "center", justifyContent: "center" },
  accountBar: { ...surface, flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16, gap: 14 },
  accountCompact: { flexDirection: "column", alignItems: "stretch" },
  accountTop: { flexShrink: 1, minWidth: 0, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  accountIdentity: { flexShrink: 1, flexWrap: "wrap", flexDirection: "row", alignItems: "center", gap: 10 },
  aboutPill: { flexDirection: "row", alignItems: "center", gap: 5, minHeight: 38, paddingHorizontal: 11, borderRadius: 19, backgroundColor: "#FFF8DC", borderWidth: 1, borderColor: "#E8D389" },
  aboutPillLabel: { color: navy, fontSize: 12.5, fontFamily: "ManropeBold" },
  accountIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: "#FFF1C0", alignItems: "center", justifyContent: "center" },
  accountTitle: { color: navy, fontFamily: "ManropeExtraBold", fontSize: 15 },
  accountDescription: { color: muted, fontFamily: "Manrope", fontSize: 12, marginTop: 4 },
  accountActions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  profileButton: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: marketplaceBackground, borderRadius: 24, paddingHorizontal: 14, minHeight: 44 },
  signOut: { paddingHorizontal: 14, minHeight: 44, borderRadius: 24, justifyContent: "center", borderWidth: 1, borderColor: "rgba(20,38,62,0.16)" },
  signOutLabel: { color: navy, fontSize: 13, fontFamily: "ManropeBold" },
  accessPanel: { ...surface, width: "100%", maxWidth: 550, alignSelf: "center", padding: 20, gap: 10 },
  advisorHeroCopy: { gap: 10 },
  advisorHeroTitle: { fontSize: 25, lineHeight: 31 },
  advisorMarketplaceButton: {
    maxWidth: "100%", flexDirection: "row", alignItems: "center", gap: 7, minHeight: 44,
    paddingHorizontal: 13, paddingVertical: 8, borderRadius: 22,
    backgroundColor: "#14263E", borderWidth: 1, borderColor: "#FFFFFF70",
  },
  advisorMarketplaceLabel: { color: "#fff" },
  advisorStatusInset: { backgroundColor: navy },
  advisorTools: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  advisorTool: { ...surface, flexGrow: 1, flexBasis: 138, minWidth: 0, padding: 14, gap: 7 },
  advisorReviewTile: { backgroundColor: "#FFF1C0", borderColor: "#E9CB65" },
  advisorTileTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 3 },
  advisorAccount: { flexDirection: "column", alignItems: "stretch", backgroundColor: "#FFFCF4", gap: 12 },
  advisorAccountActions: { borderTopWidth: 1, borderTopColor: "rgba(20,38,62,0.12)", paddingTop: 12 },
  advisorProfileAction: { backgroundColor: "#FFF1C0" },
  advisorAccountAction: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7,
    flexGrow: 1, flexBasis: 108, paddingVertical: 8,
  },
  advisorCard: { ...surface, backgroundColor: "#FFFCF4", padding: 16, gap: 12 },
  advisorCardHeader: { flexDirection: "row", alignItems: "center", gap: 12 },
  advisorCodePanel: { flex: 1, minWidth: 0, gap: 3, borderStartWidth: 2, borderStartColor: yellow, paddingStart: 12 },
  advisorCodeLabel: { color: muted, fontFamily: "ManropeBold", fontSize: 13 },
  advisorCodeText: { color: navy, fontFamily: "ManropeExtraBold", fontSize: 23, letterSpacing: 1 },
  advisorCardDescription: { color: muted, fontFamily: "Manrope", fontSize: 13, lineHeight: 20 },
});
