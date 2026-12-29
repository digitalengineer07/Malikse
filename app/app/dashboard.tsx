import React, { useEffect, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { useRouter, type Href } from "expo-router";
import RoleDashboard from "../components/RoleDashboard";
import api from "../src/services/authService";
import { useAuthStore } from "../src/store/authStore";
import { useL } from "../src/i18n/localize";

const NAVY = "#14263E";
const SUN = "#FCC61C";
const SUN_SOFT = "#FFF1C0";
const MUTED = "#536174";
const OK = "#0B8A3E";

export default function UserDashboard() {
  const router = useRouter();
  const { tx } = useL();
  const user = useAuthStore(state => state.user);
  const authState = useAuthStore(state => state.authState);
  const activeRole = user?.role === "agent" || user?.role === "malikse" ? user.role : "user";
  const isMalikSe = activeRole === "malikse";
  const isAgent = activeRole === "agent";
  const isKycDone = isMalikSe || Boolean(user?.isVerifiedIdentity);
  const kycStatus = user?.kycStatus || (isKycDone ? "approved" : "not_submitted");

  const [counts, setCounts] = useState<{ listings: number | null; saved: number | null; visits: number | null }>({
    listings: null,
    saved: null,
    visits: null,
  });

  useEffect(() => {
    if (authState !== "AUTHENTICATED" || !user?.id || !["user", "agent", "malikse"].includes(user.role)) return;
    let active = true;
    const requests = [
      api.get("/properties/mine").catch(() => ({ data: null })),
      api.get("/users/wishlist").catch(() => ({ data: null })),
      ...(user.role !== "malikse" ? [api.get("/visits").catch(() => ({ data: null }))] : []),
    ];
    void Promise.all(requests).then(([listingsRes, savedRes, visitsRes]) => {
      if (!active) return;
      setCounts({
        listings: Array.isArray(listingsRes?.data) ? listingsRes.data.length : null,
        saved: Array.isArray(savedRes?.data) ? savedRes.data.length : null,
        visits: visitsRes && Array.isArray(visitsRes?.data) ? visitsRes.data.length : null,
      });
    });
    return () => { active = false; };
  }, [authState, user?.id, user?.role]);

  const kycDescription = isKycDone
    ? isAgent
      ? tx("Verified · Direct listings publish live immediately.", "सत्यापित · आपकी लिस्टिंग सीधे प्रकाशित होती हैं।")
      : tx("Identity approved by MalikSe Verifier.", "MalikSe वेरिफायर द्वारा पहचान स्वीकृत।")
    : kycStatus === "pending"
      ? tx("Awaiting verifier review (never shared with Advisors).", "वेरिफायर समीक्षा में (एडवाइज़र से साझा नहीं)।")
      : kycStatus === "correction_required"
        ? tx("Corrections needed — tap to update and resubmit.", "सुधार ज़रूरी — अपडेट करके फिर जमा करें।")
        : kycStatus === "rejected"
          ? tx("Declined — review notes and submit updated ID.", "अस्वीकृत — नोट्स देखें और नया ID जमा करें।")
          : isAgent
            ? tx("Complete verifier-only KYC to publish directly.", "सीधे प्रकाशन के लिए वेरिफायर KYC पूरा करें।")
            : tx("Verify your ID before posting or making offers.", "लिस्टिंग या ऑफ़र से पहले KYC पूरा करें।");

  const kycBadgeText = isKycDone
    ? tx("Verified", "सत्यापित")
    : kycStatus === "pending"
      ? tx("In review", "जांच में")
      : kycStatus === "correction_required"
        ? tx("Fix needed", "सुधार ज़रूरी")
        : kycStatus === "rejected"
          ? tx("Declined", "अस्वीकृत")
          : tx("Required", "ज़रूरी");

  const canPostNow = isMalikSe || Boolean(user?.isVerifiedIdentity);
  const firstName = (user?.name || "").trim().split(/\s+/)[0] || tx("there", "दोस्त");

  const tiles: {
    key: string;
    title: string;
    subtitle: string;
    icon: React.ComponentProps<typeof MaterialIcons>["name"];
    route: Href;
    badge?: string;
    tone?: "gold" | "green" | "amber";
  }[] = [
    {
      key: "listings",
      title: isMalikSe ? tx("MalikSe Listings", "MalikSe लिस्टिंग") : tx("My Listings", "मेरी लिस्टिंग"),
      subtitle: isAgent
        ? tx("Direct publish & live edits", "सीधा प्रकाशन और लाइव बदलाव")
        : isMalikSe
          ? tx("Official team listings", "आधिकारिक टीम लिस्टिंग")
          : tx("Drafts & verification status", "ड्राफ्ट और सत्यापन स्थिति"),
      icon: "home-work",
      route: "/my-properties",
      ...(counts.listings !== null ? { badge: String(counts.listings), tone: "gold" as const } : {}),
    },
    ...(!isMalikSe
      ? [{
          key: "visits",
          title: tx("Site Visits", "साइट विज़िट"),
          subtitle: tx("Booked slots & 4-digit codes", "बुक स्लॉट और 4-अंकीय कोड"),
          icon: "event-available" as const,
          route: "/visits" as Href,
          ...(counts.visits !== null ? { badge: String(counts.visits), tone: "gold" as const } : {}),
        }]
      : []),
    {
      key: "messages",
      title: tx("Messages & Offers", "संदेश और ऑफ़र"),
      subtitle: tx("Chats with assigned Advisors", "नियुक्त एडवाइज़र से बातचीत"),
      icon: "forum",
      route: "/messages",
    },
    {
      key: "saved",
      title: tx("Saved Properties", "सहेजी गई प्रॉपर्टी"),
      subtitle: tx("Your bookmarked homes & plots", "आपकी पसंदीदा प्रॉपर्टी"),
      icon: "bookmark-border",
      route: "/saved",
      ...(counts.saved !== null ? { badge: String(counts.saved), tone: "gold" as const } : {}),
    },
    ...(!isMalikSe
      ? [{
          key: "kyc",
          title: isAgent ? tx("Agent KYC", "एजेंट KYC") : tx("Identity & KYC", "पहचान (KYC)"),
          subtitle: isKycDone ? tx("Verifier approved", "वेरिफायर द्वारा स्वीकृत") : tx("Verifier-only ID check", "वेरिफायर द्वारा ID जांच"),
          icon: "verified-user" as const,
          route: "/kyc" as Href,
          badge: kycBadgeText,
          tone: isKycDone ? ("green" as const) : ("amber" as const),
        }]
      : []),
    {
      key: "post",
      title: tx("Post Property", "प्रॉपर्टी जोड़ें"),
      subtitle: canPostNow
        ? isAgent || isMalikSe
          ? tx("Publish live without review", "बिना प्रतीक्षा लाइव प्रकाशित करें")
          : tx("Submit for review", "जांच के लिए जमा करें")
        : tx("Verify KYC first", "पहले KYC पूरा करें"),
      icon: "add-home-work",
      route: (canPostNow ? "/post" : "/kyc") as Href,
    },
  ];

  const rows = Array.from({ length: Math.ceil(tiles.length / 2) }, (_, i) => tiles.slice(i * 2, i * 2 + 2));

  const workspace = (
    <View style={styles.wrap}>
      {/* Compact Welcome & Quick Publish Card */}
      <View style={styles.welcomeCard}>
        <View style={styles.welcomeTop}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{firstName.charAt(0).toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={styles.welcomeName} numberOfLines={1}>
              {tx(`Welcome, ${firstName}`, `स्वागत है, ${firstName}`)}
            </Text>
            <Text style={styles.welcomeSub} numberOfLines={2}>
              {isMalikSe
                ? tx("Official team listings go live immediately.", "आधिकारिक टीम लिस्टिंग तुरंत लाइव होती हैं।")
                : isAgent
                  ? isKycDone
                    ? tx("Your KYC is approved — publish listings directly.", "आपका KYC स्वीकृत है — प्रॉपर्टी सीधे प्रकाशित करें।")
                    : tx("Complete verifier-only KYC to unlock direct publishing.", "सीधे प्रकाशन के लिए वेरिफायर KYC पूरा करें।")
                  : tx("Manage listings, site visits, and buyer inquiries.", "अपनी लिस्टिंग, साइट विज़िट और पूछताछ संभालें।")}
            </Text>
          </View>
        </View>
        <View style={styles.welcomeActions}>
          <TouchableOpacity
            accessibilityRole="button"
            style={styles.primaryCta}
            activeOpacity={0.85}
            onPress={() => router.push((canPostNow ? "/post" : "/kyc") as Href)}
          >
            <MaterialIcons name={canPostNow ? "add" : "verified-user"} size={18} color={NAVY} />
            <Text style={styles.primaryCtaText}>
              {canPostNow
                ? tx("Post Property", "प्रॉपर्टी जोड़ें")
                : tx("Complete KYC", "KYC पूरा करें")}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            style={styles.secondaryCta}
            activeOpacity={0.85}
            onPress={() => router.replace("/search")}
          >
            <MaterialIcons name="search" size={17} color={NAVY} />
            <Text style={styles.secondaryCtaText}>{tx("Explore", "खोजें")}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Live 3-Column Stats Strip (matches ProfileScreen) */}
      <View style={styles.statsCard}>
        <TouchableOpacity accessibilityRole="button" style={styles.statCell} onPress={() => router.push("/my-properties")}>
          <Text style={styles.statVal}>{counts.listings ?? "—"}</Text>
          <Text style={styles.statLabel}>{tx("Listings", "लिस्टिंग")}</Text>
        </TouchableOpacity>
        <View style={styles.statDivider} />
        <TouchableOpacity accessibilityRole="button" style={styles.statCell} onPress={() => router.push("/saved")}>
          <Text style={styles.statVal}>{counts.saved ?? "—"}</Text>
          <Text style={styles.statLabel}>{tx("Saved", "सहेजी गई")}</Text>
        </TouchableOpacity>
        {!isMalikSe && (
          <>
            <View style={styles.statDivider} />
            <TouchableOpacity accessibilityRole="button" style={styles.statCell} onPress={() => router.push("/visits" as Href)}>
              <Text style={styles.statVal}>{counts.visits ?? "—"}</Text>
              <Text style={styles.statLabel}>{tx("Visits", "विज़िट")}</Text>
            </TouchableOpacity>
          </>
        )}
      </View>

      {/* Pending / Required KYC Callout */}
      {!isMalikSe && !isKycDone && (
        <TouchableOpacity
          accessibilityRole="button"
          style={styles.kycAlert}
          activeOpacity={0.85}
          onPress={() => router.push("/kyc")}
        >
          <View style={styles.kycAlertIcon}>
            <MaterialIcons name="verified-user" size={20} color={NAVY} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={styles.kycAlertTitle}>
              {isAgent ? tx("Agent KYC verification", "एजेंट KYC सत्यापन") : tx("Identity verification (KYC)", "पहचान (KYC) सत्यापन")} · {kycBadgeText}
            </Text>
            <Text style={styles.kycAlertSub}>{kycDescription}</Text>
          </View>
          <MaterialIcons name="chevron-right" size={22} color={NAVY} />
        </TouchableOpacity>
      )}

      {/* 2-Column Compact Tools Grid */}
      <View style={styles.grid}>
        {rows.map((row, rowIdx) => (
          <View key={rowIdx} style={styles.gridRow}>
            {row.map((item) => (
              <TouchableOpacity
                key={item.key}
                accessibilityRole="button"
                style={styles.tile}
                activeOpacity={0.82}
                onPress={() => router.push(item.route)}
              >
                <View style={styles.tileTop}>
                  <View style={styles.tileIcon}>
                    <MaterialIcons name={item.icon} size={20} color={NAVY} />
                  </View>
                  {item.badge && (
                    <View
                      style={[
                        styles.tileBadge,
                        item.tone === "green" && styles.tileBadgeGreen,
                        item.tone === "amber" && styles.tileBadgeAmber,
                      ]}
                    >
                      <Text
                        style={[
                          styles.tileBadgeText,
                          item.tone === "green" && { color: OK },
                          item.tone === "amber" && { color: "#8A5D00" },
                        ]}
                      >
                        {item.badge}
                      </Text>
                    </View>
                  )}
                </View>
                <View style={{ gap: 2 }}>
                  <Text style={styles.tileTitle} numberOfLines={2}>{item.title}</Text>
                  <Text style={styles.tileSub} numberOfLines={2}>{item.subtitle}</Text>
                </View>
              </TouchableOpacity>
            ))}
            {row.length === 1 && <View style={styles.tileSpacer} />}
          </View>
        ))}
      </View>
    </View>
  );

  return (
    <RoleDashboard
      role={activeRole}
      title={isMalikSe ? tx("MalikSe dashboard", "MalikSe डैशबोर्ड") : isAgent ? tx("Agent dashboard", "एजेंट डैशबोर्ड") : tx("Your dashboard", "आपका डैशबोर्ड")}
      subtitle=""
      workspace={workspace}
    />
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  welcomeCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.10)",
    padding: 16,
    gap: 14,
    shadowColor: NAVY,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 14,
    elevation: 2,
  },
  welcomeTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: NAVY,
    borderWidth: 2,
    borderColor: SUN,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: "#FFFFFF", fontFamily: "Fraunces", fontSize: 20 },
  welcomeName: { color: NAVY, fontFamily: "ManropeExtraBold", fontSize: 17 },
  welcomeSub: { color: MUTED, fontFamily: "Manrope", fontSize: 13, lineHeight: 18 },
  welcomeActions: { flexDirection: "row", gap: 10 },
  primaryCta: {
    flex: 1.3,
    minHeight: 44,
    borderRadius: 22,
    backgroundColor: SUN,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 14,
  },
  primaryCtaText: { color: NAVY, fontFamily: "ManropeExtraBold", fontSize: 13.5 },
  secondaryCta: {
    flex: 1,
    minHeight: 44,
    borderRadius: 22,
    backgroundColor: "#F7F4EC",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.14)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 14,
  },
  secondaryCtaText: { color: NAVY, fontFamily: "ManropeExtraBold", fontSize: 13.5 },
  statsCard: {
    flexDirection: "row",
    backgroundColor: "#FFFFFF",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.10)",
    paddingVertical: 14,
    shadowColor: NAVY,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 14,
    elevation: 2,
  },
  statCell: { flex: 1, alignItems: "center", justifyContent: "center", minHeight: 48, gap: 2 },
  statDivider: { width: 1, backgroundColor: "rgba(20, 38, 62, 0.10)" },
  statVal: { color: NAVY, fontFamily: "ManropeExtraBold", fontSize: 22 },
  statLabel: { color: MUTED, fontFamily: "ManropeBold", fontSize: 12 },
  kycAlert: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#FFF8DC",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#E8D389",
    padding: 14,
  },
  kycAlertIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: SUN,
    alignItems: "center",
    justifyContent: "center",
  },
  kycAlertTitle: { color: NAVY, fontFamily: "ManropeExtraBold", fontSize: 13.5 },
  kycAlertSub: { color: MUTED, fontFamily: "Manrope", fontSize: 12.5, lineHeight: 17 },
  grid: { gap: 11 },
  gridRow: { flexDirection: "row", gap: 11 },
  tile: {
    flex: 1,
    minWidth: 0,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.10)",
    padding: 14,
    gap: 10,
    shadowColor: NAVY,
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.07,
    shadowRadius: 12,
    elevation: 2,
  },
  tileSpacer: { flex: 1 },
  tileTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
  tileIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: SUN_SOFT,
    alignItems: "center",
    justifyContent: "center",
  },
  tileBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    backgroundColor: SUN_SOFT,
  },
  tileBadgeGreen: { backgroundColor: "#E4F5EC" },
  tileBadgeAmber: { backgroundColor: "#FFF3CC" },
  tileBadgeText: { color: NAVY, fontFamily: "ManropeExtraBold", fontSize: 11 },
  tileTitle: { color: NAVY, fontFamily: "ManropeExtraBold", fontSize: 14.5, lineHeight: 19 },
  tileSub: { color: MUTED, fontFamily: "Manrope", fontSize: 12, lineHeight: 16 },
});
