import React from "react";
import { View, Text, TouchableOpacity, Platform, StyleSheet, useWindowDimensions, Image, Modal, Pressable, ScrollView } from "react-native";
import { useSafeAreaInsets } from "@/web/safeArea";
import { useRouter, usePathname } from "@/web/navigation";
import { MaterialIcons } from "@/web/icons";
import { useLanguageStore } from "../src/store/languageStore";
import { useAuthStore } from "../src/store/authStore";
import { useUserListingsStore } from "../src/store/userListingsStore";
import NotificationBell from "./NotificationBell";
import { getAppStoreUrl, getPlayStoreUrl, IOS_APP_STORE_URL, IOS_STATUS } from "../src/config/appPromo";
import { useAppPromo } from "../src/hooks/useAppPromo";
import { dashboardRoutes, isDashboardRouteActive } from "../src/utils/accountRoutes";
import { FONT_BODY, FONT_DISPLAY, FONT_MONO } from "../constants/typography";
import { authService } from "../src/services/authService";
import "./HeaderAccountMenu.css";
import malikseLogo from "../assets/images/malikse-logo.png";

interface AppHeaderProps {
  title?: string;
  subtitle?: string;
  badge?: string;
  badgeColor?: string;
  showBack?: boolean;
  onBackPress?: () => void;
  fallbackRoute?: string;
  rightElement?: React.ReactNode;
  showLanguageToggle?: boolean;
  showNavLinks?: boolean;
  showPostPropertyBtn?: boolean;
  showHomeButton?: boolean;
  desktopMinWidth?: number;
}

export default function AppHeader(props: AppHeaderProps) {
  const { language } = useLanguageStore();
  const { authState, user } = useAuthStore();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();
  const { width } = useWindowDimensions();
  const isDesktop = width >= (props.desktopMinWidth ?? 768);
  const isCompactDesktop = isDesktop && width < 960;
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [accountOpen, setAccountOpen] = React.useState(false);
  const [notificationsOpen, setNotificationsOpen] = React.useState(false);
  const [signingOut, setSigningOut] = React.useState(false);
  const accountMenu = React.useRef<HTMLDivElement>(null);
  const accountMenuId = React.useId();
  const showVerifierMenu = authState === "AUTHENTICATED" && user?.role === "verifier";
  const showAccountMenu = authState === "AUTHENTICATED";

  React.useEffect(() => {
    if (!accountOpen) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !accountMenu.current?.contains(event.target)) setAccountOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setAccountOpen(false);
      if (accountMenu.current?.contains(document.activeElement)) {
        accountMenu.current.querySelector<HTMLElement>('[aria-controls]')?.focus();
      }
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [accountOpen]);

  // Desktop bar vs mobile website hamburger menu separation
  const showNavLinks = isDesktop && (props.showNavLinks ?? true);
  const showPostProperty = isDesktop && (props.showPostPropertyBtn ?? true);

  const showBack = props.showBack === true;

  React.useEffect(() => {
    setMobileMenuOpen(false);
    setAccountOpen(false);
    setNotificationsOpen(false);
  }, [pathname, isDesktop, showVerifierMenu]);

  const cleanPath = (pathname || "/").replace(/\/+$/, "") || "/";
  const isHomeActive = cleanPath === "/home" || cleanPath === "/";
  const isSearchActive = cleanPath === "/search";
  const isInsightsActive = cleanPath === "/insights";
  const isMessagesActive = cleanPath === "/messages" || cleanPath.startsWith("/messages/");
  const isSavedActive = cleanPath === "/saved";
  const isMyListingsActive =
    cleanPath === "/my-properties" ||
    cleanPath.startsWith("/my-properties/") ||
    (["user", "agent", "malikse"].includes(user?.role || "") && (cleanPath === "/verification" || cleanPath.startsWith("/verification/")));
  const dashboardPath = user?.role ? dashboardRoutes[user.role] : "/dashboard";
  const isDashboardActive = isDashboardRouteActive(cleanPath, user?.role);
  const isProfileActive =
    user?.role === "verifier"
      ? cleanPath === dashboardPath
      : cleanPath === "/profile";
  const isKycActive = cleanPath === "/kyc";
  const isSupportActive = cleanPath === "/support";
  const isPrivacyActive = cleanPath === "/privacy-policy";
  const isTermsActive =
    cleanPath === "/terms-and-conditions" ||
    cleanPath === "/terms" ||
    cleanPath === "/listing-review-terms";

  const { hasListings, checkUserListings } = useUserListingsStore();
  const { isIos, openNotifyModal, trackClick } = useAppPromo(pathname);

  const handleGetApp = () => {
    setMobileMenuOpen(false);
    if (isIos) {
      if (IOS_STATUS === "live" && IOS_APP_STORE_URL) {
        trackClick("nav_menu", "ios");
        window.open(getAppStoreUrl("nav_menu"), "_blank", "noopener,noreferrer");
      } else {
        openNotifyModal("nav_menu");
      }
      return;
    }
    trackClick("nav_menu", "android");
    window.open(getPlayStoreUrl("nav_menu"), "_blank", "noopener,noreferrer");
  };

  React.useEffect(() => {
    if (authState === "AUTHENTICATED" && user?.id && ["user", "agent", "malikse"].includes(user?.role || "")) {
      void checkUserListings(user.id, user.role);
    }
  }, [authState, user?.id, user?.role, checkUserListings]);

  const navigateTo = (target: any, replace = false) => {
    setMobileMenuOpen(false);
    if (replace) router.replace(target);
    else router.push(target);
  };

  const signOut = async () => {
    setSigningOut(true);
    await authService.logout();
    setAccountOpen(false);
    setSigningOut(false);
    navigateTo("/home", true);
  };

  return (
    <View
      style={[
        styles.headerWrapper,
        !isDesktop && styles.headerWrapperMobile,
        { paddingTop: Math.max(insets.top, isDesktop ? 12 : 10) },
      ]}
    >
      <View style={[styles.header, !isDesktop && styles.headerMobile]}>
        {/* Left: Back button + MalikSe Brand Lockup */}
        <View style={styles.leftGroup}>
          {showBack && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Go back"
              style={styles.backBtn}
              onPress={() => {
                setMobileMenuOpen(false);
                if (props.onBackPress) props.onBackPress();
                else if (router.canGoBack()) router.back();
                else router.replace((props.fallbackRoute || "/home") as any);
              }}
            >
              <MaterialIcons name="arrow-back" size={20} color="#FFFFFF" />
            </TouchableOpacity>
          )}

          {/* MalikSe Luxury Brand Lockup */}
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => navigateTo("/home", true)}
            activeOpacity={0.85}
            style={styles.brandLockup}
          >
            <View style={[styles.logoIcon, !isDesktop && styles.logoIconMobile]}>
              <Image
                source={{ uri: malikseLogo }}
                style={{ width: "100%", height: "100%" }}
                resizeMode="cover"
                accessibilityLabel="MalikSe logo"
              />
            </View>
            <View style={styles.brandTextCol}>
              <Text style={[styles.brandTitle, !isDesktop && styles.brandTitleMobile]}>
                Malik<Text style={{ color: "#FCC61C" }}>Se</Text>
              </Text>
              {isDesktop && (
                <Text style={styles.brandTagline} numberOfLines={1}>
                  {language === "hi" ? "सत्यापित संपत्तियां · विश्वसनीय संबंध" : "Verified spaces · Trusted connections"}
                </Text>
              )}
            </View>
          </TouchableOpacity>
        </View>

        {/* Center: Desktop Website Navigation Links (width >= 768) */}
        {showNavLinks && (
          <View style={styles.topNavRow}>
            <TouchableOpacity
              style={[styles.topNavItem, isCompactDesktop && styles.topNavItemCompact, isHomeActive && styles.topNavItemActive]}
              onPress={() => navigateTo("/home", true)}
              activeOpacity={0.75}
            >
              <Text style={[styles.topNavText, isHomeActive && styles.topNavTextActive]}>
                {language === "hi" ? "होम" : "Home"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.topNavItem, isCompactDesktop && styles.topNavItemCompact, isSearchActive && styles.topNavItemActive]}
              onPress={() => navigateTo("/search", true)}
              activeOpacity={0.75}
            >
              <Text style={[styles.topNavText, isSearchActive && styles.topNavTextActive]}>
                {language === "hi" ? "एक्सप्लोर" : "Explore"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.topNavItem, isCompactDesktop && styles.topNavItemCompact, isMessagesActive && styles.topNavItemActive]}
              onPress={() => navigateTo(authState === "AUTHENTICATED" ? "/messages" : "/login")}
              activeOpacity={0.75}
            >
              <Text style={[styles.topNavText, isMessagesActive && styles.topNavTextActive]}>
                {language === "hi" ? "संदेश" : "Chats"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.topNavItem, isCompactDesktop && styles.topNavItemCompact, isSavedActive && styles.topNavItemActive]}
              onPress={() => navigateTo("/saved")}
              activeOpacity={0.75}
            >
              <Text style={[styles.topNavText, isSavedActive && styles.topNavTextActive]}>
                {language === "hi" ? "सहेजे गए" : "Saved"}
              </Text>
            </TouchableOpacity>

            {authState === "AUTHENTICATED" && ["user", "agent", "malikse"].includes(user?.role || "") && hasListings && (
              <TouchableOpacity
                style={[styles.topNavItem, isCompactDesktop && styles.topNavItemCompact, isMyListingsActive && styles.topNavItemActive]}
                onPress={() => navigateTo("/my-properties")}
                activeOpacity={0.75}
              >
                <Text style={[styles.topNavText, isMyListingsActive && styles.topNavTextActive]}>
                  {language === "hi" ? "मेरी लिस्टिंग" : "My Listings"}
                </Text>
              </TouchableOpacity>
            )}

            {authState === "AUTHENTICATED" && (
              <TouchableOpacity
                style={[styles.topNavItem, isCompactDesktop && styles.topNavItemCompact, isDashboardActive && styles.topNavItemActive]}
                onPress={() => navigateTo(user?.role ? (dashboardRoutes[user.role] as any) : "/dashboard")}
                activeOpacity={0.75}
              >
                <Text style={[styles.topNavText, isDashboardActive && styles.topNavTextActive]}>
                  {language === "hi" ? "डैशबोर्ड" : "Dashboard"}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* Right Element: Desktop Post Pill, Profile Pill & Mobile Website Hamburger */}
        <View style={styles.rightGroup}>
          {showPostProperty && (
            <TouchableOpacity
              style={styles.topPostBtn}
              onPress={() =>
                navigateTo(
                  authState === "AUTHENTICATED"
                    ? "/post"
                    : ({ pathname: "/login", params: { returnTo: "/post" } } as any)
                )
              }
              activeOpacity={0.85}
            >
              <MaterialIcons name="add" size={16} color="#14263E" />
              <Text style={styles.topPostBtnText}>
                {language === "hi" ? "प्रॉपर्टी पोस्ट करें" : "Post Property"}
              </Text>
            </TouchableOpacity>
          )}

          {showAccountMenu && (
            <NotificationBell
              open={notificationsOpen}
              onOpenChange={(next) => {
                setNotificationsOpen(next);
                if (next) {
                  setAccountOpen(false);
                  setMobileMenuOpen(false);
                }
              }}
            />
          )}

          <div ref={accountMenu} className="header-account-menu">
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={showAccountMenu ? (showVerifierMenu ? "Verifier account" : "Account menu") : undefined}
            aria-controls={showAccountMenu && accountOpen ? accountMenuId : undefined}
            accessibilityState={showAccountMenu ? { expanded: accountOpen } : undefined}
            style={[
              styles.topProfileBtn,
              !isDesktop && width < 400 && styles.topProfileBtnCompact,
              isProfileActive && styles.topProfileBtnActive,
            ]}
            onPress={() => {
              if (showAccountMenu) {
                setMobileMenuOpen(false);
                setNotificationsOpen(false);
                setAccountOpen(open => !open);
              } else {
                navigateTo("/login");
              }
            }}
            activeOpacity={0.85}
          >
            <View style={styles.avatarSmall}>
              <Text style={styles.avatarSmallText}>
                {user?.name?.[0]?.toUpperCase() || (authState === "AUTHENTICATED" ? "U" : "M")}
              </Text>
            </View>
            {(isDesktop || width >= 400) && (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <Text style={[styles.topProfileName, isProfileActive && styles.topProfileNameActive]} numberOfLines={1}>
                  {authState === "AUTHENTICATED"
                    ? (user?.name?.split(" ")[0] || "Account")
                    : (language === "hi" ? "लॉग इन" : "Sign In")}
                </Text>
                {isDesktop && (
                  <MaterialIcons
                    name={showAccountMenu && accountOpen ? "keyboard-arrow-up" : "keyboard-arrow-down"}
                    size={16}
                    color={isProfileActive ? "#14263E" : "rgba(255,255,255,0.7)"}
                  />
                )}
              </View>
            )}
          </TouchableOpacity>

            {showAccountMenu && accountOpen && (
              <div id={accountMenuId} className="header-account-popover" role="group" aria-label={showVerifierMenu ? "Verifier account actions" : "Account actions"}>
                {showVerifierMenu ? (
                  <button type="button" onClick={() => {
                    setAccountOpen(false);
                    navigateTo(dashboardPath);
                  }}>
                    <span aria-hidden="true"><MaterialIcons name="space-dashboard" size={18} color="currentColor" /></span> Dashboard
                  </button>
                ) : (
                  <button type="button" onClick={() => {
                    setAccountOpen(false);
                    navigateTo("/profile");
                  }}>
                    <span aria-hidden="true"><MaterialIcons name="person-outline" size={18} color="currentColor" /></span> {language === "hi" ? "प्रोफ़ाइल" : "Profile"}
                  </button>
                )}
                <button type="button" className="header-account-signout" disabled={signingOut} onClick={signOut}>
                  <span aria-hidden="true"><MaterialIcons name="logout" size={18} color="currentColor" /></span> {signingOut ? (language === "hi" ? "लॉग आउट…" : "Signing out…") : (language === "hi" ? "लॉग आउट" : "Log out")}
                </button>
              </div>
            )}
          </div>

          {!isDesktop && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={mobileMenuOpen ? "Close website navigation" : "Open website navigation"}
              accessibilityState={{ expanded: mobileMenuOpen }}
              onPress={() => {
                setNotificationsOpen(false);
                setAccountOpen(false);
                setMobileMenuOpen((prev) => !prev);
              }}
              style={[styles.menuToggleBtn, mobileMenuOpen && styles.menuToggleBtnActive]}
              activeOpacity={0.8}
            >
              <MaterialIcons
                name={mobileMenuOpen ? "close" : "menu"}
                size={21}
                color={mobileMenuOpen ? "#14263E" : "#FFFFFF"}
              />
            </TouchableOpacity>
          )}

          {props.rightElement}
        </View>
      </View>

      {/* Mobile Website Right-Hand Floating List Menu (width < 768 only) */}
      <Modal
        visible={!isDesktop && mobileMenuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setMobileMenuOpen(false)}
      >
        <View style={styles.mobileModalRoot}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close menu backdrop"
            style={styles.mobileBackdrop}
            onPress={() => setMobileMenuOpen(false)}
          />

          <View
            style={[
              styles.mobilePopoverCard,
              { top: Math.max(insets.top, 10) + 66 },
            ]}
          >
            <ScrollView showsVerticalScrollIndicator={false} bounces={false} contentContainerStyle={styles.mobilePopoverScroll}>
              <button
                type="button"
                className="mobile-post-cta"
                onClick={() =>
                  navigateTo(
                    authState === "AUTHENTICATED"
                      ? "/post"
                      : ({ pathname: "/login", params: { returnTo: "/post" } } as any)
                  )
                }
              >
                <span className="mobile-post-cta-icon" aria-hidden="true">
                  <MaterialIcons name="add-business" size={17} color="currentColor" />
                </span>
                <span className="mobile-post-cta-text">
                  {language === "hi" ? "प्रॉपर्टी पोस्ट करें" : "Post Property Free"}
                </span>
                <span className="mobile-post-cta-icon" aria-hidden="true">
                  <MaterialIcons name="arrow-forward" size={15} color="currentColor" />
                </span>
              </button>

              <View style={styles.mobileListGroup}>
                <TouchableOpacity
                  style={[styles.mobileListItem, isHomeActive && styles.mobileListItemActive]}
                  onPress={() => navigateTo("/home", true)}
                >
                  <MaterialIcons name="home" size={17} color={isHomeActive ? "#14263E" : "#FCC61C"} />
                  <Text style={[styles.mobileListText, isHomeActive && styles.mobileListTextActive]}>
                    {language === "hi" ? "होम" : "Home"}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.mobileListItem, isSearchActive && styles.mobileListItemActive]}
                  onPress={() => navigateTo("/search", true)}
                >
                  <MaterialIcons name="explore" size={17} color={isSearchActive ? "#14263E" : "#FCC61C"} />
                  <Text style={[styles.mobileListText, isSearchActive && styles.mobileListTextActive]}>
                    {language === "hi" ? "प्रॉपर्टी खोजें" : "Explore Properties"}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.mobileListItem, isInsightsActive && styles.mobileListItemActive]}
                  onPress={() => navigateTo("/insights")}
                >
                  <MaterialIcons name="insights" size={17} color={isInsightsActive ? "#14263E" : "#FCC61C"} />
                  <Text style={[styles.mobileListText, isInsightsActive && styles.mobileListTextActive]}>
                    {language === "hi" ? "मार्केट इनसाइट्स" : "Market Insights"}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.mobileListItem, isSavedActive && styles.mobileListItemActive]}
                  onPress={() => navigateTo("/saved")}
                >
                  <MaterialIcons name="bookmark-border" size={17} color={isSavedActive ? "#14263E" : "#FCC61C"} />
                  <Text style={[styles.mobileListText, isSavedActive && styles.mobileListTextActive]}>
                    {language === "hi" ? "सहेजे गए" : "Saved Properties"}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.mobileListItem, isMessagesActive && styles.mobileListItemActive]}
                  onPress={() => navigateTo(authState === "AUTHENTICATED" ? "/messages" : "/login")}
                >
                  <MaterialIcons name="chat-bubble-outline" size={17} color={isMessagesActive ? "#14263E" : "#FCC61C"} />
                  <Text style={[styles.mobileListText, isMessagesActive && styles.mobileListTextActive]}>
                    {language === "hi" ? "संदेश एवं चैट" : "Chats & Inquiries"}
                  </Text>
                </TouchableOpacity>

                {authState === "AUTHENTICATED" && ["user", "agent", "malikse"].includes(user?.role || "") && hasListings && (
                  <TouchableOpacity
                    style={[styles.mobileListItem, isMyListingsActive && styles.mobileListItemActive]}
                    onPress={() => navigateTo("/my-properties")}
                  >
                    <MaterialIcons name="home-work" size={17} color={isMyListingsActive ? "#14263E" : "#FCC61C"} />
                    <Text style={[styles.mobileListText, isMyListingsActive && styles.mobileListTextActive]}>
                      {language === "hi" ? "मेरी लिस्टिंग" : "My Listings"}
                    </Text>
                  </TouchableOpacity>
                )}

                {authState === "AUTHENTICATED" && (user?.role === "user" || user?.role === "agent") && (
                  <TouchableOpacity
                    style={[styles.mobileListItem, isKycActive && styles.mobileListItemActive]}
                    onPress={() => navigateTo("/kyc")}
                  >
                    <MaterialIcons name="verified-user" size={17} color={isKycActive ? "#14263E" : "#FCC61C"} />
                    <Text style={[styles.mobileListText, isKycActive && styles.mobileListTextActive]}>
                      {language === "hi" ? "KYC सत्यापन" : "KYC Verification"}
                    </Text>
                  </TouchableOpacity>
                )}

                {authState === "AUTHENTICATED" && (
                  <TouchableOpacity
                    style={[styles.mobileListItem, isDashboardActive && styles.mobileListItemActive]}
                    onPress={() => navigateTo(user?.role ? (dashboardRoutes[user.role] as any) : "/dashboard")}
                  >
                    <MaterialIcons name="space-dashboard" size={17} color={isDashboardActive ? "#14263E" : "#FCC61C"} />
                    <Text style={[styles.mobileListText, isDashboardActive && styles.mobileListTextActive]}>
                      {language === "hi" ? "डैशबोर्ड" : "Dashboard"}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>

              <View style={styles.mobileLegalList}>
                <TouchableOpacity style={styles.mobileLegalListItem} onPress={handleGetApp}>
                  <MaterialIcons name="smartphone" size={15} color="#FCC61C" />
                  <Text style={styles.mobileLegalText}>
                    {language === "hi" ? "ऐप डाउनलोड करें" : "Get the app"}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.mobileLegalListItem, isSupportActive && styles.mobileLegalListItemActive]}
                  onPress={() => navigateTo("/support")}
                  accessibilityState={{ selected: isSupportActive }}
                >
                  <MaterialIcons
                    name="support-agent"
                    size={15}
                    color={isSupportActive ? "#14263E" : "rgba(255, 255, 255, 0.72)"}
                  />
                  <Text style={[styles.mobileLegalText, isSupportActive && styles.mobileLegalTextActive]}>
                    Help &amp; Support
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.mobileLegalListItem, isPrivacyActive && styles.mobileLegalListItemActive]}
                  onPress={() => navigateTo("/privacy-policy")}
                  accessibilityState={{ selected: isPrivacyActive }}
                >
                  <MaterialIcons
                    name="privacy-tip"
                    size={15}
                    color={isPrivacyActive ? "#14263E" : "rgba(255, 255, 255, 0.72)"}
                  />
                  <Text style={[styles.mobileLegalText, isPrivacyActive && styles.mobileLegalTextActive]}>
                    Privacy Policy
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.mobileLegalListItem, isTermsActive && styles.mobileLegalListItemActive]}
                  onPress={() => navigateTo("/terms-and-conditions")}
                  accessibilityState={{ selected: isTermsActive }}
                >
                  <MaterialIcons
                    name="gavel"
                    size={15}
                    color={isTermsActive ? "#14263E" : "rgba(255, 255, 255, 0.72)"}
                  />
                  <Text style={[styles.mobileLegalText, isTermsActive && styles.mobileLegalTextActive]}>
                    Terms &amp; Conditions
                  </Text>
                </TouchableOpacity>
              </View>
              {authState === "AUTHENTICATED" && (
                <button type="button" className="header-account-signout mobile-menu-signout" disabled={signingOut} onClick={signOut}>
                  <span aria-hidden="true"><MaterialIcons name="logout" size={18} color="currentColor" /></span>
                  {signingOut ? "Signing out…" : "Sign out"}
                </button>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const font = FONT_BODY;
const fontDisplay = FONT_DISPLAY;
const fontMono = FONT_MONO;

const styles = StyleSheet.create({
  headerWrapper: {
    width: "100%",
    paddingTop: 12,
    paddingHorizontal: 20,
    paddingBottom: 12,
    backgroundColor: "rgba(20, 38, 62, 0.96)",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.08)",
    zIndex: 500,
    ...Platform.select({
      web: {
        position: "sticky" as any,
        top: 0,
        backdropFilter: "blur(10px)" as any,
      },
    }),
  },
  headerWrapperMobile: {
    paddingHorizontal: 12,
    paddingBottom: 10,
  },
  header: {
    width: "100%",
    maxWidth: 1216,
    alignSelf: "center",
    minHeight: 60,
    paddingHorizontal: 18,
    paddingVertical: 8,
    backgroundColor: "rgba(28, 53, 86, 0.72)",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.13)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 14,
    ...Platform.select({
      web: {
        boxShadow: "0 12px 28px -12px rgba(6, 14, 28, 0.65), inset 0 1px 0 rgba(255, 255, 255, 0.09)",
      },
      default: {
        elevation: 4,
      },
    }),
  },
  headerMobile: {
    minHeight: 52,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    gap: 10,
  },
  leftGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  backBtn: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 17,
    backgroundColor: "rgba(255, 255, 255, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.16)",
  },
  brandLockup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  logoIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: "#FCC61C",
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    ...Platform.select({
      web: {
        boxShadow: "0 4px 12px rgba(252, 198, 28, 0.28)",
      },
      default: {
        elevation: 2,
      },
    }),
  },
  logoIconMobile: {
    width: 36,
    height: 36,
    borderRadius: 9,
  },
  brandTextCol: {
    justifyContent: "center",
  },
  brandTitle: {
    fontFamily: fontDisplay,
    fontSize: 25,
    fontWeight: "600",
    color: "#FFFFFF",
    letterSpacing: -0.25,
    lineHeight: 27,
  },
  brandTitleMobile: {
    fontSize: 20,
    lineHeight: 22,
  },
  brandTagline: {
    fontFamily: fontMono,
    fontSize: 10,
    fontWeight: "700",
    color: "rgba(255, 255, 255, 0.62)",
    letterSpacing: 0.9,
    lineHeight: 13,
    textTransform: "uppercase",
  },
  topNavRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "rgba(255, 255, 255, 0.07)",
    paddingVertical: 4,
    paddingHorizontal: 6,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.1)",
  },
  topNavItem: {
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  topNavItemActive: {
    backgroundColor: "#FCC61C",
    ...Platform.select({
      web: {
        boxShadow: "0 4px 12px rgba(252, 198, 28, 0.25)",
      },
      default: {
        elevation: 2,
      },
    }),
  },
  topNavText: {
    fontFamily: font,
    fontSize: 14,
    fontWeight: "700",
    color: "rgba(255, 255, 255, 0.82)",
    letterSpacing: -0.1,
  },
  topNavTextActive: {
    color: "#14263E",
    fontWeight: "800",
  },
  rightGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  topPostBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#FCC61C",
    paddingVertical: 11,
    paddingHorizontal: 18,
    borderRadius: 999,
    ...Platform.select({
      web: {
        boxShadow: "0 8px 16px -6px rgba(232, 174, 0, 0.65), inset 0 1px 0 rgba(255,255,255,0.45)",
      },
      default: {
        elevation: 3,
      },
    }),
  },
  topPostBtnText: {
    fontFamily: font,
    fontSize: 14,
    fontWeight: "800",
    color: "#14263E",
    letterSpacing: -0.1,
  },
  topProfileBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: "rgba(255, 255, 255, 0.1)",
    paddingVertical: 4,
    paddingLeft: 4,
    paddingRight: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.18)",
  },
  topProfileBtnActive: {
    backgroundColor: "#FCC61C",
    borderColor: "#FCC61C",
  },
  avatarSmall: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#FCC61C",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarSmallText: {
    fontWeight: "800",
    color: "#14263E",
    fontSize: 12,
  },
  topProfileName: {
    fontFamily: font,
    fontSize: 14,
    fontWeight: "700",
    color: "#FFFFFF",
    maxWidth: 96,
  },
  topNavItemCompact: {
    paddingVertical: 5,
    paddingHorizontal: 9,
  },
  topProfileBtnCompact: {
    paddingRight: 3,
    paddingLeft: 3,
    gap: 0,
  },
  topProfileNameActive: {
    color: "#14263E",
  },
  menuToggleBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "rgba(255, 255, 255, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.2)",
    alignItems: "center",
    justifyContent: "center",
  },
  menuToggleBtnActive: {
    backgroundColor: "#FCC61C",
    borderColor: "#FCC61C",
  },
  mobileModalRoot: {
    flex: 1,
    position: "relative",
  },
  mobileBackdrop: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(12, 26, 44, 0.35)",
  },
  mobilePopoverCard: {
    position: "absolute",
    right: 12,
    width: 248,
    maxWidth: "78%",
    maxHeight: "82%",
    backgroundColor: "#14263E",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.16)",
    overflow: "hidden",
    ...Platform.select({
      web: {
        boxShadow: "0 18px 42px -8px rgba(10, 22, 42, 0.58)",
      },
      default: {
        elevation: 10,
      },
    }),
  },
  mobilePopoverScroll: {
    padding: 10,
    gap: 8,
  },
  mobilePostCta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    backgroundColor: "#FCC61C",
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  mobilePostCtaText: {
    fontFamily: font,
    fontSize: 13,
    fontWeight: "800",
    color: "#14263E",
    flex: 1,
  },
  mobileListGroup: {
    gap: 2,
  },
  mobileListItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 9.5,
    paddingHorizontal: 11,
    borderRadius: 10,
  },
  mobileListItemActive: {
    backgroundColor: "#FCC61C",
  },
  mobileListText: {
    fontFamily: font,
    fontSize: 13.5,
    fontWeight: "700",
    color: "#FFFFFF",
    flex: 1,
  },
  mobileListTextActive: {
    color: "#14263E",
    fontWeight: "800",
  },
  mobileLegalList: {
    gap: 2,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.12)",
  },
  mobileLegalListItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingVertical: 8,
    paddingHorizontal: 11,
    borderRadius: 10,
  },
  mobileLegalListItemActive: {
    backgroundColor: "#FCC61C",
  },
  mobileLegalText: {
    fontFamily: font,
    fontSize: 12.5,
    fontWeight: "600",
    color: "rgba(255, 255, 255, 0.78)",
  },
  mobileLegalTextActive: {
    color: "#14263E",
    fontWeight: "800",
  },
});
