import AdvisorOverview from "./AdvisorOverview";
import { Link } from "react-router-dom";
import "./AdminWorkspace.css";
import { Navigate, useLocation } from "react-router-dom";
import { MaterialIcons } from "@/web/icons";
import { useRouter, type Href } from "@/web/navigation";
import React, { useEffect, useState } from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { FONT_BODY, FONT_DISPLAY, FONT_NUMERIC, premiumStyles } from "../constants/typography";
import api, { authService } from "../src/services/authService";
import { useAuthStore } from "../src/store/authStore";
import type { UserRole } from "../src/types/auth.types";
import AppHeader from "./AppHeader";
import NotificationFailures from "./NotificationFailures";
import Image from "./PropertyImage";
import WebFooter from "./WebFooter";
import VerifierWorkspace from "./VerifierWorkspace";
import { dashboardRoutes } from "../src/utils/accountRoutes";

export type DashboardSection = {
  title: string;
  description: string;
  route?: Href;
  icon?: React.ComponentProps<typeof MaterialIcons>["name"];
  tag?: string;
  badge?: string;
  accentColor?: string;
  actionLabel?: string;
};

export interface RoleDashboardProps {
  role: UserRole;
  title: string;
  subtitle: string;
  sections?: DashboardSection[];
}

const C = {
  bg: "#F7F4EC",
  navy: "#14263E",
  navySoft: "#1C3556",
  gold: "#FCC61C",
  goldBg: "#FFF4CC",
  goldBorder: "rgba(232, 174, 0, 0.35)",
  white: "#FFFFFF",
  border: "rgba(20, 38, 62, 0.08)",
  muted: "rgba(20, 38, 62, 0.65)",
  green: "#0B8A3E",
  greenBg: "#EBF9F1",
  amber: "#B45309",
  amberBg: "#FEF3C7",
  danger: "#B91C1C",
  dangerBorder: "rgba(185, 28, 28, 0.25)",
};

export default function RoleDashboard({
  role,
  title,
  subtitle,
  sections,
}: RoleDashboardProps) {
  const router = useRouter();
  const location = useLocation();
  const { user, authState } = useAuthStore();
  const { width } = useWindowDimensions();

  const isMobile = width < 640;
  const isTablet = width >= 640 && width < 1024;
  const isDesktop = width >= 1024;
  const isStaff = ["advisor", "verifier", "admin"].includes(role);

  const isKycDone = Boolean(user?.isVerifiedIdentity);

  const [listings, setListings] = useState<any[]>([]);
  const [wishlist, setWishlist] = useState<any[]>([]);
  const [inquiries, setInquiries] = useState<any[]>([]);
  const [visits, setVisits] = useState<any[]>([]);
  const [loadingStats, setLoadingStats] = useState(true);
  const [listingsFailed, setListingsFailed] = useState(false);

  useEffect(() => {
    if (role === "admin" || authState !== "AUTHENTICATED" || user?.role !== role) return;
    let active = true;
    setLoadingStats(true);
    setListings([]);
    setVisits([]);
    setListingsFailed(false);

    Promise.allSettled([
      api.get("/properties/mine"),
      api.get("/users/wishlist"),
      api.get("/inquiries"),
      ...(role === "user" || role === "agent" ? [api.get("/visits")] : []),
    ])
      .then(([listingsRes, wishlistRes, inquiriesRes, visitsRes]) => {
        if (!active) return;
        if (listingsRes.status === "fulfilled" && Array.isArray(listingsRes.value.data)) {
          setListings(listingsRes.value.data);
        } else {
          setListingsFailed(true);
        }
        if (wishlistRes.status === "fulfilled" && Array.isArray(wishlistRes.value.data)) {
          setWishlist(wishlistRes.value.data);
        }
        if (inquiriesRes.status === "fulfilled" && Array.isArray(inquiriesRes.value.data)) {
          setInquiries(inquiriesRes.value.data);
        }
        if (visitsRes && visitsRes.status === "fulfilled" && Array.isArray(visitsRes.value.data)) {
          setVisits(visitsRes.value.data);
        }
      })
      .catch(() => {
        // silent fallback
      })
      .finally(() => {
        if (active) setLoadingStats(false);
      });

    return () => {
      active = false;
    };
  }, [user?.id, user?.role, authState, role]);

  const [summaryRevision, refreshSummary] = useState(0);
  const [summaryState, setSummaryState] = useState<"loading" | "ready" | "error">("loading");
  const [reviewCounts, setReviewCounts] = useState<{
    properties: number;
    advisorPending: number;
    verifierPending: number;
    pendingKyc?: number;
    recentVerified?: number;
    totalVerified?: number;
    openTickets?: number;
    reports?: number;
  }>();
  useEffect(() => {
    if (role !== "admin" || authState !== "AUTHENTICATED" || user?.role !== "admin") return;
    const controller = new AbortController();
    setSummaryState("loading");
    setReviewCounts(undefined);
    api.get("/admin/dashboard/website-summary", { signal: controller.signal }).then(({ data }) => {
      const { advisorPending, verifierPending } = data.properties;
      if (controller.signal.aborted) return;
      if (typeof advisorPending === "number" && typeof verifierPending === "number") {
        setSummaryState("ready");
        setReviewCounts({
          advisorPending, verifierPending,
          properties: advisorPending + verifierPending,
          pendingKyc: data.verification?.pendingKyc,
          recentVerified: data.verification?.recentVerified,
          openTickets: data.support.open,
          reports: data.support.reports,
          totalVerified: data.properties.verified,
        });
      } else setSummaryState("error");
    }).catch(() => { if (!controller.signal.aborted) setSummaryState("error"); });
    return () => controller.abort();
  }, [role, authState, user?.id, user?.role, summaryRevision]);

  const formatPrice = (n: number | string) => {
    const num = Number(n);
    if (isNaN(num) || num <= 0) return "Price on Request";
    if (num >= 10000000) return `₹${(num / 10000000).toFixed(2)} Cr`;
    if (num >= 100000) return `₹${(num / 100000).toFixed(1)} Lakh`;
    return `₹${num.toLocaleString("en-IN")}`;
  };

  if (authState === "LOADING") {
    return <div className="page-status" role="status">Checking your session…</div>;
  }

  if (authState !== "AUTHENTICATED" || !user) {
    const returnTo = location.pathname + location.search + location.hash;
    return <Navigate to={"/login?returnTo=" + encodeURIComponent(returnTo)} replace />;
  }

  if (user.role !== role) {
    return <Navigate to={dashboardRoutes[user.role]} replace />;
  }

  if (role === "admin" && user) {
    const groups = [
      { title: "People", routes: ["/admin/staff", "/admin/users"] },
      { title: "Listings", routes: ["/admin/properties", "/search"] },
      { title: "Operations", routes: ["/support", "/admin/website-insights"] },
    ];
    const stats = [
      { label: "Properties awaiting review", value: reviewCounts?.properties, icon: "fact-check", route: "/admin/properties?view=awaiting" },
      { label: "Pending KYC requests", value: reviewCounts?.pendingKyc, icon: "badge", route: "/admin/users?view=pending_kyc" },
      { label: "Verified in the last 7 days", value: reviewCounts?.recentVerified, icon: "history", route: "/admin/properties?view=recent", tone: "ok" },
      { label: "Currently verified properties", value: reviewCounts?.totalVerified, icon: "verified-user", route: "/admin/properties?view=verified", tone: "dark" },
    ] as const;

    return <>
      <AppHeader showBack={false} />
      <div className="admin-workspace" data-testid="marketplace-page-scroll">
        <section className="whero" aria-labelledby="workspace-title">
          <div className="wrap">
            <div><span className="workspace-badge">Admin workspace</span><h1 className="disp" id="workspace-title">{title}</h1><p>{subtitle}</p></div>
            <div className="hero-actions">
            <button
              type="button"
              disabled={summaryState === "loading"}
              onClick={() => refreshSummary(value => value + 1)}
            >
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 5v5h-5M20 10a8 8 0 1 0-.8 6" />
              </svg>
              {summaryState === "loading" ? "Refreshing…" : summaryState === "error" ? "Retry counts" : "Refresh counts"}
            </button>
              <Link to="/search" className="market-link">Explore spaces</Link>
            </div>
          </div>
        </section>
        <main className="wrap workspace">
          <section aria-label="Verification overview" className="stats">
            {stats.map(stat => <Link key={stat.label} to={stat.route} className={`stat ${"tone" in stat ? stat.tone : ""}`}>
              <span className="ico" aria-hidden="true"><MaterialIcons name={stat.icon} size={24} /></span>
              <span className="stat-copy">
              <strong>{stat.value?.toLocaleString("en-IN") ?? (summaryState === "loading" ? "…" : "—")}</strong>
              <span>{stat.label}</span></span>
            </Link>)}
          </section>
          <div className="work-row">
            <section className="directory" aria-labelledby="workspace-tools">
              <h2 id="workspace-tools">Workspace tools</h2>
              {groups.map(group => <section className="tool-group" key={group.title}>
                <h3>{group.title}</h3>
                <div className="tool-grid">
                  {group.routes.map(route => {
                    const tool = sections?.find(section => section.route === route);
                    return tool && <Link key={route} to={route} className="tool-card">
                      <span className="tool-top" aria-hidden="true"><span className="ico"><MaterialIcons name={tool.icon || "dashboard"} size={23} /></span><span className="arrow">→</span></span>
                      <span className="copy"><b>{tool.title}</b><small>{tool.description}</small></span>
                    </Link>;
                  })}
                  {group.title === "Listings" && <Link to="/admin/properties?view=history" className="tool-card history-card">
                    <span className="ico" aria-hidden="true"><MaterialIcons name="history" size={23} /></span>
                    <span className="copy"><b>Review history</b><small>View past property verification decisions.</small></span>
                    <span className="arrow" aria-hidden="true">→</span>
                  </Link>}
                </div>
              </section>)}
            </section>
          <aside className="shortcuts" aria-label="Admin shortcuts">
            <section className="panel" aria-labelledby="queue-title">
              <h2 id="queue-title">Needs your attention</h2>
              <div className="queue-list">
                {([
                  ["/admin/properties?view=advisor_queue", "fact-check", "Advisor review", "New property submissions", reviewCounts?.advisorPending],
                  ["/admin/properties?view=verifier_queue", "verified-user", "Verifier review", "Properties cleared by an advisor", reviewCounts?.verifierPending],
                  ["/admin/users?view=pending_kyc", "badge", "Identity checks", "Pending KYC documents", reviewCounts?.pendingKyc],
                  ["/support", "flag", "Reported items", "Open reports on listings, chats and users", reviewCounts?.reports],
                  ["/support?tickets=all", "support-agent", "Support tickets", "All open customer requests", reviewCounts?.openTickets],
                ] as const).map(([route, icon, label, detail, count]) => <Link key={route} to={route} className="queue-link">
                  <span className="ico"><MaterialIcons name={icon} size={20} /></span>
                  <span className="copy"><b>{label}</b><small>{detail}</small></span>
                  {count != null && <span className={"count" + (count > 0 ? " live" : "")}>{count}</span>}<span aria-hidden="true">›</span>
                </Link>)}
              </div>
            </section>
            <section className="panel" aria-labelledby="quick-title">
              <h2 id="quick-title">Quick actions</h2>
              <div className="quick">
                {([
                  ["/admin/staff", "person-add", "Add staff account"],
                  ["/admin/users?view=pending_kyc", "badge", "Review KYC"],
                  ["/admin/website-insights", "show-chart", "Edit market brief"],
                  ["/admin/properties?view=awaiting", "fact-check", "Review submissions"],
                ] as const).map(([route, icon, label]) => <Link key={route} to={route}><span className="ico"><MaterialIcons name={icon} size={22} /></span>{label}</Link>)}
              </div>
            </section>
          </aside>
          </div>
        </main>
        <WebFooter />
      </div>
    </>;
  }

  if (role === "verifier") {
    return <VerifierWorkspace title={title} subtitle={subtitle} sections={sections ?? []} account={user}
      listings={listings} listingsLoading={loadingStats} listingsFailed={listingsFailed} />;
  }

  const displaySections: DashboardSection[] =
    sections && sections.length > 0
      ? sections
      : [
          {
            title: "My Listings",
            description: "Manage properties you posted and check buyer interest.",
            route: "/my-properties",
            icon: "home-work",
          },
          {
            title: "Saved Properties",
            description: "View and compare properties you bookmarked.",
            route: "/saved",
            icon: "bookmark-border",
          },
          {
            title: "Identity & KYC",
            description: isKycDone
              ? "Your identity is verified for posting properties and offers."
              : "Complete verification to list properties and message the assigned team.",
            route: "/kyc",
            icon: "verified-user",
          },
          {
            title: "Chats & Inquiries",
            description: "Chat with your assigned MalikSe team.",
            route: "/messages",
            icon: "chat-bubble-outline",
          },
          {
            title: "Draw Plot on Map",
            description: "Pin parcel coordinates on map to measure area accurately.",
            route: "/post",
            icon: "layers",
          },
          {
            title: "Land tools",
            description: "Convert area and estimate a budget using your own rate.",
            route: "/insights",
            icon: "insights",
          },
        ];

  const liveListingsCount = listings.filter((item: any) => item.status === "verified").length;
  const inReviewCount = listings.filter((item: any) =>
    ["queued", "pending", "advisor_verified"].includes(item.status)
  ).length;
  const draftOrActionCount = listings.filter((item: any) =>
    ["draft", "correction_required"].includes(item.status)
  ).length;
  const listingSubtext = loadingStats
    ? "Loading portfolio…"
    : listings.length === 0
      ? "Post your first property"
      : [
          liveListingsCount > 0 ? `${liveListingsCount} live` : null,
          inReviewCount > 0 ? `${inReviewCount} in review` : null,
          draftOrActionCount > 0 ? `${draftOrActionCount} draft` : null,
        ]
          .filter(Boolean)
          .join(" · ") || "Portfolio overview";

  const toolCols = isMobile ? 1 : isTablet ? 2 : 3;
  const hasOddTrailingCard =
    !isMobile &&
    displaySections.length > 0 &&
    displaySections.length % toolCols === 1;
  const gridSections = hasOddTrailingCard
    ? displaySections.slice(0, displaySections.length - 1)
    : displaySections;
  const trailingSection = hasOddTrailingCard
    ? displaySections[displaySections.length - 1]
    : null;

  const titleCaseText = (value?: string) =>
    String(value || "")
      .trim()
      .split(/\s+/)
      .map((part) => (part ? part[0].toUpperCase() + part.slice(1).toLowerCase() : ""))
      .join(" ");

  const portfolioStatusMeta = (status?: string) => {
    switch (status) {
      case "verified":
        return { label: "Verified & live", icon: "verified" as const, color: C.green, bg: "rgba(236, 253, 245, 0.96)", border: "#A7F3D0" };
      case "advisor_verified":
        return { label: "In verifier review", icon: "fact-check" as const, color: "#1D4ED8", bg: "rgba(239, 246, 255, 0.96)", border: "#BFDBFE" };
      case "pending":
      case "queued":
        return { label: "Under review", icon: "access-time" as const, color: C.amber, bg: "rgba(255, 246, 214, 0.96)", border: "#F2D26E" };
      case "correction_required":
        return { label: "Action needed", icon: "error-outline" as const, color: "#BE123C", bg: "rgba(255, 241, 242, 0.96)", border: "#FECDD3" };
      case "rejected":
        return { label: "Rejected", icon: "cancel" as const, color: "#B91C1C", bg: "rgba(254, 242, 242, 0.96)", border: "#FECACA" };
      case "sold":
        return { label: "Sold", icon: "check-circle" as const, color: C.navy, bg: "rgba(241, 245, 249, 0.96)", border: "#CBD5E1" };
      default:
        return { label: "Draft", icon: "edit-note" as const, color: "#475569", bg: "rgba(241, 245, 249, 0.96)", border: "#CBD5E1" };
    }
  };

  const quickToolBadge = (route?: Href): { label: string; tone: "neutral" | "gold" | "green" | "amber" } | null => {
    if (!["user", "agent", "malikse"].includes(role) || !route) return null;
    const path = String(route);
    if (path === "/my-properties" && !loadingStats) {
      return { label: `${listings.length} listed`, tone: listings.length > 0 ? "gold" : "neutral" };
    }
    if (path === "/saved" && !loadingStats && wishlist.length > 0) {
      return { label: `${wishlist.length} saved`, tone: "neutral" };
    }
    if (path === "/kyc") {
      return isKycDone
        ? { label: "Verified", tone: "green" }
        : user?.kycStatus === "pending"
          ? { label: "In review", tone: "amber" }
          : { label: "Required", tone: "amber" };
    }
    if (path === "/visits" && !loadingStats && visits.length > 0) {
      return { label: `${visits.length} visits`, tone: "gold" };
    }
    if (path === "/messages" && !loadingStats && inquiries.length > 0) {
      return { label: `${inquiries.length} chats`, tone: "neutral" };
    }
    return null;
  };

  const portfolioCols = isMobile ? 1 : isTablet ? 2 : 3;

  const colWidth = (cols: number, gap: number): any => {
    if (cols === 1) return "100%";
    if (Platform.OS === "web") {
      return `calc((100% - ${(cols - 1) * gap}px) / ${cols})`;
    }
    return cols === 3 ? "31.5%" : "48%";
  };

  const containerStyle = {
    width: "100%" as const,
    maxWidth: 1180,
    alignSelf: "center" as const,
    paddingHorizontal: isMobile ? 16 : isTablet ? 20 : 28,
  };

  const kpiItems = [
    {
      key: "listings",
      icon: "domain" as const,
      value: loadingStats ? "…" : String(listings.length),
      label: "Total Listings",
      hint: listingSubtext,
      route: "/my-properties" as Href,
      iconBg: C.goldBg,
      iconBorder: C.goldBorder,
      iconColor: C.navy,
    },
    {
      key: "saved",
      icon: "favorite-border" as const,
      value: loadingStats ? "…" : String(wishlist.length),
      label: "Saved Properties",
      hint: wishlist.length > 0 ? "Bookmarked spaces" : "Browse & bookmark",
      route: "/saved" as Href,
      iconBg: C.goldBg,
      iconBorder: C.goldBorder,
      iconColor: C.navy,
    },
    {
      key: "kyc",
      icon: (isKycDone ? "verified-user" : "pending-actions") as React.ComponentProps<typeof MaterialIcons>["name"],
      value: isKycDone ? "Verified" : user?.kycStatus === "pending" ? "In Review" : "Pending",
      label: "Identity & KYC",
      hint: isKycDone ? "Ready to list & offer" : "Complete to unlock posting",
      route: "/kyc" as Href,
      iconBg: isKycDone ? C.greenBg : C.amberBg,
      iconBorder: isKycDone ? "rgba(11, 138, 62, 0.22)" : "rgba(180, 83, 9, 0.25)",
      iconColor: isKycDone ? C.green : C.amber,
    },
    {
      key: "messages",
      icon: "chat-bubble-outline" as const,
      value: loadingStats ? "…" : String(inquiries.length),
      label: "Conversations",
      hint: inquiries.length > 0 ? "Active chats & offers" : "No messages yet",
      route: "/messages" as Href,
      iconBg: C.goldBg,
      iconBorder: C.goldBorder,
      iconColor: C.navy,
    },
  ];

  const gridGap = isMobile ? 12 : 16;

  return (
    <View style={styles.screen}>
      <AppHeader showBack={false} showNavLinks={true} showPostPropertyBtn={true} />

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1, justifyContent: "space-between" }}
      >
        <View>
          {role === "advisor" ? (
            <AdvisorOverview title={title} subtitle={subtitle} code={user.advisorCode}
              districts={user.assignedDistricts} tools={displaySections} stats={kpiItems} />
          ) : <>
          {/* Full-Bleed Deep Navy Header Band matching Home / Privacy / About */}
          <View
            style={[
              styles.heroBand,
              {
                paddingTop: isMobile ? 22 : isTablet ? 28 : 34,
                paddingBottom: isMobile ? 54 : isTablet ? 64 : 74,
              },
            ]}
          >
            <View pointerEvents="none" style={styles.heroAccentLayer}>
              <View
                style={{
                  position: "absolute",
                  right: isMobile ? -70 : -95,
                  top: isMobile ? -95 : -145,
                  width: isMobile ? 190 : 320,
                  height: isMobile ? 190 : 320,
                  borderRadius: 160,
                  backgroundColor: "rgba(252, 198, 28, 0.14)",
                }}
              />
              <View
                style={{
                  position: "absolute",
                  right: isMobile ? 70 : 210,
                  top: isMobile ? 30 : 40,
                  width: isMobile ? 84 : 136,
                  height: isMobile ? 260 : 420,
                  borderRadius: 72,
                  backgroundColor: C.navySoft,
                  transform: [{ rotate: "-30deg" }],
                }}
              />
            </View>

            <View style={[containerStyle, { position: "relative", zIndex: 2 }]}>
              <View
                style={[
                  styles.heroHeaderRow,
                  isMobile && styles.heroHeaderRowMobile,
                ]}
              >
                <View style={styles.heroHeaderText}>
                  <Text
                    accessibilityRole="header"
                    style={[
                      styles.heroHeading,
                      isMobile ? styles.heroHeadingMobile : isTablet ? styles.heroHeadingTablet : null,
                    ]}
                  >
                    {title}
                  </Text>
                  <Text style={[styles.heroSubheading, isMobile && { fontSize: 13.5, lineHeight: 20 }]}>
                    {subtitle}
                  </Text>
                </View>

                <View style={[styles.heroCtaGroup, isMobile && styles.heroCtaGroupMobile]}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => router.push("/post")}
                    style={({ hovered }: any) => [
                      styles.goldBtn,
                      isMobile && styles.ctaBtnMobile,
                      Platform.OS === "web" &&
                        hovered && { backgroundColor: "#F0B90B", transform: [{ translateY: -1 }] },
                    ]}
                  >
                    <MaterialIcons name="add" size={18} color={C.navy} />
                    <Text style={styles.goldBtnLabel}>Post Property</Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    onPress={() => router.push("/home")}
                    style={({ hovered }: any) => [
                      styles.glassBtn,
                      isMobile && styles.ctaBtnMobile,
                      Platform.OS === "web" &&
                        hovered && { backgroundColor: "rgba(255, 255, 255, 0.2)" },
                    ]}
                  >
                    <Text style={styles.glassBtnLabel}>Explore Spaces</Text>
                    <MaterialIcons name="north-east" size={15} color={C.white} />
                  </Pressable>
                </View>
              </View>
            </View>
          </View>

          {/* Floating 4-Column Metric Strip overlapping the navy hero edge */}
          <View
            style={[
              containerStyle,
              {
                marginTop: isMobile ? -32 : -40,
                position: "relative",
                zIndex: 20,
              },
            ]}
          >
            <View
              style={[
                styles.kpiStrip,
                isMobile && { borderRadius: 16, paddingVertical: 4, paddingHorizontal: 4 },
              ]}
            >
              {kpiItems.map((item, idx) => (
                <Pressable
                  key={item.key}
                  accessibilityRole="button"
                  onPress={() => router.push(item.route)}
                  style={({ hovered }: any) => ({
                    width: isDesktop ? "25%" : "50%",
                    flexDirection: isMobile ? "column" : "row",
                    alignItems: "center",
                    justifyContent: isMobile ? "center" : isDesktop ? "center" : "flex-start",
                    gap: isMobile ? 8 : 12,
                    paddingHorizontal: isMobile ? 10 : isTablet ? 18 : 14,
                    paddingVertical: isDesktop ? 8 : 14,
                    borderRightWidth: isDesktop ? (idx < 3 ? 1 : 0) : idx % 2 === 0 ? 1 : 0,
                    borderRightColor: C.border,
                    borderBottomWidth: !isDesktop && idx < 2 ? 1 : 0,
                    borderBottomColor: C.border,
                    backgroundColor: Platform.OS === "web" && hovered ? "#FCF9F1" : "transparent",
                    ...Platform.select({
                      web: { cursor: "pointer", transition: "background-color 0.16s" } as any,
                    }),
                  })}
                >
                  <View
                    style={{
                      width: isMobile ? 38 : 42,
                      height: isMobile ? 38 : 42,
                      borderRadius: 12,
                      backgroundColor: item.iconBg,
                      borderWidth: 1,
                      borderColor: item.iconBorder,
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <MaterialIcons name={item.icon} size={20} color={item.iconColor} />
                  </View>
                  <View style={{ alignItems: isMobile ? "center" : "flex-start", minWidth: 0 }}>
                    <Text
                      style={{
                        fontFamily: FONT_NUMERIC,
                        fontSize: isMobile ? 18 : 21,
                        lineHeight: isMobile ? 22 : 26,
                        fontWeight: "800",
                        color: item.key === "kyc" && !isKycDone ? C.amber : C.navy,
                        letterSpacing: -0.4,
                        textAlign: isMobile ? "center" : "left",
                      }}
                    >
                      {item.value}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={{
                        fontFamily: FONT_BODY,
                        fontSize: 12.5,
                        fontWeight: "700",
                        color: C.navy,
                        textAlign: isMobile ? "center" : "left",
                      }}
                    >
                      {item.label}
                    </Text>
                    {!isMobile && item.hint ? (
                      <Text
                        numberOfLines={1}
                        style={{
                          fontFamily: FONT_BODY,
                          fontSize: 11.5,
                          fontWeight: "500",
                          color: C.muted,
                          marginTop: 1,
                        }}
                      >
                        {item.hint}
                      </Text>
                    ) : null}
                  </View>
                </Pressable>
              ))}
            </View>
          </View>

          </>}
          {/* Main Workspace Area */}
          <View
            style={[
              containerStyle,
              {
                paddingTop: isMobile ? 22 : 30,
                paddingBottom: isMobile ? 28 : 40,
                gap: isMobile ? 24 : 30,
              },
            ]}
          >
            {role === "admin" && <NotificationFailures />}

            {role !== "advisor" && <>
            {/* Workspace Tools Grid (Balanced 3-column bento + full-width trailing strip) */}
            <View style={{ gap: 14 }}>
              <View style={styles.portfolioHeader}>
                <Text accessibilityRole="header" style={styles.sectionTitle}>
                  {isStaff ? "Workspace tools" : "Quick tools"}
                </Text>
              </View>

              <View style={[styles.grid, { gap: gridGap }]}>
                {gridSections.map((section, index) => {
                  const isEnabled = Boolean(section.route);
                  const fallbackIcons: React.ComponentProps<typeof MaterialIcons>["name"][] = [
                    "badge",
                    "group",
                    "fact-check",
                    "storefront",
                  ];
                  const iconName =
                    section.icon || fallbackIcons[index % fallbackIcons.length] || "space-dashboard";
                  const badge = quickToolBadge(section.route);

                  return (
                    <Pressable
                      key={section.title}
                      accessibilityRole="button"
                      accessibilityState={{ disabled: !isEnabled }}
                      disabled={!isEnabled}
                      onPress={() => section.route && router.push(section.route)}
                      style={({ hovered }: any) => [
                        styles.toolCard,
                        isMobile && styles.toolCardMobile,
                        { width: colWidth(toolCols, gridGap) },
                        !isEnabled && styles.disabledCard,
                        Platform.OS === "web" &&
                          hovered &&
                          isEnabled && {
                            borderColor: "rgba(232, 174, 0, 0.72)",
                            transform: [{ translateY: -2 }],
                            boxShadow: "0 18px 34px -18px rgba(20, 38, 62, 0.28)",
                          },
                      ]}
                    >
                      <View style={styles.toolCardTop}>
                        <View style={styles.goldIconTile}>
                          <MaterialIcons name={iconName} size={22} color={C.navy} />
                        </View>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                          {badge && (
                            <View
                              style={[
                                styles.toolBadge,
                                badge.tone === "gold" && styles.toolBadgeGold,
                                badge.tone === "green" && styles.toolBadgeGreen,
                                badge.tone === "amber" && styles.toolBadgeAmber,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.toolBadgeText,
                                  badge.tone === "green" && { color: C.green },
                                  badge.tone === "amber" && { color: C.amber },
                                ]}
                              >
                                {badge.label}
                              </Text>
                            </View>
                          )}
                          <View style={styles.arrowCircle}>
                            <MaterialIcons
                              name={isEnabled ? "arrow-forward" : "schedule"}
                              size={16}
                              color={C.navy}
                            />
                          </View>
                        </View>
                      </View>

                      <View style={{ gap: 6 }}>
                        <Text style={styles.cardTitle}>{section.title}</Text>
                        <Text style={styles.cardDescription}>{section.description}</Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>

              {trailingSection && (
                <Pressable
                  accessibilityRole="button"
                  disabled={!trailingSection.route}
                  onPress={() => trailingSection.route && router.push(trailingSection.route)}
                  style={({ hovered }: any) => [
                    styles.trailingToolStrip,
                    Platform.OS === "web" &&
                      hovered && {
                        borderColor: "rgba(232, 174, 0, 0.75)",
                        transform: [{ translateY: -1 }],
                        boxShadow: "0 14px 28px -18px rgba(20, 38, 62, 0.25)",
                      },
                  ]}
                >
                  <View style={styles.goldIconTile}>
                    <MaterialIcons name={trailingSection.icon || "insights"} size={22} color={C.navy} />
                  </View>
                  <View style={{ flex: 1, minWidth: 180, gap: 2 }}>
                    <Text style={styles.cardTitle}>{trailingSection.title}</Text>
                    <Text style={styles.cardDescription}>{trailingSection.description}</Text>
                  </View>
                  <View style={styles.trailingToolBtn}>
                    <Text style={styles.trailingToolBtnText}>
                      {trailingSection.actionLabel || "Open"}
                    </Text>
                    <MaterialIcons name="arrow-forward" size={15} color={C.navy} />
                  </View>
                </Pressable>
              )}
            </View>

            </>}
            {/* Active Portfolio Preview (when properties exist) */}
            {listings.length > 0 ? (
              <View style={{ gap: 14 }}>
                <View style={styles.portfolioHeader}>
                  <Text accessibilityRole="header" style={styles.sectionTitle}>
                    Your properties
                  </Text>
                  <TouchableOpacity
                    style={styles.viewAllBtn}
                    onPress={() => router.push("/my-properties")}
                    activeOpacity={0.75}
                  >
                    <Text style={styles.viewAllText}>View all ({listings.length})</Text>
                    <MaterialIcons name="arrow-forward" size={15} color={C.navy} />
                  </TouchableOpacity>
                </View>

                <View style={[styles.grid, { gap: gridGap }]}>
                  {listings.slice(0, 3).map((item: any) => {
                    const photo = item.media?.photos?.[0];
                    const price = formatPrice(item.price);
                    const districtRaw = item.location?.city || item.location?.district || "Bihar";
                    const district = titleCaseText(districtRaw) || "Bihar";
                    const state = titleCaseText(item.location?.state || "Bihar") || "Bihar";
                    const locationLabel = district.toLowerCase() === state.toLowerCase()
                      ? district
                      : `${district}, ${state}`;
                    const statusInfo = portfolioStatusMeta(item.status);
                    const isLive = item.status === "verified";
                    const typeName = item.type === "land" ? "Plot" : titleCaseText(item.type || "Property");
                    const areaSqft = Number(item.totalArea || 0);
                    const ratePerSqft = areaSqft > 0 && Number(item.price) > 0
                      ? Math.round(Number(item.price) / areaSqft)
                      : 0;
                    const refChip = item.referenceCode || `#${String(item._id || item.id || "").slice(-6).toUpperCase()}`;
                    const targetRoute = (isLive ? `/property/${item._id || item.id}` : `/verification/${item._id || item.id}`) as Href;

                    return (
                      <TouchableOpacity
                        key={item._id || item.id}
                        style={[
                          styles.portfolioCard,
                          { width: colWidth(portfolioCols, gridGap) },
                        ]}
                        onPress={() => router.push(targetRoute)}
                        activeOpacity={0.88}
                      >
                        <View style={styles.portfolioImageWrap}>
                          {photo ? (
                            <Image
                              source={{ uri: photo }}
                              style={styles.portfolioImage}
                              resizeMode="cover"
                              isPublic={isLive}
                              thumbnailWidth={600}
                            />
                          ) : (
                            <View style={styles.portfolioImagePlaceholder}>
                              <MaterialIcons name="landscape" size={32} color="rgba(20, 38, 62, 0.35)" />
                            </View>
                          )}
                          <View style={styles.portfolioBadgeWrap}>
                            <View style={[styles.statusPill, { backgroundColor: statusInfo.bg, borderWidth: 1, borderColor: statusInfo.border }]}>
                              <MaterialIcons
                                name={statusInfo.icon}
                                size={12}
                                color={statusInfo.color}
                              />
                              <Text style={[styles.statusPillText, { color: statusInfo.color }]}>
                                {statusInfo.label}
                              </Text>
                            </View>
                            <View style={styles.typePill}>
                              <Text style={styles.typePillText}>{typeName}</Text>
                            </View>
                          </View>
                          <View style={styles.refPillWrap}>
                            <Text style={styles.refPillText}>{refChip}</Text>
                          </View>
                        </View>
                        <View style={styles.portfolioBody}>
                          <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
                            <Text style={styles.portfolioPrice}>{price}</Text>
                            {ratePerSqft > 0 && (
                              <Text style={styles.portfolioRate}>
                                ₹{ratePerSqft.toLocaleString("en-IN")}/sq ft
                              </Text>
                            )}
                          </View>
                          <Text style={styles.portfolioTitle} numberOfLines={1}>
                            {item.title ? titleCaseText(item.title) : `${typeName} in ${district}`}
                          </Text>
                          <View style={styles.portfolioLocRow}>
                            <MaterialIcons name="location-on" size={13} color={C.muted} />
                            <Text style={styles.portfolioLocText} numberOfLines={1}>
                              {locationLabel}
                            </Text>
                          </View>
                          <View style={styles.portfolioFoot}>
                            <Text style={styles.portfolioAreaText}>
                              {areaSqft > 0 ? `${areaSqft.toLocaleString("en-IN")} sq ft` : "Area pending"}
                            </Text>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                              <Text style={styles.portfolioLinkText}>
                                {isLive ? "View live" : "Track"}
                              </Text>
                              <MaterialIcons name="arrow-forward" size={13} color={C.navy} />
                            </View>
                          </View>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            ) : !isStaff ? (
              <View style={[styles.promoBanner, isMobile && styles.promoBannerCompact]}>
                <View style={styles.goldIconTile}>
                  <MaterialIcons name="home-work" size={22} color={C.navy} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.promoTitle}>Have a property to sell in Bihar?</Text>
                  <Text style={styles.promoSubtitle}>
                    Submit your property details and map coordinates for review.
                  </Text>
                </View>
                <TouchableOpacity
                  style={[styles.goldBtn, isMobile && { alignSelf: "flex-start" }]}
                  onPress={() => router.push("/post")}
                  activeOpacity={0.85}
                >
                  <MaterialIcons name="add" size={18} color={C.navy} />
                  <Text style={styles.goldBtnLabel}>Post Property</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {/* Clean Account Strip */}
            <View style={[styles.accountBar, (isMobile || isTablet) && styles.accountCompact]}>
              <View style={styles.accountIdentity}>
                <View style={styles.accountAvatar}>
                  <Text style={styles.accountAvatarText}>
                    {user.name?.charAt(0).toUpperCase() || "U"}
                  </Text>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Text style={styles.accountTitle} numberOfLines={1}>
                      {user.name || "MalikSe Member"}
                    </Text>
                    {isKycDone && <MaterialIcons name="verified" size={15} color={C.green} />}
                  </View>
                  <Text style={styles.accountDescription} numberOfLines={1}>
                    {user.mobile ? `+91 ${user.mobile}` : user.email || "Registered account"} · {user.role === "user" ? "Member Account" : titleCaseText(user.role)}
                  </Text>
                </View>
              </View>

              <View style={styles.accountActions}>
                <TouchableOpacity
                  accessibilityRole="button"
                  style={styles.profileButton}
                  onPress={() => router.push("/profile")}
                  activeOpacity={0.8}
                >
                  <MaterialIcons name="person" size={15} color={C.white} />
                  <Text style={styles.profileButtonLabel}>Profile</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  accessibilityRole="button"
                  style={styles.kycButton}
                  onPress={() => router.push("/kyc")}
                  activeOpacity={0.8}
                >
                  <MaterialIcons name="verified-user" size={15} color={C.navy} />
                  <Text style={styles.kycButtonLabel}>Identity & KYC</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  accessibilityRole="button"
                  style={styles.signOut}
                  onPress={() => {
                    authService.logout().finally(() => router.replace("/login"));
                  }}
                  activeOpacity={0.8}
                >
                  <MaterialIcons name="logout" size={15} color={C.danger} />
                  <Text style={styles.signOutLabel}>Sign out</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </View>

        <WebFooter />
      </ScrollView>
    </View>
  );
}

const styles = premiumStyles({
  screen: {
    flex: 1,
    backgroundColor: C.bg,
  },

  // Navy Header Band
  heroBand: {
    backgroundColor: C.navy,
    position: "relative",
    overflow: "hidden",
  },
  heroAccentLayer: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    overflow: "hidden",
  },
  heroHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 24,
    flexWrap: "wrap",
  },
  heroHeaderRowMobile: {
    flexDirection: "column",
    alignItems: "flex-start",
    gap: 16,
  },
  heroHeaderText: {
    flex: 1,
    minWidth: 240,
  },
  heroHeading: {
    fontFamily: FONT_DISPLAY,
    fontSize: 38,
    lineHeight: 44,
    fontWeight: "600",
    letterSpacing: -0.9,
    color: C.white,
  },
  heroHeadingTablet: {
    fontSize: 32,
    lineHeight: 38,
  },
  heroHeadingMobile: {
    fontSize: 27,
    lineHeight: 33,
  },
  heroSubheading: {
    fontFamily: FONT_BODY,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: "500",
    color: "rgba(255, 255, 255, 0.78)",
    marginTop: 6,
    maxWidth: 620,
  },
  heroCtaGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flexShrink: 0,
  },
  heroCtaGroupMobile: {
    width: "100%",
  },
  ctaBtnMobile: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  goldBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: 44,
    paddingHorizontal: 18,
    backgroundColor: C.gold,
    borderRadius: 12,
    cursor: "pointer",
    ...Platform.select({
      web: {
        transition: "background-color 0.16s, transform 0.16s",
        boxShadow: "0 10px 20px -10px rgba(232, 174, 0, 0.85)",
      } as any,
    }),
  },
  goldBtnLabel: {
    fontFamily: FONT_BODY,
    color: C.navy,
    fontSize: 13.5,
    fontWeight: "800",
  },
  glassBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: 44,
    paddingHorizontal: 18,
    backgroundColor: "rgba(255, 255, 255, 0.11)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.22)",
    borderRadius: 12,
    cursor: "pointer",
    ...Platform.select({
      web: { transition: "background-color 0.16s" } as any,
    }),
  },
  glassBtnLabel: {
    fontFamily: FONT_BODY,
    color: C.white,
    fontSize: 13.5,
    fontWeight: "700",
  },

  // Floating 4-Column Metric Strip
  kpiStrip: {
    backgroundColor: C.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.border,
    paddingVertical: 10,
    paddingHorizontal: 8,
    flexDirection: "row",
    flexWrap: "wrap",
    overflow: "hidden",
    ...Platform.select({
      web: {
        boxShadow: "0 18px 38px -16px rgba(12, 26, 44, 0.22), 0 4px 10px -4px rgba(12, 26, 44, 0.06)",
      } as any,
    }),
  },

  // Section Titles & Grids
  sectionTitle: {
    fontFamily: FONT_DISPLAY,
    color: C.navy,
    fontWeight: "600",
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.4,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  toolCard: {
    minHeight: 158,
    borderRadius: 18,
    padding: 20,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    justifyContent: "space-between",
    gap: 14,
    cursor: "pointer",
    ...Platform.select({
      web: {
        transition: "transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease",
        boxShadow: "0 10px 24px -18px rgba(20, 38, 62, 0.24)",
      } as any,
    }),
  },
  toolCardMobile: {
    minHeight: 132,
    padding: 18,
  },
  disabledCard: {
    opacity: 0.6,
  },
  toolCardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  toolBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: C.bg,
    borderWidth: 1,
    borderColor: C.border,
  },
  toolBadgeGold: {
    backgroundColor: C.goldBg,
    borderColor: C.goldBorder,
  },
  toolBadgeGreen: {
    backgroundColor: C.greenBg,
    borderColor: "rgba(11, 138, 62, 0.24)",
  },
  toolBadgeAmber: {
    backgroundColor: C.amberBg,
    borderColor: "rgba(180, 83, 9, 0.24)",
  },
  toolBadgeText: {
    fontFamily: FONT_BODY,
    fontSize: 11.5,
    fontWeight: "700",
    color: C.navy,
  },
  trailingToolStrip: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 16,
    padding: 18,
    paddingHorizontal: 20,
    borderRadius: 18,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    cursor: "pointer",
    ...Platform.select({
      web: {
        transition: "transform 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease",
        boxShadow: "0 10px 24px -18px rgba(20, 38, 62, 0.22)",
      } as any,
    }),
  },
  trailingToolBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 15,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: C.goldBg,
    borderWidth: 1,
    borderColor: C.goldBorder,
  },
  trailingToolBtnText: {
    fontFamily: FONT_BODY,
    fontSize: 13,
    fontWeight: "800",
    color: C.navy,
  },
  goldIconTile: {
    width: 44,
    height: 44,
    borderRadius: 13,
    backgroundColor: C.goldBg,
    borderWidth: 1,
    borderColor: C.goldBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  arrowCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: C.bg,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: "center",
    justifyContent: "center",
  },
  cardTitle: {
    fontFamily: FONT_BODY,
    fontSize: 16.5,
    fontWeight: "800",
    letterSpacing: -0.2,
    color: C.navy,
    lineHeight: 22,
  },
  cardDescription: {
    fontFamily: FONT_BODY,
    color: C.muted,
    fontSize: 13.5,
    lineHeight: 20,
  },

  // Active Portfolio Preview
  portfolioHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  viewAllBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    cursor: "pointer",
  },
  viewAllText: {
    fontFamily: FONT_BODY,
    fontSize: 12.5,
    fontWeight: "700",
    color: C.navy,
  },
  portfolioCard: {
    backgroundColor: C.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: C.border,
    overflow: "hidden",
    cursor: "pointer",
    ...Platform.select({
      web: {
        boxShadow: "0 10px 24px -18px rgba(20, 38, 62, 0.24)",
      } as any,
    }),
  },
  portfolioImageWrap: {
    width: "100%",
    height: 176,
    backgroundColor: "#EFECE2",
    position: "relative",
  },
  portfolioImage: {
    width: "100%",
    height: "100%",
  },
  portfolioImagePlaceholder: {
    width: "100%",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#EFECE2",
  },
  portfolioBadgeWrap: {
    position: "absolute",
    top: 10,
    left: 10,
    right: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  typePill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: "rgba(20, 38, 62, 0.84)",
  },
  typePillText: {
    fontFamily: FONT_BODY,
    fontSize: 10.5,
    fontWeight: "700",
    color: C.white,
  },
  refPillWrap: {
    position: "absolute",
    left: 10,
    bottom: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
    backgroundColor: "rgba(255, 255, 255, 0.94)",
  },
  refPillText: {
    fontFamily: FONT_NUMERIC,
    fontSize: 10.5,
    fontWeight: "800",
    color: C.navy,
    letterSpacing: 0.4,
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.96)",
  },
  statusPillText: {
    fontFamily: FONT_BODY,
    fontSize: 11,
    fontWeight: "700",
  },
  portfolioBody: {
    padding: 15,
    gap: 3,
  },
  portfolioPrice: {
    fontFamily: FONT_NUMERIC,
    fontSize: 19,
    fontWeight: "800",
    color: C.navy,
    letterSpacing: -0.3,
  },
  portfolioRate: {
    fontFamily: FONT_BODY,
    fontSize: 11.5,
    fontWeight: "700",
    color: C.muted,
  },
  portfolioTitle: {
    fontFamily: FONT_BODY,
    fontSize: 14.5,
    fontWeight: "700",
    color: C.navy,
    marginTop: 2,
  },
  portfolioLocRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 2,
  },
  portfolioLocText: {
    fontFamily: FONT_BODY,
    fontSize: 12.5,
    color: C.muted,
    fontWeight: "600",
    flex: 1,
  },
  portfolioFoot: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "rgba(20, 38, 62, 0.08)",
  },
  portfolioAreaText: {
    fontFamily: FONT_BODY,
    fontSize: 12,
    fontWeight: "700",
    color: "#475569",
  },
  portfolioLinkText: {
    fontFamily: FONT_BODY,
    fontSize: 12.5,
    fontWeight: "800",
    color: C.navy,
  },

  // Consumer 0-Listing Prompt
  promoBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    padding: 20,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 18,
  },
  promoBannerCompact: {
    flexDirection: "column",
    alignItems: "flex-start",
    gap: 14,
  },
  promoTitle: {
    fontFamily: FONT_BODY,
    fontSize: 15.5,
    fontWeight: "800",
    color: C.navy,
    lineHeight: 22,
  },
  promoSubtitle: {
    fontFamily: FONT_BODY,
    fontSize: 13.5,
    color: C.muted,
    marginTop: 2,
    lineHeight: 19,
  },

  // Account Strip
  accountBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 18,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 18,
    gap: 16,
    ...Platform.select({
      web: {
        boxShadow: "0 10px 24px -18px rgba(20, 38, 62, 0.2)",
      } as any,
    }),
  },
  accountCompact: {
    flexDirection: "column",
    alignItems: "stretch",
  },
  accountIdentity: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  accountAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: C.navy,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  accountAvatarText: {
    fontFamily: FONT_BODY,
    fontSize: 16,
    fontWeight: "800",
    color: C.gold,
  },
  accountTitle: {
    fontFamily: FONT_BODY,
    fontSize: 16,
    fontWeight: "800",
    color: C.navy,
  },
  accountDescription: {
    fontFamily: FONT_BODY,
    fontSize: 13,
    color: C.muted,
    marginTop: 2,
    textTransform: "capitalize",
  },
  accountActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
  },
  profileButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: C.navy,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 9,
    cursor: "pointer",
  },
  profileButtonLabel: {
    fontFamily: FONT_BODY,
    color: C.white,
    fontSize: 13,
    fontWeight: "700",
  },
  kycButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: C.goldBg,
    borderWidth: 1,
    borderColor: C.goldBorder,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 9,
    cursor: "pointer",
  },
  kycButtonLabel: {
    fontFamily: FONT_BODY,
    color: C.navy,
    fontSize: 13,
    fontWeight: "700",
  },
  signOut: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.dangerBorder,
    cursor: "pointer",
  },
  signOutLabel: {
    fontFamily: FONT_BODY,
    fontSize: 13,
    color: C.danger,
    fontWeight: "700",
  },

});
