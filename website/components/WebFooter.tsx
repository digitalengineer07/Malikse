import React from "react";
import { View, Text, TouchableOpacity, StyleSheet, useWindowDimensions, Platform, Linking, Image } from "react-native";
import { useRouter } from "@/web/navigation";
import { MaterialIcons } from "@/web/icons";
import { useAuthStore } from "../src/store/authStore";
import { FONT_BODY, FONT_DISPLAY, FONT_MONO } from "../constants/typography";
import malikseLogo from "../assets/images/malikse-logo.png";

const font = FONT_BODY;
const fontDisplay = FONT_DISPLAY;
const fontMono = FONT_MONO;

export default function WebFooter() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 900;
  const isTablet = width >= 600 && width < 900;
  const isMobile = width < 600;
  const authState = useAuthStore((s) => s.authState);

  const openEmailSupport = () => {
    Linking.openURL("mailto:support@malikse.com");
  };

  const renderExploreCol = (colStyle: any) => (
    <View style={[styles.linkCol, colStyle]}>
      <Text style={styles.colHeader}>EXPLORE</Text>
      <TouchableOpacity onPress={() => router.push({ pathname: "/search", params: { type: "flat" } } as any)}>
        <Text style={styles.linkText}>Flats & Apartments</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={() => router.push({ pathname: "/search", params: { type: "house" } } as any)}>
        <Text style={styles.linkText}>Houses & Villas</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={() => router.push({ pathname: "/search", params: { type: "land" } } as any)}>
        <Text style={styles.linkText}>Plots & Land</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={() => router.push({ pathname: "/search", params: { type: "shop" } } as any)}>
        <Text style={styles.linkText}>Commercial & Offices</Text>
      </TouchableOpacity>
    </View>
  );

  const renderOwnersCol = (colStyle: any) => (
    <View style={[styles.linkCol, colStyle]}>
      <Text style={styles.colHeader}>OWNERS</Text>
      <TouchableOpacity
        onPress={() =>
          router.push(
            authState === "AUTHENTICATED"
              ? "/post"
              : ({ pathname: "/login", params: { returnTo: "/post" } } as any)
          )
        }
      >
        <Text style={styles.linkText}>Post a property</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={() => router.push("/kyc")}>
        <Text style={styles.linkText}>Verify with KYC</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={() => router.push("/saved")}>
        <Text style={styles.linkText}>Saved properties</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={() => router.push("/messages")}>
        <Text style={styles.linkText}>Property inquiries</Text>
      </TouchableOpacity>
    </View>
  );

  const renderCompanyCol = (colStyle: any) => (
    <View style={[styles.linkCol, colStyle, !isDesktop && styles.mobileCompanyCol]}>
      <Text style={styles.colHeader}>COMPANY</Text>
      <Text style={styles.addressBold}>4th Floor, Om Ganga Complex</Text>
      <Text style={styles.linkTextMuted}>Saguna Danapur Station Road, Patna 801503</Text>

      <TouchableOpacity activeOpacity={0.75} style={styles.contactItem} onPress={openEmailSupport}>
        <MaterialIcons name="email" size={14} color="#FCC61C" style={{ marginTop: 2 }} />
        <Text style={styles.linkText}>support@malikse.com</Text>
      </TouchableOpacity>

      <View style={styles.contactItem}>
        <MaterialIcons name="schedule" size={14} color="rgba(255,255,255,0.55)" style={{ marginTop: 2 }} />
        <Text style={styles.linkTextMuted}>Mon – Sat, 9:00 AM – 7:00 PM IST</Text>
      </View>

      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="Open Help and Support page"
        activeOpacity={0.85}
        style={[styles.supportButton, isMobile && styles.supportButtonMobile]}
        onPress={() => router.push("/support")}
      >
        <MaterialIcons name="support-agent" size={16} color="#14263E" />
        <Text style={styles.supportButtonText}>Help &amp; Support Center</Text>
        <MaterialIcons name="arrow-forward" size={14} color="#14263E" />
      </TouchableOpacity>
    </View>
  );

  return (
    <View style={[styles.footerOuter, isMobile && { marginTop: 28 }]}>
      {/* Signature Sun Orb Decoration (top-right subtle ambient glow on mobile so CTA & bottom bar stay clean) */}
      <View style={[styles.sunOrb, isDesktop ? styles.sunOrbDesktop : styles.sunOrbMobile]} pointerEvents="none" />

      <View style={[styles.footerInner, isMobile && { paddingHorizontal: 16, paddingTop: 28, paddingBottom: 22 }]}>
        {/* Main Footer Grid: 4-col on Desktop, Brand + 2-col Links + Company on Mobile/Tablet */}
        <View style={[styles.columnsGrid, { flexDirection: isDesktop ? "row" : "column", gap: isDesktop ? 28 : 22 }]}>
          {/* Col 1: Brand Info */}
          <View style={[styles.brandCol, { width: isDesktop ? "32%" : "100%" }]}>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => router.push("/home")}
              style={styles.brandLockup}
            >
              <View style={styles.logoIcon}>
                <Image
                  source={{ uri: malikseLogo }}
                  style={{ width: "100%", height: "100%" }}
                  resizeMode="cover"
                  accessibilityLabel="MalikSe logo"
                />
              </View>
              <Text style={styles.brandName}>
                Malik<Text style={{ color: "#FCC61C" }}>Se</Text>
              </Text>
            </TouchableOpacity>

            <Text style={[styles.brandDesc, !isDesktop && { maxWidth: "100%" }]}>
              India's verified owner-to-buyer property marketplace. Zero brokerage, legally checked listings, and an advisor on every deal across all 38 districts of Bihar.
            </Text>

            <View style={styles.badgesRow}>
              <View style={styles.trustBadge}>
                <MaterialIcons name="verified" size={13} color="#FCC61C" />
                <Text style={styles.trustBadgeText}>Platform Reviewed</Text>
              </View>
              <View style={styles.trustBadge}>
                <MaterialIcons name="gavel" size={13} color="#FCC61C" />
                <Text style={styles.trustBadgeText}>Document Checked</Text>
              </View>
              <View style={styles.trustBadge}>
                <MaterialIcons name="place" size={13} color="#FCC61C" />
                <Text style={styles.trustBadgeText}>Map Pinning</Text>
              </View>
            </View>
          </View>

          {isDesktop ? (
            <>
              {renderExploreCol({ width: "18%" })}
              {renderOwnersCol({ width: "18%" })}
              {renderCompanyCol({ width: "24%" })}
            </>
          ) : isTablet ? (
            <View style={styles.mobileTwoColLinks}>
              {renderExploreCol({ flex: 1, minWidth: 150 })}
              {renderOwnersCol({ flex: 1, minWidth: 150 })}
              {renderCompanyCol({ flex: 1.35, minWidth: 210, paddingTop: 0, borderTopWidth: 0 })}
            </View>
          ) : (
            <>
              <View style={styles.mobileTwoColLinks}>
                {renderExploreCol({ flex: 1, minWidth: 135 })}
                {renderOwnersCol({ flex: 1, minWidth: 135 })}
              </View>
              {renderCompanyCol({ width: "100%" })}
            </>
          )}
        </View>
      </View>

      {/* Bottom Legal & Disclaimer Ribbon */}
      <View style={[styles.bottomBorder, !isDesktop && styles.bottomBorderMobile]}>
        <View style={[styles.bottomInner, { paddingTop: 12, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: "rgba(255, 255, 255, 0.08)", flexDirection: "column", alignItems: "flex-start", gap: 6 }]}>
          <Text style={[styles.copyrightText, { color: "#FDE68A", fontWeight: "700", fontSize: 12, lineHeight: 18 }]}>
            Disclaimer: MalikSe (operated by AgHomesIndia) is a private real estate platform and does not represent a government entity. It is not affiliated with, authorized, or endorsed by the Government of Bihar or Government of India.
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            <Text style={[styles.copyrightText, { color: "rgba(255, 255, 255, 0.72)", fontSize: 11.5 }]}>
              Official Government Sources:
            </Text>
            {[
              { label: "Bihar Land Records (land.bihar.gov.in)", url: "https://land.bihar.gov.in/landbihar/Default.aspx" },
              { label: "Registration & MVR (bhumijankari.bihar.gov.in)", url: "https://bhumijankari.bihar.gov.in/BiharPortal/Home.aspx" },
              { label: "Bihar RERA (rera.bihar.gov.in)", url: "https://rera.bihar.gov.in/" },
              { label: "Survey of India (surveyofindia.gov.in)", url: "https://surveyofindia.gov.in/" },
            ].map((src) => (
              <TouchableOpacity
                key={src.url}
                accessibilityRole="link"
                onPress={() => {
                  if (typeof window !== "undefined") window.open(src.url, "_blank", "noopener,noreferrer");
                }}
              >
                <Text style={[styles.legalLink, { color: "#FCC61C", fontSize: 11.5, textDecorationLine: "underline" }]}>
                  {src.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
        {isMobile ? (
          <View style={[styles.bottomInner, styles.bottomInnerMobile]}>
            <View style={[styles.legalAssurance, styles.legalAssuranceMobile]}>
              <MaterialIcons name="verified-user" size={15} color="#FCC61C" />
              <Text style={[styles.legalAssuranceText, { flexShrink: 1, fontSize: 12 }]}>
                Listings reviewed for owner &amp; document clarity
              </Text>
            </View>

            <View style={styles.legalLinksMobile}>
              <TouchableOpacity accessibilityRole="link" style={styles.legalChipMobile} onPress={() => router.push("/support")}>
                <Text style={styles.legalLink}>Support</Text>
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="link" style={styles.legalChipMobile} onPress={() => router.push("/privacy-policy")}>
                <Text style={styles.legalLink}>Privacy Policy</Text>
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="link" style={styles.legalChipMobile} onPress={() => router.push("/terms-and-conditions")}>
                <Text style={styles.legalLink}>Terms &amp; Conditions</Text>
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="link" style={styles.legalChipMobile} onPress={() => router.push("/delete-account")}>
                <Text style={styles.legalLink}>Delete account</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.copyrightWrapMobile}>
              <Text style={[styles.copyrightText, { textAlign: "center", fontSize: 11.5, lineHeight: 17 }]}>
                © {new Date().getFullYear()} MalikSe powered by AgHomesIndia.{"\n"}All rights reserved.
              </Text>
            </View>
          </View>
        ) : (
          <View style={styles.bottomInner}>
            <View style={styles.legalRow}>
              <Text style={styles.copyrightText}>
                © {new Date().getFullYear()} MalikSe powered by AgHomesIndia. All rights reserved.
              </Text>
              <View style={[styles.legalLinks, !isDesktop && { width: "100%" }]}>
                <TouchableOpacity accessibilityRole="link" onPress={() => router.push("/support")}>
                  <Text style={styles.legalLink}>Support</Text>
                </TouchableOpacity>
                <Text style={styles.legalDot}>•</Text>
                <TouchableOpacity accessibilityRole="link" onPress={() => router.push("/privacy-policy")}>
                  <Text style={styles.legalLink}>Privacy Policy</Text>
                </TouchableOpacity>
                <Text style={styles.legalDot}>•</Text>
                <TouchableOpacity accessibilityRole="link" onPress={() => router.push("/terms-and-conditions")}>
                  <Text style={styles.legalLink}>Terms &amp; Conditions</Text>
                </TouchableOpacity>
                <Text style={styles.legalDot}>•</Text>
                <TouchableOpacity accessibilityRole="link" onPress={() => router.push("/delete-account")}>
                  <Text style={styles.legalLink}>Delete account</Text>
                </TouchableOpacity>
              </View>
            </View>

            <View style={styles.legalAssurance}>
              <MaterialIcons name="verified-user" size={16} color="#FCC61C" />
              <Text style={[styles.legalAssuranceText, { flexShrink: 1 }]}>
                Listings reviewed for owner &amp; document clarity
              </Text>
            </View>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  footerOuter: {
    width: "100%",
    backgroundColor: "#14263E",
    marginTop: 48,
    position: "relative",
    overflow: "hidden",
  },
  sunOrb: {
    position: "absolute",
  },
  sunOrbDesktop: {
    right: -110,
    bottom: -150,
    width: 320,
    height: 320,
    borderRadius: 160,
    backgroundColor: "rgba(252, 198, 28, 0.92)",
  },
  sunOrbMobile: {
    right: -70,
    top: -70,
    width: 170,
    height: 170,
    borderRadius: 85,
    backgroundColor: "rgba(252, 198, 28, 0.09)",
  },
  mobileTwoColLinks: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 18,
    width: "100%",
    paddingTop: 18,
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.1)",
  },
  mobileCompanyCol: {
    paddingTop: 18,
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.1)",
  },
  footerInner: {
    width: "100%",
    maxWidth: 1180,
    alignSelf: "center",
    paddingHorizontal: 24,
    paddingTop: 42,
    paddingBottom: 34,
    position: "relative",
    zIndex: 2,
  },
  columnsGrid: {
    justifyContent: "space-between",
    gap: 28,
  },
  brandCol: {
    gap: 12,
  },
  brandLockup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    ...Platform.select({ web: { cursor: "pointer" } }),
  },
  logoIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: "#FCC61C",
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  brandName: {
    fontFamily: fontDisplay,
    fontSize: 24,
    fontWeight: "600",
    color: "#FFFFFF",
    letterSpacing: -0.25,
  },
  brandDesc: {
    fontFamily: font,
    fontSize: 13.5,
    lineHeight: 21,
    color: "rgba(255, 255, 255, 0.72)",
    maxWidth: 320,
  },
  badgesRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
  },
  trustBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.14)",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  trustBadgeText: {
    fontFamily: fontMono,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.2,
    color: "#FFFFFF",
  },
  linkCol: {
    gap: 9,
  },
  colHeader: {
    fontFamily: fontMono,
    fontSize: 11.5,
    fontWeight: "800",
    color: "#FCC61C",
    letterSpacing: 1.5,
    marginBottom: 2,
  },
  linkText: {
    fontFamily: font,
    fontSize: 13.5,
    fontWeight: "600",
    color: "rgba(255, 255, 255, 0.78)",
    ...Platform.select({ web: { cursor: "pointer" } }),
  },
  linkTextMuted: {
    fontFamily: font,
    fontSize: 13,
    color: "rgba(255, 255, 255, 0.62)",
    lineHeight: 19,
  },
  addressBold: {
    fontFamily: font,
    fontSize: 13.5,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  contactItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 7,
    marginTop: 2,
  },
  supportButton: {
    marginTop: 8,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: "#FCC61C",
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    ...Platform.select({
      web: {
        cursor: "pointer",
        boxShadow: "0 10px 20px -10px rgba(252, 198, 28, 0.75)",
      },
    }),
  },
  supportButtonMobile: {
    width: "100%",
    alignSelf: "stretch",
    justifyContent: "center",
    paddingVertical: 11,
  },
  supportButtonText: {
    fontFamily: font,
    fontSize: 13,
    fontWeight: "800",
    color: "#14263E",
  },
  bottomBorder: {
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.12)",
    backgroundColor: "rgba(12, 26, 44, 0.45)",
    position: "relative",
    zIndex: 2,
  },
  bottomBorderMobile: {
    backgroundColor: "#0E1D31",
  },
  bottomInner: {
    width: "100%",
    maxWidth: 1180,
    alignSelf: "center",
    paddingHorizontal: 24,
    paddingVertical: 16,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  bottomInnerMobile: {
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 16,
    flexDirection: "column",
    alignItems: "center",
    gap: 14,
  },
  legalAssuranceMobile: {
    width: "100%",
    justifyContent: "center",
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.11)",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  legalLinksMobile: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    width: "100%",
  },
  legalChipMobile: {
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.1)",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  copyrightWrapMobile: {
    width: "100%",
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.08)",
    alignItems: "center",
  },
  legalRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 14,
  },
  copyrightText: {
    fontFamily: font,
    fontSize: 12.5,
    fontWeight: "500",
    color: "rgba(255, 255, 255, 0.6)",
  },
  legalLinks: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    rowGap: 6,
    columnGap: 9,
    maxWidth: "100%",
  },
  legalLink: {
    fontFamily: font,
    fontSize: 12.5,
    fontWeight: "600",
    color: "rgba(255, 255, 255, 0.8)",
    ...Platform.select({ web: { cursor: "pointer" } }),
  },
  legalDot: {
    color: "rgba(255, 255, 255, 0.35)",
  },
  legalAssurance: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  legalAssuranceText: {
    fontFamily: font,
    fontSize: 12.5,
    fontWeight: "600",
    color: "rgba(255, 255, 255, 0.78)",
  },
});
