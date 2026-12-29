import React from "react";
import { View, Text, TouchableOpacity, Platform, StyleSheet, useWindowDimensions } from "react-native";
import { usePathname, useRouter } from "expo-router";
import { MaterialIcons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuthStore } from "../src/store/authStore";
import { useL } from "../src/i18n/localize";
import { dashboardRoutes } from "../src/utils/accountRoutes";
import BiharHeritageWatermark from "./BiharHeritageWatermark";

export default function BottomNav({ themedStaff = false }: { themedStaff?: boolean } = {}) {
  const router = useRouter();
  const pathname = usePathname();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 800;
  const insets = useSafeAreaInsets();
  const bottomInset = Platform.OS === "web"
    ? 16
    : Math.max(insets.bottom, Platform.OS === "android" ? 16 : 20);

  const { authState, user } = useAuthStore();
  const { tx } = useL();

  const isHomeActive = pathname === "/home" || pathname === "/";
  const isSearchActive = pathname === "/search";
  const isMessagesActive = pathname === "/messages";
  const isProfileActive = pathname === "/profile";

  if (authState === "AUTHENTICATED" && user && !["user", "agent", "malikse"].includes(user.role)) {
    if (themedStaff) {
      const dashboard = dashboardRoutes[user.role] as never;
      return <View style={[styles.themedStaffWrapper, { paddingBottom: bottomInset }]}>
        <View style={styles.themedStaffDock}>
          <TouchableOpacity accessibilityRole="button" style={styles.themedStaffItem} onPress={() => router.replace("/home")}>
            <MaterialIcons name="home" size={21} color="#FCC61C" />
            <Text style={styles.themedStaffLabel}>{tx("Marketplace", "प्रॉपर्टी बाज़ार")}</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: pathname === dashboard }}
            style={[styles.themedStaffItem, styles.themedStaffActive]} onPress={() => { if (pathname !== dashboard) router.push(dashboard); }}>
            <MaterialIcons name="space-dashboard" size={20} color="#14263E" />
            <Text style={[styles.themedStaffLabel, styles.themedStaffActiveLabel]}>{tx("Profile / Dashboard", "प्रोफ़ाइल / डैशबोर्ड")}</Text>
          </TouchableOpacity>
        </View>
      </View>;
    }
    return (
      <View style={[styles.staffBar, { paddingBottom: bottomInset }]}>
        <TouchableOpacity accessibilityRole="button" onPress={() => router.replace("/home")}>
          <Text style={styles.staffLink}>{tx("Marketplace", "प्रॉपर्टी बाज़ार")}</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" onPress={() => router.push(dashboardRoutes[user.role] as any)}>
          <Text style={styles.staffLink}>{tx("Profile / Dashboard", "प्रोफ़ाइल / डैशबोर्ड")}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (isDesktop) {
    return (
      <View style={[styles.webWrapper, { paddingBottom: bottomInset, pointerEvents: "box-none" }]}>
        <View style={styles.webFooterContainer}>
          {/* Left Watermark: Monument + Vertical Divider + Text */}
          <View style={styles.leftWatermark}>
            <BiharHeritageWatermark width={150} height={42} opacity={0.7} />
            <View style={styles.dividerBar} />
            <View>
              <Text style={styles.watermarkTextBold}>{tx("Building Trust in", "हर वर्गफ़ीट में")}</Text>
              <Text style={styles.watermarkTextBold}>{tx("Every Square Foot", "पूरा भरोसा")}</Text>
            </View>
          </View>

          {/* Center Floating Dock (Pure White Pill) */}
          <View style={styles.floatingDock}>
            {/* Home */}
            <TouchableOpacity
              style={styles.dockItem}
              onPress={() => router.replace("/home")}
              activeOpacity={0.8}
            >
              <MaterialIcons
                name="home"
                size={22}
                color={isHomeActive ? "#0A192F" : "#475569"}
              />
              <Text style={[styles.dockLabel, isHomeActive && styles.dockLabelActive]}>
                {tx("Home", "होम")}
              </Text>
              {isHomeActive && <View style={styles.dockActiveBar} />}
            </TouchableOpacity>

            {/* Search */}
            <TouchableOpacity
              style={styles.dockItem}
              onPress={() => router.replace("/search")}
              activeOpacity={0.8}
            >
              <MaterialIcons
                name="search"
                size={22}
                color={isSearchActive ? "#0A192F" : "#475569"}
              />
              <Text style={[styles.dockLabel, isSearchActive && styles.dockLabelActive]}>
                {tx("Search", "खोजें")}
              </Text>
              {isSearchActive && <View style={styles.dockActiveBar} />}
            </TouchableOpacity>

            {/* Post (+ Button) */}
            <TouchableOpacity
              style={styles.dockItem}
              onPress={() => {
                if (authState !== "AUTHENTICATED") {
                  router.push("/login");
                } else {
                  router.push("/listing/create");
                }
              }}
              activeOpacity={0.85}
            >
              <View style={styles.dockPostBtn}>
                <MaterialIcons name="add" size={20} color="#FFFFFF" />
              </View>
              <Text style={styles.dockLabel}>
                {tx("Post", "जोड़ें")}
              </Text>
            </TouchableOpacity>

            {/* Messages */}
            <TouchableOpacity
              style={styles.dockItem}
              onPress={() => router.push("/messages")}
              activeOpacity={0.8}
            >
              <MaterialIcons
                name="chat-bubble-outline"
                size={21}
                color={isMessagesActive ? "#0A192F" : "#475569"}
              />
              <Text style={[styles.dockLabel, isMessagesActive && styles.dockLabelActive]}>
                {tx("Messages", "संदेश")}
              </Text>
              {isMessagesActive && <View style={styles.dockActiveBar} />}
            </TouchableOpacity>

            {/* Profile */}
            <TouchableOpacity
              style={styles.dockItem}
              onPress={() => {
                if (authState !== "AUTHENTICATED") {
                  router.push("/login");
                } else {
                  router.push(user ? dashboardRoutes[user.role] as any : "/login");
                }
              }}
              activeOpacity={0.8}
            >
              <MaterialIcons
                name="person-outline"
                size={22}
                color={isProfileActive ? "#0A192F" : "#475569"}
              />
              <Text style={[styles.dockLabel, isProfileActive && styles.dockLabelActive]}>
                {tx("Profile", "प्रोफ़ाइल")}
              </Text>
              {isProfileActive && <View style={styles.dockActiveBar} />}
            </TouchableOpacity>
          </View>

          {/* Right Watermark: Calligraphic Script Signature */}
          <View style={styles.rightWatermark}>
            <Text style={styles.cursiveTagline}>{tx("Verified Land,", "जांची गई ज़मीन,")}</Text>
            <Text style={styles.cursiveTagline}>{tx("Brighter Tomorrows", "सुरक्षित कल")}</Text>
            {Platform.OS === "web" && (
              <svg width="150" height="8" viewBox="0 0 150 8" style={{ marginTop: 2, display: "block" }}>
                <path d="M4,5 Q50,1 95,4 Q130,6 148,2" fill="none" stroke="#2563EB" strokeWidth="2.5" strokeLinecap="round" opacity="0.8" />
              </svg>
            )}
          </View>
        </View>
      </View>
    );
  }

  // Mobile Bottom Navigation — matches MarketplaceShell's dark navy floating pill dock
  return (
    <View style={[styles.mobileWrapper, { bottom: Math.max(insets.bottom, Platform.OS === "android" ? 12 : 16), pointerEvents: "box-none" }]}>
      <View style={styles.mobileDock}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx("Home", "होम")} style={styles.mobileTab} onPress={() => router.replace("/home")} activeOpacity={0.8}>
          <View style={[styles.mobileGlyph, isHomeActive && styles.mobileGlyphActive]}>
            <MaterialIcons name="home" size={20} color={isHomeActive ? "#14263E" : "#C7A532"} />
          </View>
          <Text style={[styles.mobileLabel, isHomeActive && styles.mobileLabelActive]}>{tx("Home", "होम")}</Text>
        </TouchableOpacity>

        <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx("Search", "खोजें")} style={styles.mobileTab} onPress={() => router.replace("/search")} activeOpacity={0.8}>
          <View style={[styles.mobileGlyph, isSearchActive && styles.mobileGlyphActive]}>
            <MaterialIcons name="search" size={20} color={isSearchActive ? "#14263E" : "#C7A532"} />
          </View>
          <Text style={[styles.mobileLabel, isSearchActive && styles.mobileLabelActive]}>{tx("Search", "खोजें")}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={tx("Post", "जोड़ें")}
          style={styles.mobileTab}
          onPress={() => (authState !== "AUTHENTICATED" ? router.push("/login") : router.push("/post"))}
          activeOpacity={0.85}
        >
          <View style={styles.dockPostBtn}>
            <MaterialIcons name="add" size={24} color="#14263E" />
          </View>
          <Text style={styles.mobileLabel}>{tx("Post", "जोड़ें")}</Text>
        </TouchableOpacity>

        <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx("Messages", "संदेश")} style={styles.mobileTab} onPress={() => router.push("/messages")} activeOpacity={0.8}>
          <View style={[styles.mobileGlyph, isMessagesActive && styles.mobileGlyphActive]}>
            <MaterialIcons name="chat-bubble-outline" size={19} color={isMessagesActive ? "#14263E" : "#C7A532"} />
          </View>
          <Text style={[styles.mobileLabel, isMessagesActive && styles.mobileLabelActive]}>{tx("Messages", "संदेश")}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={tx("Profile", "प्रोफ़ाइल")}
          style={styles.mobileTab}
          onPress={() => (authState !== "AUTHENTICATED" ? router.push("/login") : router.push("/profile"))}
          activeOpacity={0.8}
        >
          <View style={[styles.mobileGlyph, (isProfileActive || pathname === "/dashboard") && styles.mobileGlyphActive]}>
            <MaterialIcons name="person-outline" size={20} color={(isProfileActive || pathname === "/dashboard") ? "#14263E" : "#C7A532"} />
          </View>
          <Text style={[styles.mobileLabel, (isProfileActive || pathname === "/dashboard") && styles.mobileLabelActive]}>{tx("Profile", "प्रोफ़ाइल")}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  webWrapper: {
    backgroundColor: "transparent",
    width: "100%",
    paddingVertical: 10,
    paddingHorizontal: 28,
    position: "relative",
    zIndex: 100,
  },
  webFooterContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    maxWidth: 1340,
    width: "100%",
    alignSelf: "center",
  },
  leftWatermark: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    width: 280,
  },
  dividerBar: {
    width: 1.5,
    height: 34,
    backgroundColor: "rgba(100, 116, 139, 0.4)",
    marginHorizontal: 2,
  },
  watermarkTextBold: {
    fontSize: 13,
    color: "#0F172A",
    fontWeight: "700",
    lineHeight: 18,
  },
  floatingDock: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 9999,
    paddingHorizontal: 28,
    paddingVertical: 10,
    gap: 24,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.95)",
    shadowColor: "#0A192F",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.1,
    shadowRadius: 20,
    elevation: 8,
  },
  dockItem: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 2,
    position: "relative",
    minWidth: 54,
  },
  dockLabel: {
    fontSize: 11,
    color: "#475569",
    fontWeight: "600",
    marginTop: 3,
  },
  dockLabelActive: {
    color: "#0A192F",
    fontWeight: "700",
  },
  dockActiveBar: {
    position: "absolute",
    bottom: -6,
    width: 22,
    height: 3,
    backgroundColor: "#03456C",
    borderRadius: 2,
  },
  dockPostBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#FCC61C",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: "#14263E",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 4,
  },
  rightWatermark: {
    alignItems: "flex-end",
    width: 240,
  },
  cursiveTagline: {
    fontFamily: Platform.OS === "web" ? "'Caveat', 'Segoe Script', 'Brush Script MT', cursive" : "System",
    fontSize: 22,
    lineHeight: 25,
    color: "#1E3A5F",
    fontWeight: "700",
    textAlign: "right",
  },
  mobileWrapper: {
    position: "absolute",
    bottom: 14,
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 999,
  },
  mobileDock: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#14263E",
    borderRadius: 34,
    paddingHorizontal: 10,
    paddingVertical: 8,
    width: "92%",
    maxWidth: 440,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
    shadowColor: "#0A192F",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.28,
    shadowRadius: 18,
    elevation: 10,
  },
  mobileTab: {
    alignItems: "center",
    justifyContent: "center",
    flex: 1,
    gap: 2,
    minWidth: 0,
  },
  mobileGlyph: {
    width: 46,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  mobileGlyphActive: {
    backgroundColor: "#FCC61C",
  },
  mobileLabel: {
    fontSize: 10.5,
    color: "#DCE6F4",
    fontFamily: "ManropeBold",
  },
  mobileLabelActive: {
    color: "#FCC61C",
    fontFamily: "ManropeExtraBold",
  },
  themedStaffWrapper: { alignItems: "center", paddingHorizontal: 12, paddingTop: 4 },
  themedStaffDock: { width: "100%", maxWidth: 440, flexDirection: "row", borderRadius: 28, backgroundColor: "#14263E", padding: 5, gap: 5 },
  themedStaffItem: { flex: 1, minHeight: 46, alignItems: "center", justifyContent: "center", gap: 2, borderRadius: 24 },
  themedStaffActive: { backgroundColor: "#FCC61C" },
  themedStaffLabel: { color: "#FCC61C", fontFamily: "ManropeBold", fontSize: 12, textAlign: "center" },
  themedStaffActiveLabel: { color: "#14263E" },
  staffBar: {
    flexDirection: "row",
    justifyContent: "space-around",
    padding: 16,
    backgroundColor: "#FFFFFF",
  },
  staffLink: {
    color: "#0A192F",
    fontWeight: "700",
  },
});
