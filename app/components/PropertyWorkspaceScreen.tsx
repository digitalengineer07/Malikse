import React, { useCallback, useState } from "react";
import { ActivityIndicator, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Redirect, useFocusEffect, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { MaterialIcons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Location from "expo-location";
import { AccountHeaderBackdrop, accountHeaderStyle } from "./AccountHeaderBackdrop";
import AccountArtworkFooter from "./AccountArtworkFooter";
import { BrandLockup } from "./BrandLockup";
import { FeedbackBanner } from "./FeedbackBanner";
import GovernmentDisclaimerCard from "./GovernmentDisclaimerCard";
import MiniMapPreview from "./MiniMapPreview";
import OfferSheet from "./OfferSheet";
import SiteVisitBookingModal from "./SiteVisitBookingModal";
import PropertyImage from "./PropertyImage";
import PublicPropertyDetails from "./PublicPropertyDetails";
import { Action, Field, ui, WorkflowScreen } from "./WorkflowUI";
import { chatApi } from "../src/features/chat";
import { documentService } from "../src/services/documentService";
import { hydrateUserAffinity, trackPropertyInteraction } from "../src/services/recommendationEngine";
import api from "../src/services/authService";
import { userService } from "../src/services/userService";
import { actorId, Listing, workflowService } from "../src/services/workflowService";
import { useAuthStore } from "../src/store/authStore";
import type { Property } from "../src/types/property.types";
import { dashboardRoutes } from "../src/utils/accountRoutes";
import { getFallbackPropertyPhotoSource, resolvePropertyPhotoSource } from "../src/utils/propertyImages";
import {
  localizeHistoryAction,
  localizePropertyStatus,
  localizePropertyType,
  localizeReviewCheck,
  localizeRole,
  useL,
  type Language,
} from "../src/i18n/localize";
import { useLanguageStore } from "../src/store/languageStore";

type IconName = React.ComponentProps<typeof MaterialIcons>["name"];
type WorkspaceTab = "overview" | "records" | "review";

const navy = "#14263E";
const muted = "#536174";
const sun = "#FCC61C";
const sunSoft = "#FFF1C0";
const creamSurface = "#F5F2E9";
const border = "#DEDCD5";

const statusBadgeTones: Record<string, { bg: string; text: string }> = {
  verified: { bg: "#E1F2E7", text: "#245A3B" },
  rejected: { bg: "#FBE7EA", text: "#882A40" },
  pending: { bg: sunSoft, text: "#705213" },
  advisor_verified: { bg: sunSoft, text: "#705213" },
  queued: { bg: sunSoft, text: "#705213" },
  correction_required: { bg: "#FCEBD9", text: "#8C4518" },
  sold: { bg: "#E7EDF8", text: "#304F7D" },
};

const reviewCheckKeys = [
  "ownership",
  "location",
  "boundaries",
  "area",
  "disclosures",
  "documentsReviewed",
] as const;

const historyStatusMap: Record<string, { en: string; hi: string }> = {
  queued: { en: "Queued for processing", hi: "प्रोसेसिंग के लिए कतार में" },
  pending: { en: "Awaiting staff review", hi: "स्टाफ जांच बाकी है" },
  advisor_verified: { en: "Awaiting verifier review", hi: "वेरिफायर जांच बाकी है" },
  verified: { en: "Verified · Published", hi: "सत्यापित · प्रकाशित" },
};

function recordedDate(value?: string, language: Language = "en") {
  const date = value ? new Date(value) : undefined;
  return date && Number.isFinite(date.getTime()) ? date.toLocaleString(language === "hi" ? "hi-IN" : "en-IN") : undefined;
}

function readableLabel(value: string) {
  const label = value.replace(/[_-]+/g, " ");
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function historyStatus(status: string, language: Language) {
  const mapped = historyStatusMap[status];
  if (mapped) return mapped[language];
  return localizePropertyStatus(status, language);
}

/** Consistent icon + Fraunces section heading + optional count badge for workspace cards. */
function SectionHeader({ icon, title, badge }: { icon: IconName; title: string; badge?: string }) {
  return (
    <View style={styles.sectionHeader}>
      <View style={styles.sectionIcon}>
        <MaterialIcons name={icon} size={18} color={navy} />
      </View>
      <Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>
      {!!badge && (
        <View style={styles.sectionBadge}>
          <Text style={styles.sectionBadgeText}>{badge}</Text>
        </View>
      )}
    </View>
  );
}

/** Compact key/value row for disclosures and land records without card clutter. */
function InfoRow({
  label,
  value,
  tone = "neutral",
}: {
  label: string;
  value?: string | number;
  tone?: "neutral" | "warn";
}) {
  const { tx } = useL();
  const hasValue = value !== undefined && value !== null && String(value).trim() !== "";
  const display = hasValue ? String(value) : tx("Not recorded", "दर्ज नहीं");
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      {tone === "warn" && hasValue ? (
        <View style={styles.warnPill}>
          <Text style={styles.warnPillText}>{display}</Text>
        </View>
      ) : (
        <Text selectable style={[styles.infoValue, !hasValue && styles.infoMuted]}>{display}</Text>
      )}
    </View>
  );
}

/** Photo-first hero banner showing seller photos (or clearly labeled fallback art) with status & type overlays. */
function HeroPhotoBanner({
  property,
  statusLabel,
  statusTone,
}: {
  property: Listing;
  statusLabel: string;
  statusTone: { bg: string; text: string };
}) {
  const { language, tx } = useL();
  const [selected, setSelected] = useState(0);
  const uploadedPhotos = (property.media?.photos ?? []).filter(
    uri => typeof uri === "string" && uri.trim().length > 0
  );
  const hasUploaded = uploadedPhotos.length > 0;
  const count = uploadedPhotos.length;
  const index = hasUploaded ? selected % count : 0;
  const source = hasUploaded
    ? { uri: uploadedPhotos[index] }
    : resolvePropertyPhotoSource(property);
  const fallbackSource = getFallbackPropertyPhotoSource(property, index);
  const typeLabel = localizePropertyType(property.type, language);

  const slide = (direction: number) => {
    if (!count) return;
    setSelected(current => (current % count + direction + count) % count);
  };

  return (
    <View style={styles.heroMedia}>
      <PropertyImage
        key={hasUploaded ? uploadedPhotos[index] : `fallback-${property._id}`}
        source={source}
        fallbackSource={fallbackSource}
        style={styles.heroImage}
        resizeMode="cover"
        accessibilityLabel={
          hasUploaded
            ? tx(`Listing photo ${index + 1} of ${count}`, `संपत्ति फोटो ${index + 1} / ${count}`)
            : tx(`Sample cover image for ${typeLabel}`, `${typeLabel} की सैंपल फोटो`)
        }
      />
      <View pointerEvents="none" style={styles.heroBottomShade} />

      <View style={styles.heroTopOverlays}>
        <View style={styles.typeOverlayPill}>
          <MaterialIcons name="home-work" size={13} color={sun} />
          <Text style={styles.typeOverlayText}>{typeLabel}</Text>
        </View>
        <View style={[styles.statusBadge, { backgroundColor: statusTone.bg }]}>
          <Text style={[styles.statusText, { color: statusTone.text }]}>{statusLabel}</Text>
        </View>
      </View>

      {count > 1 && (
        <View pointerEvents="box-none" style={styles.mediaControls}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tx("Previous listing photo", "पिछली फोटो")}
            onPress={() => slide(-1)}
            style={styles.mediaArrowTarget}
          >
            <View style={styles.mediaArrow}>
              <MaterialIcons name="chevron-left" size={20} color="#fff" />
            </View>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tx("Next listing photo", "अगली फोटो")}
            onPress={() => slide(1)}
            style={styles.mediaArrowTarget}
          >
            <View style={styles.mediaArrow}>
              <MaterialIcons name="chevron-right" size={20} color="#fff" />
            </View>
          </Pressable>
        </View>
      )}

      <View pointerEvents="none" style={styles.heroBottomOverlays}>
        {!hasUploaded && (
          <View style={styles.samplePhotoPill}>
            <MaterialIcons name="photo-camera" size={13} color="#fff" />
            <Text style={styles.samplePhotoText}>{tx("No seller photos uploaded", "विक्रेता ने फोटो अपलोड नहीं किए हैं")}</Text>
          </View>
        )}
        {hasUploaded && (
          <View style={styles.photoCounterPill} accessibilityLiveRegion="polite">
            <MaterialIcons name="photo-library" size={13} color={sun} />
            <Text style={styles.photoCounterText}>{index + 1} / {count}</Text>
          </View>
        )}
      </View>
    </View>
  );
}

export default function PropertyWorkspaceScreen({ publicView = false }: { publicView?: boolean }) {
  const { language, tx } = useL();
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  const router = useRouter();
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { user, authState, hydrated } = useAuthStore();
  const [property, setProperty] = useState<Listing | null>(null);
  const [tabState, setTabState] = useState<{ id: string; tab: WorkspaceTab }>({ id, tab: "overview" });
  const [boundaryState, setBoundaryState] = useState<{ id: string; open: boolean }>({ id, open: false });
  const activeTab = tabState.id === id ? tabState.tab : "overview";
  const showBoundaryPoints = boundaryState.id === id && boundaryState.open;
  const [docCursor, setDocCursor] = useState<string>();
  const [staffCursor, setStaffCursor] = useState<string>();
  const [docs, setDocs] = useState<any[]>([]);
  const [staff, setStaff] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notes, setNotes] = useState("");
  const [signature, setSignature] = useState("");
  const [checklist, setChecklist] = useState<Record<string, boolean>>({});
  const [gps, setGps] = useState<{ lat: number; lng: number }>();
  const [revision, setRevision] = useState(0);
  const [expandedEvent, setExpandedEvent] = useState<string>();
  const [showOffer, setShowOffer] = useState(false);
  const [showVisit, setShowVisit] = useState(false);
  const [offerResult, setOfferResult] = useState("");
  const [isSaved, setIsSaved] = useState(false);

  useFocusEffect(useCallback(() => {
    let active = true;
    if (!publicView && authState !== "AUTHENTICATED") return;
    setLoading(true); setError(""); setProperty(null); setDocs([]); setChecklist({}); setGps(undefined); setNotes(""); setSignature("");
    (async () => {
      try {
        const result = await workflowService.detail(id, publicView);
        if (!active) return;
        setProperty(result);
        if (publicView) void hydrateUserAffinity().then(() => { if (active) trackPropertyInteraction(result as unknown as Property, "view"); });
        if (!publicView) {
          const documents = await documentService.getDocuments(id);
          if (active) { setDocs(documents); setDocCursor((documents as any).nextCursor); }
          if (user?.role === "admin") {
            const response = await api.get("/admin/staff");
            if (active) { setStaff(response.data); setStaffCursor(response.data.nextCursor); }
          }
        } else if (authState === "AUTHENTICATED" && user) {
          const saved = await userService.isWishlisted(id);
          if (active) setIsSaved(saved);
        }
      } catch (cause: any) {
        if (active) {
          const hi = useLanguageStore.getState().language === "hi";
          setError(cause.response?.data?.message || (hi ? "संपत्ति लोड नहीं हो सकी" : "Could not load property"));
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  // Account changes and successful mutations must invalidate the loaded private record.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, publicView, authState, user?.id, user?.role, revision]));

  if (!publicView && !hydrated) return <ActivityIndicator />;
  if (!publicView && (!user || authState !== "AUTHENTICATED")) return <Redirect href="/login" />;

  const run = async (action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true); setError("");
    try { await action(); setRevision(value => value + 1); }
    catch (cause: any) {
      const hi = useLanguageStore.getState().language === "hi";
      setError(cause.response?.data?.message || cause.message || (hi ? "कार्रवाई विफल रही" : "Action failed"));
    }
    finally { setBusy(false); }
  };

  const captureGps = async () => {
    setBusy(true); setError("");
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const hi = useLanguageStore.getState().language === "hi";
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== "granted") {
        throw new Error(hi ? "साइट चेक-इन के लिए लोकेशन की अनुमति ज़रूरी है" : "Location permission is required for a site check-in");
      }
      const result = await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(
            () => reject(new Error(hi ? "लोकेशन मिलने में समय लगा। GPS जांचें और फिर कोशिश करें।" : "Location took too long. Check GPS and try again.")),
            15000
          );
        }),
      ]);
      setGps({ lat: result.coords.latitude, lng: result.coords.longitude });
    } catch (cause: any) {
      setError(cause.message || (hi ? "लोकेशन कैप्चर नहीं हो सकी" : "Unable to capture location"));
    } finally {
      clearTimeout(timeout);
      setBusy(false);
    }
  };

  const canReview = !publicView && property && (
    (user?.role === "advisor" && property.status === "pending" && actorId(property.assignedAdvisorId) === user.id) ||
    (user?.role === "verifier" && actorId(property.assignedVerifierId) === user.id &&
      (property.status === "advisor_verified" || (property.status === "pending" && !actorId(property.assignedAdvisorId))))
  );
  const keys = reviewCheckKeys;

  if (publicView && !loading && property) {
    return (
      <PublicPropertyDetails
        property={property}
        isSaved={isSaved}
        onToggleSave={async () => {
          if (!user || authState !== "AUTHENTICATED") return router.push("/login");
          const previous = isSaved;
          setIsSaved(!previous);
          try {
            const res = await userService.toggleWishlist(id);
            setIsSaved(res.isWishlisted);
            if (res.isWishlisted) { await hydrateUserAffinity(); trackPropertyInteraction(property as unknown as Property, "save"); }
          } catch {
            setIsSaved(previous);
          }
        }}
        canOffer={!user || user.role === "user" || user.role === "agent"}
        onBookVisit={() => setShowVisit(true)}
        onOffer={() => {
          if (!user || authState !== "AUTHENTICATED") router.push("/login");
          else if (!user.isVerifiedIdentity) router.push("/kyc");
          else setShowOffer(true);
        }}
      >
        {!!error && <Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
        {showOffer && (
          <Modal transparent animationType="slide" onRequestClose={() => setShowOffer(false)}>
            <View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "#10233470" }}>
              <ScrollView style={{ maxHeight: "85%", width: "100%", maxWidth: 650, alignSelf: "center", backgroundColor: "white", borderTopLeftRadius: 28, borderTopRightRadius: 28 }}>
                <OfferSheet
                  propertyId={id}
                  askingPrice={property.price}
                  onCancel={() => setShowOffer(false)}
                  onSubmit={async amount => {
                    setError("");
                    const hi = useLanguageStore.getState().language === "hi";
                    await chatApi.submitInquiry({
                      propertyId: id,
                      message: hi ? "मैं इस संपत्ति के लिए ऑफ़र देना चाहता/चाहती हूं।" : "I would like to make an offer.",
                      offerAmount: amount,
                    });
                    setShowOffer(false);
                    setOfferResult(hi ? "आपका ऑफ़र भेज दिया गया है।" : "Your offer was submitted.");
                  }}
                />
              </ScrollView>
            </View>
          </Modal>
        )}
        {!!offerResult && <Text style={ui.text}>{offerResult}</Text>}
        <SiteVisitBookingModal
          visible={showVisit}
          propertyId={id}
          propertyTitle={property.title}
          propertyLocation={`${property.location?.district || ""}, ${property.location?.state || ""}`}
          onClose={() => setShowVisit(false)}
        />
      </PublicPropertyDetails>
    );
  }

  const refresh = () => setRevision(value => value + 1);
  const workspaceHeader = !publicView ? (
    <View style={[styles.header, { paddingTop: insets.top + 14 }]}>
      {focused && <StatusBar style="light" />}
      <AccountHeaderBackdrop top={insets.top + 4} />
      <View style={styles.headerInner}>
        <View style={styles.toolbar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tx("Go back", "पीछे जाएं")}
            style={styles.headerButton}
            onPress={() => router.canGoBack() ? router.back() : router.replace(user?.role === "advisor" ? "/advisor/properties" : dashboardRoutes[user?.role ?? "user"])}
          >
            <MaterialIcons name="arrow-back" size={22} color="#fff" />
          </Pressable>
          <BrandLockup style={styles.brand} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tx("Refresh verification", "वेरिफिकेशन रीफ्रेश करें")}
            disabled={busy || loading}
            onPress={refresh}
            style={styles.headerButton}
          >
            {loading ? <ActivityIndicator color={sun} /> : <MaterialIcons name="refresh" size={22} color="#fff" />}
          </Pressable>
        </View>
        <View style={accountHeaderStyle.titleGroup}>
          <Text accessibilityRole="header" style={[styles.heading, accountHeaderStyle.heading]}>{tx("Verification workspace", "वेरिफिकेशन कार्यक्षेत्र")}</Text>
          <Text style={styles.headerHint}>
            {tx("Review property details, records, and inspection history.", "संपत्ति विवरण, दस्तावेज़ और जांच इतिहास देखें।")}
          </Text>
        </View>
      </View>
    </View>
  ) : undefined;

  const statusTone = property ? (statusBadgeTones[property.status] ?? { bg: sunSoft, text: navy }) : { bg: sunSoft, text: navy };
  const statusLabel = property
    ? (property.status === "verified" ? tx("Verified · Published", "सत्यापित · प्रकाशित") : localizePropertyStatus(property.status, language))
    : "";
  const assignedStaffIds = new Set(
    [actorId(property?.assignedAdvisorId), actorId(property?.assignedVerifierId)].filter(Boolean)
  );
  const activeReviewers = staff.filter(person => person.isActive !== false && ["advisor", "verifier"].includes(person.role));

  return (
    <View style={styles.screen}>
      <WorkflowScreen
        title={publicView ? tx("Property details", "संपत्ति विवरण") : tx("Verification workspace", "वेरिफिकेशन कार्यक्षेत्र")}
        header={workspaceHeader}
        contentStyle={styles.content}
        backgroundColor={creamSurface}
      >
        {publicView && <Action title={tx("Refresh", "रीफ्रेश")} secondary onPress={refresh} disabled={busy} />}
        {!!error && <FeedbackBanner variant="error" title={tx("Action required", "ध्यान दें")} message={error} onDismiss={() => setError("")} />}

        {loading && (
          <View style={styles.loadingCard}>
            <ActivityIndicator color={navy} />
            <Text style={styles.helperText}>{tx("Loading verification workspace…", "वेरिफिकेशन कार्यक्षेत्र लोड हो रहा है…")}</Text>
          </View>
        )}

        {!loading && property && (
          <>
            <View style={styles.heroCard}>
              <HeroPhotoBanner key={property._id} property={property} statusLabel={statusLabel} statusTone={statusTone} />

              <View style={styles.heroBody}>
                <Text accessibilityRole="header" style={styles.propertyTitle}>
                  {property.title || tx(
                    `${localizePropertyType(property.type, language)} in ${property.location.district}`,
                    `${property.location.district} में ${localizePropertyType(property.type, language)}`
                  )}
                </Text>

                <View style={styles.priceRow}>
                  <Text style={styles.price}>₹{property.price.toLocaleString("en-IN")}</Text>
                  <View style={styles.termsPill}>
                    <Text style={styles.termsPillText}>{property.negotiable ? tx("Negotiable", "मोलभाव संभव") : tx("Fixed price", "तय कीमत")}</Text>
                  </View>
                </View>

                <View style={styles.location}>
                  <MaterialIcons name="place" size={16} color={muted} />
                  <Text style={styles.locationText}>
                    {[property.streetAddress, property.location.district, property.location.state].filter(Boolean).join(", ")}
                  </Text>
                </View>

                <View style={styles.quickSpecStrip}>
                  <View style={styles.quickSpecCell}>
                    <Text style={styles.specLabel}>{tx("Type", "प्रकार")}</Text>
                    <Text style={styles.specValue}>{localizePropertyType(property.type, language)}</Text>
                  </View>
                  <View style={styles.quickSpecDivider} />
                  <View style={styles.quickSpecCell}>
                    <Text style={styles.specLabel}>{tx("Total area", "कुल क्षेत्रफल")}</Text>
                    <Text style={styles.specValue}>
                      {Number.isFinite(property.totalArea) ? `${property.totalArea.toLocaleString("en-IN")} sq.ft` : "—"}
                    </Text>
                  </View>
                  <View style={styles.quickSpecDivider} />
                  <View style={styles.quickSpecCell}>
                    <Text style={styles.specLabel}>{tx("Sellable", "बिक्री योग्य")}</Text>
                    <Text style={styles.specValue}>
                      {Number.isFinite(property.sellableArea) ? `${property.sellableArea.toLocaleString("en-IN")} sq.ft` : "—"}
                    </Text>
                  </View>
                </View>
              </View>
            </View>

            {!!property.rejectionReason && (
              <FeedbackBanner variant="error" title={tx("Review feedback", "जांच टिप्पणी")} message={property.rejectionReason} />
            )}

            {["user", "agent", "malikse"].includes(user?.role || "") &&
              (["draft", "correction_required"].includes(property.status) ||
                (property.status === "verified" &&
                  !property.badges?.fullyVerified &&
                  ["agent", "malikse"].includes(user?.role || "") &&
                  ["agent", "malikse"].includes(property.listingSource || ""))) && (
              <Pressable
                accessibilityRole="button"
                style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
                onPress={() => router.push({ pathname: "/listing/create", params: { id } })}
              >
                <MaterialIcons name="edit" size={18} color={navy} />
                <Text style={styles.primaryButtonText}>
                  {property.status === "verified"
                    ? tx("Edit live listing", "लाइव लिस्टिंग संपादित करें")
                    : user?.role === "user"
                      ? tx("Edit and submit for review", "सुधारें और फिर जांच के लिए भेजें")
                      : tx("Edit and publish", "सुधारें और प्रकाशित करें")}
                </Text>
              </Pressable>
            )}

            {!publicView && (
              <View style={styles.tabBar}>
                {([
                  { id: "overview", label: tx("Overview", "मुख्य जानकारी"), icon: "explore" as IconName },
                  { id: "records", label: tx("Records", "दस्तावेज़"), icon: "folder-shared" as IconName, count: docs.length || undefined },
                  { id: "review", label: tx("Review", "जांच"), icon: "fact-check" as IconName, dot: Boolean(canReview) },
                ]).map(tab => {
                  const selected = activeTab === tab.id;
                  return (
                    <Pressable
                      key={tab.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      style={({ pressed }) => [styles.tabButton, selected && styles.tabButtonSelected, pressed && styles.pressed]}
                      onPress={() => setTabState({ id, tab: tab.id as WorkspaceTab })}
                    >
                      <MaterialIcons name={tab.icon} size={16} color={selected ? navy : muted} />
                      <Text style={[styles.tabText, selected && styles.tabTextSelected]}>{tab.label}</Text>
                      {tab.count !== undefined && (
                        <View style={[styles.tabCount, selected && styles.tabCountSelected]}>
                          <Text style={styles.tabCountText}>{tab.count}</Text>
                        </View>
                      )}
                      {tab.dot && <View style={styles.tabAlertDot} />}
                    </Pressable>
                  );
                })}
              </View>
            )}

            {(publicView || activeTab === "overview") && (
              <>
                <View style={styles.card}>
                  <SectionHeader icon="subject" title={tx("Property overview", "संपत्ति विवरण")} />
                  <Text selectable style={styles.bodyText}>
                    {property.description?.trim() || tx("No description provided by the seller.", "विक्रेता ने अभी विवरण नहीं लिखा है।")}
                  </Text>

                  <View style={styles.sectionDivider}>
                    <Text style={styles.subLabel}>{tx("Access and disclosures", "रास्ता और कानूनी जानकारी")}</Text>
                    <View style={styles.infoList}>
                      <InfoRow label={tx("Boundary", "सीमा / बाउंड्री")} value={property.boundary || undefined} />
                      <InfoRow label={tx("Road width", "सड़क की चौड़ाई")} value={property.roadWidth} />
                      <InfoRow
                        label={tx("Active loan", "चालू कर्ज़ / लोन")}
                        value={property.disclosures?.hasLoan === undefined ? undefined : property.disclosures.hasLoan ? tx("Yes", "हां") : tx("No", "नहीं")}
                        tone={property.disclosures?.hasLoan ? "warn" : "neutral"}
                      />
                      <InfoRow
                        label={tx("Legal dispute", "कानूनी विवाद")}
                        value={property.disclosures?.hasDispute === undefined ? undefined : property.disclosures.hasDispute ? tx("Yes", "हां") : tx("No", "नहीं")}
                        tone={property.disclosures?.hasDispute ? "warn" : "neutral"}
                      />
                      <InfoRow label={tx("Possession", "कब्ज़ा स्थिति")} value={property.disclosures?.possessionStatus || undefined} />
                    </View>
                  </View>
                </View>

                <View style={styles.card}>
                  <SectionHeader icon="place" title={tx("Location & map", "लोकेशन और नक्शा")} />
                  <MiniMapPreview
                    fixedPreview={!publicView}
                    property={{
                      id: property._id,
                      type: property.type,
                      status: property.status,
                      price: property.price,
                      location: property.location,
                      parcelPoints: property.parcelPoints,
                    }}
                  />
                  <Text selectable style={styles.gpsText}>
                    GPS: {property.location.lat}, {property.location.lng}
                  </Text>
                  <Pressable
                    accessibilityRole="link"
                    accessibilityLabel={tx("Open property location in Google Maps", "Google Maps में लोकेशन खोलें")}
                    style={({ pressed }) => [styles.mapsButton, pressed && styles.pressed]}
                    onPress={() =>
                      Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${property.location.lat},${property.location.lng}`)
                        .catch(() => setError(tx("Could not open maps", "मैप्स खुल नहीं सका")))
                    }
                  >
                    <MaterialIcons name="place" size={19} color={navy} />
                    <Text style={styles.mapsButtonText}>{tx("Open location in Maps", "Maps में लोकेशन खोलें")}</Text>
                    <MaterialIcons name="open-in-new" size={17} color={navy} />
                  </Pressable>
                  {!!property.parcelPoints?.length && (
                    <View style={styles.sectionDivider}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityState={{ expanded: showBoundaryPoints }}
                        style={styles.boundaryToggle}
                        onPress={() => setBoundaryState({ id, open: !showBoundaryPoints })}
                      >
                        <Text style={styles.subLabel}>
                          {tx(`Recorded boundary (${property.parcelPoints.length} points)`, `दर्ज सीमा (${property.parcelPoints.length} बिंदु)`)}
                        </Text>
                        <MaterialIcons name={showBoundaryPoints ? "expand-less" : "expand-more"} size={20} color={navy} />
                      </Pressable>
                      {showBoundaryPoints && (
                        <View style={styles.infoList}>
                          {property.parcelPoints.map((point, index) => (
                            <InfoRow key={`pt-${index}`} label={tx(`Point ${index + 1}`, `बिंदु ${index + 1}`)} value={`${point.lat}, ${point.lng}`} />
                          ))}
                        </View>
                      )}
                    </View>
                  )}
                </View>

                {!!property.media?.videos?.length && (
                  <View style={styles.card}>
                    <SectionHeader icon="videocam" title={tx("Property videos", "संपत्ति वीडियो")} badge={`${property.media.videos.length}`} />
                    {property.media.videos.map((url, index) => (
                      <Pressable
                        key={`video-${index}`}
                        accessibilityRole="link"
                        style={({ pressed }) => [styles.fileRow, pressed && styles.pressed]}
                        onPress={() => Linking.openURL(url).catch(() => setError(tx("Could not open video", "वीडियो खुल नहीं सका")))}
                      >
                        <View style={styles.fileIcon}><MaterialIcons name="play-circle-outline" size={19} color={navy} /></View>
                        <View style={styles.fileCopy}>
                          <Text style={styles.fileTitle}>{tx("Property video", "संपत्ति वीडियो")} {index + 1}</Text>
                          <Text style={styles.fileSub}>{tx("Open video link", "वीडियो लिंक खोलें")}</Text>
                        </View>
                        <MaterialIcons name="open-in-new" size={18} color={navy} />
                      </Pressable>
                    ))}
                  </View>
                )}

                {publicView && (
                  <View style={styles.card}>
                    <Text style={styles.helperText}>
                      {tx("Reviewed by the assigned Advisor or Verifier. MalikSe is a private platform and does not represent a government entity; this review is not a guarantee of legal title.", "नियुक्त एडवाइज़र या वेरिफायर द्वारा समीक्षा की गई। MalikSe एक निजी प्लेटफ़ॉर्म है और किसी सरकारी संस्था का प्रतिनिधित्व नहीं करता; यह कानूनी मालिकाना हक़ की गारंटी नहीं है।")}
                    </Text>
                    {(!user || user.role === "user" || user.role === "agent") && (
                      <Pressable
                        accessibilityRole="button"
                        style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
                        onPress={() => {
                          if (!user || authState !== "AUTHENTICATED") router.push("/login");
                          else if (!user.isVerifiedIdentity) router.push("/kyc");
                          else setShowOffer(true);
                        }}
                      >
                        <Text style={styles.primaryButtonText}>{tx("Make an offer", "ऑफ़र भेजें")}</Text>
                      </Pressable>
                    )}
                    {showOffer && (
                      <OfferSheet
                        propertyId={id}
                        askingPrice={property.price}
                        onCancel={() => setShowOffer(false)}
                        onSubmit={async amount => {
                          setError("");
                          const hi = useLanguageStore.getState().language === "hi";
                          await chatApi.submitInquiry({
                            propertyId: id,
                            message: hi ? "मैं इस संपत्ति के लिए ऑफ़र देना चाहता/चाहती हूं।" : "I would like to make an offer.",
                            offerAmount: amount,
                          });
                          setShowOffer(false);
                          setOfferResult(hi ? "आपका ऑफ़र भेज दिया गया है।" : "Your offer was submitted.");
                        }}
                      />
                    )}
                    {!!offerResult && <Text style={styles.bodyText}>{offerResult}</Text>}
                  </View>
                )}
              </>
            )}

            {!publicView && activeTab === "records" && (
              <>
                <View style={styles.card}>
                  <SectionHeader icon="people-outline" title={tx("Seller & assigned staff", "विक्रेता और नियुक्त स्टाफ")} />
                  <View style={styles.peopleStrip}>
                    <InfoRow label={tx("Seller", "विक्रेता")} value={typeof property.ownerId === "object" ? property.ownerId?.name : undefined} />
                    <InfoRow label={tx("Seller phone", "विक्रेता फ़ोन")} value={typeof property.ownerId === "object" ? property.ownerId?.mobile : undefined} />
                    <InfoRow
                      label={tx("Advisor", "एडवाइज़र")}
                      value={typeof property.assignedAdvisorId === "object" ? property.assignedAdvisorId?.name : property.assignedAdvisorId || tx("Awaiting assignment", "नियुक्ति बाकी")}
                    />
                    <InfoRow
                      label={tx("Verifier", "वेरिफायर")}
                      value={typeof property.assignedVerifierId === "object" ? property.assignedVerifierId?.name : property.assignedVerifierId || tx("Awaiting assignment", "नियुक्ति बाकी")}
                    />
                  </View>
                </View>

                <View style={styles.card}>
                  <SectionHeader icon="article" title={tx("Seller-provided land details", "विक्रेता द्वारा दी गई ज़मीन की जानकारी")} />
                  <View style={styles.infoList}>
                    <InfoRow label={tx("Block", "प्रखंड / ब्लॉक")} value={property.location.block || undefined} />
                    <InfoRow label={tx("Mauza", "मौज़ा")} value={property.location.mauza || undefined} />
                    <InfoRow label={tx("Police station", "थाना")} value={property.location.policeStation || undefined} />
                    <InfoRow label={tx("Khata", "खाता")} value={property.khata || undefined} />
                    <InfoRow label={tx("Khesra", "खेसरा")} value={property.khesra || undefined} />
                    <InfoRow label={tx("Holding", "होल्डिंग नंबर")} value={property.holdingNumber || undefined} />
                  </View>
                </View>

                <GovernmentDisclaimerCard compact />

                <View style={styles.card}>
                  <SectionHeader icon="description" title={tx("Uploaded documents", "अपलोड किए गए दस्तावेज़")} badge={`${docs.length}`} />
                  {docs.length === 0 ? (
                    <Text style={styles.helperText}>{tx("No documents uploaded for this listing.", "इस लिस्टिंग के लिए अभी कोई दस्तावेज़ अपलोड नहीं है।")}</Text>
                  ) : (
                    docs.map(doc => (
                      <Pressable
                        key={doc._id || doc.id}
                        accessibilityRole="button"
                        style={({ pressed }) => [styles.fileRow, pressed && styles.pressed]}
                        onPress={async () => {
                          try {
                            const url = await documentService.getDownloadLink(doc._id || doc.id);
                            await Linking.openURL(url);
                          } catch {
                            const hi = useLanguageStore.getState().language === "hi";
                            setError(hi ? "दस्तावेज़ खुल नहीं सका। फिर से कोशिश करें।" : "Could not open document. Please try again.");
                          }
                        }}
                      >
                        <View style={styles.fileIcon}><MaterialIcons name="insert-drive-file" size={18} color={navy} /></View>
                        <View style={styles.fileCopy}>
                          <Text style={styles.fileTitle}>{readableLabel(String(doc.type || tx("Document", "दस्तावेज़")))}</Text>
                          <Text style={styles.fileSub} numberOfLines={1}>{doc.fileName}</Text>
                        </View>
                        <MaterialIcons name="open-in-new" size={18} color={navy} />
                      </Pressable>
                    ))
                  )}
                  {docCursor && (
                    <Pressable
                      accessibilityRole="button"
                      style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
                      onPress={async () => {
                        try {
                          const rows = await documentService.getDocuments(id, docCursor);
                          setDocs(old => [...old, ...rows]);
                          setDocCursor((rows as any).nextCursor);
                        } catch {
                          const hi = useLanguageStore.getState().language === "hi";
                          setError(hi ? "दस्तावेज़ लोड नहीं हो सके" : "Could not load documents");
                        }
                      }}
                    >
                      <Text style={styles.secondaryButtonText}>{tx("Load more documents", "और दस्तावेज़ देखें")}</Text>
                    </Pressable>
                  )}
                </View>
              </>
            )}

            {!publicView && activeTab === "review" && (
              <>
                {canReview && (
                  <View style={styles.card}>
                    <SectionHeader
                      icon="fact-check"
                      title={user?.role === "advisor" ? tx("Advisor inspection", "एडवाइज़र जांच") : tx("Verifier inspection", "वेरिफायर जांच")}
                    />
                    <View style={styles.checklistSummary}>
                      {keys.map(key => {
                        const checked = !!checklist[key];
                        return (
                          <Pressable
                            key={key}
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked }}
                            style={({ pressed }) => [styles.checkRow, checked && styles.checkRowChecked, pressed && styles.pressed]}
                            onPress={() => setChecklist(previous => ({ ...previous, [key]: !previous[key] }))}
                          >
                            <MaterialIcons
                              name={checked ? "check-box" : "check-box-outline-blank"}
                              size={21}
                              color={checked ? navy : muted}
                            />
                            <Text style={styles.checkRowText}>{localizeReviewCheck(key, language)}</Text>
                          </Pressable>
                        );
                      })}
                    </View>

                    {["advisor", "verifier"].includes(user?.role || "") && (
                      <View style={styles.gpsBox}>
                        <Pressable
                          accessibilityRole="button"
                          disabled={busy}
                          style={({ pressed }) => [styles.secondaryButton, busy && styles.disabled, pressed && styles.pressed]}
                          onPress={captureGps}
                        >
                          <MaterialIcons name="my-location" size={17} color={navy} />
                          <Text style={styles.secondaryButtonText}>{tx("Capture site GPS check-in", "साइट GPS चेक-इन दर्ज करें")}</Text>
                        </Pressable>
                        {gps && <Text style={styles.gpsText}>{tx("Captured", "दर्ज किया गया")}: {gps.lat}, {gps.lng}</Text>}
                      </View>
                    )}

                    <Field
                      label={tx("Report notes / correction or rejection reason", "रिपोर्ट नोट्स / सुधार या अस्वीकृति का कारण")}
                      value={notes}
                      onChangeText={setNotes}
                      multiline
                      style={styles.fieldInput}
                    />
                    <Field
                      label={tx("Your full name as report signature", "रिपोर्ट हस्ताक्षर के रूप में अपना पूरा नाम लिखें")}
                      value={signature}
                      onChangeText={setSignature}
                      style={styles.fieldInput}
                    />

                    {(() => {
                      const missing: string[] = [];
                      if (keys.some(key => !checklist[key])) missing.push(tx("tick all checklist items", "सभी चेकलिस्ट बिंदु चुनें"));
                      if (notes.trim().length < 5) missing.push(tx("add at least 5 characters of notes", "कम से कम 5 अक्षरों के नोट्स लिखें"));
                      if (signature.trim().length < 2) missing.push(tx("enter your full name", "अपना पूरा नाम लिखें"));
                      return (
                        <Text style={styles.helperText}>
                          {missing.length > 0
                            ? `${user?.role === "advisor" ? tx("To forward to Verifier:", "वेरिफायर को भेजने के लिए:") : tx("To approve:", "मंज़ूर करने के लिए:")} ${missing.join(" · ")}.`
                            : tx("All set: pick an action below.", "सब तैयार है: नीचे से एक विकल्प चुनें।")}
                        </Text>
                      );
                    })()}

                    <View style={styles.decisionStack}>
                      {(["approve", "correction", "reject"] as const).map(decision => {
                        const isApprove = decision === "approve";
                        const isReject = decision === "reject";
                        const disabled =
                          busy ||
                          signature.trim().length < 2 ||
                          notes.trim().length < 5 ||
                          (isApprove && keys.some(key => !checklist[key]));
                        return (
                          <Pressable
                            key={decision}
                            accessibilityRole="button"
                            accessibilityState={{ disabled }}
                            disabled={disabled}
                            style={({ pressed }) => [
                              isApprove ? styles.primaryButton : isReject ? styles.rejectButton : styles.secondaryButton,
                              disabled && styles.disabled,
                              pressed && styles.pressed,
                            ]}
                            onPress={() => run(() => workflowService.review(id, { decision, notes, signature, checklist, gpsCheckIn: gps }))}
                          >
                            <Text style={[isApprove ? styles.primaryButtonText : isReject ? styles.rejectButtonText : styles.secondaryButtonText]}>
                              {isApprove
                                ? (user?.role === "advisor"
                                  ? tx("Verify & forward to Verifier", "जांच कर वेरिफायर को भेजें")
                                  : tx("Approve and publish", "मंज़ूर करें और प्रकाशित करें"))
                                : decision === "correction"
                                  ? tx("Request corrections", "सुधार के लिए कहें")
                                  : tx("Reject listing", "लिस्टिंग अस्वीकार करें")}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                )}

                {user?.role === "admin" && ["pending", "advisor_verified", "verified", "correction_required"].includes(property.status) && (
                  <View style={styles.card}>
                    <SectionHeader icon="assignment-ind" title={tx("Assign reviewer", "जांचकर्ता नियुक्त करें")} />
                    {activeReviewers.length === 0 ? (
                      <Text style={styles.helperText}>
                        {tx("Create an active Advisor or Verifier account first.", "पहले एक सक्रिय एडवाइज़र या वेरिफायर खाता बनाएं।")}
                      </Text>
                    ) : (
                      activeReviewers.map(person => {
                        const isAssigned = assignedStaffIds.has(person.id);
                        return (
                          <Pressable
                            key={person.id}
                            accessibilityRole="button"
                            disabled={busy}
                            style={({ pressed }) => [styles.fileRow, isAssigned && styles.assignedRow, busy && styles.disabled, pressed && styles.pressed]}
                            onPress={() => run(() => workflowService.assign(id, person.id))}
                          >
                            <View style={styles.fileIcon}>
                              <MaterialIcons name={person.role === "advisor" ? "badge" : "verified-user"} size={18} color={navy} />
                            </View>
                            <View style={styles.fileCopy}>
                              <Text style={styles.fileTitle}>{person.name}</Text>
                              <Text style={styles.fileSub}>
                                {localizeRole(person.role, language)} · {person.mobile}
                              </Text>
                            </View>
                            <View style={isAssigned ? styles.assignedBadge : styles.assignActionPill}>
                              <Text style={isAssigned ? styles.assignedBadgeText : styles.assignActionText}>
                                {isAssigned ? tx("Assigned", "नियुक्त") : tx("Assign", "नियुक्त करें")}
                              </Text>
                            </View>
                          </Pressable>
                        );
                      })
                    )}
                    {staffCursor && (
                      <Pressable
                        accessibilityRole="button"
                        style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
                        onPress={async () => {
                          try {
                            const response = await api.get("/admin/staff", { params: { cursor: staffCursor } });
                            setStaff(old => [...old, ...response.data]);
                            setStaffCursor(response.data.nextCursor);
                          } catch {
                            const hi = useLanguageStore.getState().language === "hi";
                            setError(hi ? "स्टाफ लोड नहीं हो सका" : "Could not load staff");
                          }
                        }}
                      >
                        <Text style={styles.secondaryButtonText}>{tx("Load more staff", "और स्टाफ देखें")}</Text>
                      </Pressable>
                    )}
                    <Pressable
                      accessibilityRole="button"
                      style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
                      onPress={() => router.push("/admin/staff")}
                    >
                      <Text style={styles.secondaryButtonText}>{tx("Manage staff accounts", "स्टाफ खाते मैनेज करें")}</Text>
                    </Pressable>
                  </View>
                )}

                {([
                  ["advisor", property.advisorReview],
                  ["verifier", property.verifierReview],
                ] as const).map(([role, report]) => {
                  if (!report) return null;
                  const reportTone =
                    report.decision === "approve"
                      ? { bg: "#E1F2E7", text: "#245A3B", label: tx("Approved", "मंज़ूर") }
                      : report.decision === "reject"
                        ? { bg: "#FBE7EA", text: "#882A40", label: tx("Rejected", "अस्वीकृत") }
                        : report.decision === "correction"
                          ? { bg: "#FCEBD9", text: "#8C4518", label: tx("Corrections requested", "सुधार के लिए भेजा") }
                          : report.decision
                            ? { bg: sunSoft, text: navy, label: readableLabel(report.decision) }
                            : undefined;
                  return (
                    <View key={role} style={styles.card}>
                      <View style={styles.reportTop}>
                        <SectionHeader
                          icon={role === "advisor" ? "badge" : "verified-user"}
                          title={role === "advisor" ? tx("Advisor report", "एडवाइज़र रिपोर्ट") : tx("Verifier report", "वेरिफायर रिपोर्ट")}
                        />
                        {!!reportTone && (
                          <View style={[styles.statusBadge, { backgroundColor: reportTone.bg }]}>
                            <Text style={[styles.statusText, { color: reportTone.text }]}>{reportTone.label}</Text>
                          </View>
                        )}
                      </View>
                      <View style={styles.infoList}>
                        <InfoRow label={tx("Signed by", "हस्ताक्षर")} value={report.signature?.trim() || undefined} />
                        <InfoRow label={tx("Submitted", "सबमिट किया")} value={recordedDate(report.submittedAt, language)} />
                        {report.gpsCheckIn && (
                          <InfoRow label={tx("Site check-in", "साइट चेक-इन")} value={`${report.gpsCheckIn.lat}, ${report.gpsCheckIn.lng}`} />
                        )}
                        {report.gpsCheckIn?.timestamp && (
                          <InfoRow label={tx("Check-in time", "चेक-इन समय")} value={recordedDate(report.gpsCheckIn.timestamp, language)} />
                        )}
                      </View>
                      {!!report.notes && (
                        <View style={styles.descriptionBox}>
                          <Text style={styles.subLabel}>{tx("Notes", "नोट्स")}</Text>
                          <Text selectable style={styles.bodyText}>{report.notes}</Text>
                        </View>
                      )}
                      {Object.keys(report.checklist || {}).length > 0 && (
                        <View style={styles.checklistSummary}>
                          {Object.entries(report.checklist || {}).map(([key, value]) => (
                            <View key={key} style={styles.checkSummaryRow}>
                              <MaterialIcons
                                name={value ? "check-circle" : "remove-circle-outline"}
                                size={16}
                                color={value ? "#245A3B" : muted}
                              />
                              <Text style={styles.checkSummaryText}>{localizeReviewCheck(key, language)}</Text>
                            </View>
                          ))}
                        </View>
                      )}
                    </View>
                  );
                })}

                <View style={styles.card}>
                  <SectionHeader
                    icon="history"
                    title={tx("Verification history", "वेरिफिकेशन इतिहास")}
                    badge={property.verificationHistory?.length ? `${property.verificationHistory.length}` : undefined}
                  />
                  {!property.verificationHistory?.length && (
                    <Text style={styles.helperText}>{tx("No recorded review events yet.", "अभी कोई जांच गतिविधि दर्ज नहीं है।")}</Text>
                  )}
                  {property.verificationHistory?.map((event, index) => {
                    const eventKey = `${property._id}-${event.at}-${event.action}-${index}`;
                    const expanded = expandedEvent === eventKey;
                    const action = localizeHistoryAction(event.action, language);
                    const status = historyStatus(event.toStatus, language);
                    return (
                      <View key={eventKey} style={[styles.historyEntry, expanded && styles.historyEntryExpanded]}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityState={{ expanded }}
                          onPress={() => setExpandedEvent(expanded ? undefined : eventKey)}
                          style={styles.historyButton}
                        >
                          <View style={styles.historyIcon}><MaterialIcons name="history" size={19} color={navy} /></View>
                          <View style={styles.historyCopy}>
                            <Text style={styles.detailHeading}>{action}</Text>
                            <Text style={styles.historyCaption}>
                              {localizeRole(event.role, language)} · {recordedDate(event.at, language) ?? tx("Time not recorded", "समय दर्ज नहीं")}
                            </Text>
                            {!!status && <Text style={styles.historyStatus}>{status}</Text>}
                          </View>
                          <MaterialIcons name={expanded ? "expand-less" : "expand-more"} size={21} color={muted} />
                        </Pressable>
                        {expanded && (
                          <View style={styles.historyDetails}>
                            <View style={styles.historyTransition}>
                              <Text style={styles.historyDetailLabel}>{tx("Status update", "स्थिति बदलाव")}</Text>
                              {event.fromStatus && event.fromStatus !== event.toStatus ? (
                                <>
                                  <Text style={styles.historyDetailValue}>{tx("From", "पहले:")} {historyStatus(event.fromStatus, language)}</Text>
                                  <Text style={styles.historyStatus}>{tx("To", "अब:")} {status || tx("Not recorded", "दर्ज नहीं")}</Text>
                                </>
                              ) : (
                                <Text style={styles.historyStatus}>{status || tx("Not recorded", "दर्ज नहीं")}</Text>
                              )}
                            </View>
                            {!!event.report?.signature && (
                              <View style={styles.historyDetailRow}>
                                <Text style={styles.historyDetailLabel}>{tx("Signed by", "हस्ताक्षर")}</Text>
                                <Text selectable style={styles.historyDetailValue}>{event.report.signature}</Text>
                              </View>
                            )}
                            {!!event.report?.notes && (
                              <View style={styles.historyDetailRow}>
                                <Text style={styles.historyDetailLabel}>{tx("Report notes", "रिपोर्ट नोट्स")}</Text>
                                <Text selectable style={styles.historyDetailValue}>{event.report.notes}</Text>
                              </View>
                            )}
                            {([
                              { id: "actor", label: tx("Actor ID", "कार्रवाई ID"), value: event.actorId },
                              { id: "staff", label: tx("Assigned staff ID", "नियुक्त स्टाफ ID"), value: event.staffId },
                            ]).map(item => item.value ? (
                              <View key={item.id} style={styles.historyIdRow}>
                                <Text style={styles.historyDetailLabel}>{item.label}</Text>
                                <Text selectable style={styles.historyCaption}>{item.value}</Text>
                              </View>
                            ) : null)}
                          </View>
                        )}
                      </View>
                    );
                  }).reverse()}
                </View>
              </>
            )}
          </>
        )}
      </WorkflowScreen>
      {!publicView && (
        <View pointerEvents="none">
          <AccountArtworkFooter wavesOnly />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: creamSurface },
  content: { maxWidth: 850, gap: 14 },
  header: { backgroundColor: navy, borderBottomLeftRadius: 30, borderBottomRightRadius: 30, overflow: "hidden" },
  headerInner: { width: "100%", maxWidth: 850, alignSelf: "center", paddingHorizontal: 20, paddingBottom: 16, gap: 12 },
  toolbar: { flexDirection: "row", alignItems: "center", gap: 10 },
  headerButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#244268", alignItems: "center", justifyContent: "center" },
  brand: { flex: 1 },
  heading: { color: "#fff", fontFamily: "Fraunces" },
  headerHint: { color: "#E7EDF5", fontFamily: "Manrope", fontSize: 13, lineHeight: 19 },
  loadingCard: {
    padding: 24,
    gap: 10,
    alignItems: "center",
    backgroundColor: "#fff",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: border,
  },
  heroCard: {
    backgroundColor: "#fff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: border,
    overflow: "hidden",
    shadowColor: navy,
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.07,
    shadowRadius: 12,
    elevation: 3,
  },
  heroMedia: { height: 210, backgroundColor: creamSurface, position: "relative" },
  heroImage: { width: "100%", height: "100%" },
  heroBottomShade: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 70,
    backgroundColor: "rgba(20, 38, 62, 0.34)",
  },
  heroTopOverlays: {
    position: "absolute",
    top: 12,
    left: 12,
    right: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  typeOverlayPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: "rgba(20, 38, 62, 0.88)",
  },
  typeOverlayText: { color: "#fff", fontFamily: "ManropeBold", fontSize: 12 },
  heroBottomOverlays: {
    position: "absolute",
    bottom: 10,
    left: 12,
    right: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  samplePhotoPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: "rgba(20, 38, 62, 0.84)",
  },
  samplePhotoText: { color: "#fff", fontFamily: "ManropeBold", fontSize: 11 },
  photoCounterPill: {
    marginStart: "auto",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: "rgba(20, 38, 62, 0.88)",
  },
  photoCounterText: { color: "#fff", fontFamily: "ManropeBold", fontSize: 11 },
  mediaControls: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 4,
    right: 4,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  mediaArrowTarget: { width: 42, height: 42, alignItems: "center", justifyContent: "center" },
  mediaArrow: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(20, 38, 62, 0.86)",
    alignItems: "center",
    justifyContent: "center",
  },
  heroBody: { padding: 16, gap: 10 },
  propertyTitle: { color: navy, fontFamily: "Fraunces", fontSize: 23, lineHeight: 29 },
  statusBadge: { borderRadius: 12, paddingHorizontal: 10, paddingVertical: 5, maxWidth: "100%" },
  statusText: { fontFamily: "ManropeBold", fontSize: 12 },
  priceRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 },
  price: { color: navy, fontFamily: "ManropeExtraBold", fontSize: 22 },
  termsPill: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10, backgroundColor: sunSoft },
  termsPillText: { color: navy, fontFamily: "ManropeBold", fontSize: 12 },
  location: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
  locationText: { flex: 1, color: muted, fontFamily: "Manrope", fontSize: 13, lineHeight: 19 },
  quickSpecStrip: {
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: "#FAF8F2",
    borderWidth: 1,
    borderColor: "#ECE9E0",
  },
  quickSpecCell: { flex: 1, alignItems: "center", gap: 2, paddingHorizontal: 4 },
  quickSpecDivider: { width: StyleSheet.hairlineWidth, height: 26, backgroundColor: "#DDD8CA" },
  specLabel: { color: muted, fontFamily: "Manrope", fontSize: 11 },
  specValue: { color: navy, fontFamily: "ManropeExtraBold", fontSize: 13, textAlign: "center" },
  tabBar: {
    flexDirection: "row",
    gap: 6,
    padding: 5,
    borderRadius: 16,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: border,
  },
  tabButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingHorizontal: 8,
  },
  tabButtonSelected: { backgroundColor: sunSoft, borderWidth: 1, borderColor: "#E5CE7A" },
  tabText: { color: muted, fontFamily: "ManropeBold", fontSize: 13 },
  tabTextSelected: { color: navy, fontFamily: "ManropeExtraBold" },
  tabCount: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    backgroundColor: creamSurface,
    alignItems: "center",
    justifyContent: "center",
  },
  tabCountSelected: { backgroundColor: "#fff" },
  tabCountText: { color: navy, fontFamily: "ManropeBold", fontSize: 11 },
  tabAlertDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: sun },
  card: {
    backgroundColor: "#fff",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: border,
    padding: 16,
    gap: 13,
    shadowColor: navy,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  sectionIcon: { width: 34, height: 34, borderRadius: 11, backgroundColor: sunSoft, alignItems: "center", justifyContent: "center" },
  sectionTitle: { flex: 1, color: navy, fontFamily: "Fraunces", fontSize: 19, lineHeight: 24 },
  sectionBadge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10, backgroundColor: creamSurface },
  sectionBadgeText: { color: navy, fontFamily: "ManropeBold", fontSize: 12 },
  reportTop: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 },
  descriptionBox: {
    padding: 12,
    gap: 4,
    borderRadius: 14,
    backgroundColor: "#FAF8F2",
    borderWidth: 1,
    borderColor: "#ECE9E0",
  },
  subLabel: { color: navy, fontFamily: "ManropeExtraBold", fontSize: 13 },
  bodyText: { color: muted, fontFamily: "Manrope", fontSize: 14, lineHeight: 21 },
  helperText: { color: muted, fontFamily: "Manrope", fontSize: 13, lineHeight: 19 },
  sectionDivider: { paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#ECE9E0", gap: 8 },
  infoList: { gap: 2 },
  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#F0EDE4",
  },
  infoLabel: { color: muted, fontFamily: "Manrope", fontSize: 13 },
  infoValue: { flexShrink: 1, textAlign: "right", color: navy, fontFamily: "ManropeBold", fontSize: 13 },
  infoMuted: { color: "#8A94A3", fontFamily: "Manrope" },
  warnPill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, backgroundColor: "#FCEBD9" },
  warnPillText: { color: "#8C4518", fontFamily: "ManropeBold", fontSize: 12 },
  peopleStrip: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 14,
    backgroundColor: "#FAF8F2",
    borderWidth: 1,
    borderColor: "#ECE9E0",
  },
  gpsText: { color: muted, fontFamily: "Manrope", fontSize: 12 },
  boundaryToggle: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 36 },
  mapsButton: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    backgroundColor: sunSoft,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  mapsButtonText: { flex: 1, color: navy, fontFamily: "ManropeExtraBold", fontSize: 14 },
  fileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 11,
    borderRadius: 14,
    backgroundColor: "#FAF8F2",
    borderWidth: 1,
    borderColor: border,
  },
  assignedRow: { backgroundColor: "#FFFCF4", borderColor: "#DFC052" },
  fileIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: sunSoft, alignItems: "center", justifyContent: "center" },
  fileCopy: { flex: 1, minWidth: 0, gap: 2 },
  fileTitle: { color: navy, fontFamily: "ManropeBold", fontSize: 14 },
  fileSub: { color: muted, fontFamily: "Manrope", fontSize: 12 },
  assignedBadge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10, backgroundColor: "#E1F2E7" },
  assignedBadgeText: { color: "#245A3B", fontFamily: "ManropeBold", fontSize: 11 },
  assignActionPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, backgroundColor: sunSoft },
  assignActionText: { color: navy, fontFamily: "ManropeBold", fontSize: 11 },
  primaryButton: {
    minHeight: 48,
    borderRadius: 24,
    backgroundColor: sun,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 18,
  },
  primaryButtonText: { color: navy, fontFamily: "ManropeExtraBold", fontSize: 14 },
  secondaryButton: {
    minHeight: 44,
    borderRadius: 22,
    backgroundColor: sunSoft,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    paddingHorizontal: 16,
  },
  secondaryButtonText: { color: navy, fontFamily: "ManropeBold", fontSize: 13 },
  rejectButton: {
    minHeight: 44,
    borderRadius: 22,
    backgroundColor: "#FFF8F8",
    borderWidth: 1,
    borderColor: "#E9C8CE",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  rejectButtonText: { color: "#882A40", fontFamily: "ManropeBold", fontSize: 13 },
  checklistSummary: { gap: 8 },
  checkSummaryRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  checkSummaryText: { flex: 1, color: navy, fontFamily: "Manrope", fontSize: 13, lineHeight: 19 },
  checkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 11,
    borderRadius: 12,
    backgroundColor: "#FAF8F2",
    borderWidth: 1,
    borderColor: "#ECE9E0",
  },
  checkRowChecked: { backgroundColor: "#FFFCF4", borderColor: "#E5CE7A" },
  checkRowText: { flex: 1, color: navy, fontFamily: "ManropeBold", fontSize: 13, lineHeight: 19 },
  gpsBox: { gap: 6 },
  fieldInput: { backgroundColor: "#FAF8F2", borderColor: border, borderRadius: 14 },
  decisionStack: { gap: 8, marginTop: 4 },
  detailHeading: { color: navy, fontFamily: "ManropeExtraBold", fontSize: 15, flexShrink: 1 },
  historyEntry: { borderWidth: 1, borderColor: "#E5E0D4", borderRadius: 14, overflow: "hidden" },
  historyEntryExpanded: { borderColor: "#DFC052" },
  historyButton: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 9, padding: 11 },
  historyIcon: { width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: sunSoft },
  historyCopy: { flex: 1, minWidth: 0, gap: 3 },
  historyCaption: { color: muted, fontFamily: "Manrope", fontSize: 12, lineHeight: 17 },
  historyStatus: { color: navy, fontFamily: "ManropeBold", fontSize: 12, lineHeight: 17 },
  historyDetails: { padding: 13, gap: 11, borderTopWidth: 1, borderTopColor: "#E5E0D4", backgroundColor: "#FFFCF6" },
  historyTransition: { gap: 5, backgroundColor: "#F4EFE2", borderRadius: 10, padding: 10 },
  historyDetailRow: { gap: 4 },
  historyIdRow: { gap: 4, paddingTop: 8, borderTopWidth: 1, borderTopColor: "#E5E0D4" },
  historyDetailLabel: { color: muted, fontFamily: "ManropeBold", fontSize: 13, lineHeight: 18 },
  historyDetailValue: { color: navy, fontFamily: "Manrope", fontSize: 14, lineHeight: 21 },
  pressed: { opacity: 0.78 },
  disabled: { opacity: 0.5 },
});
