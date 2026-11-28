import React, { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { MaterialIcons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AccountHeaderBackdrop, accountHeaderStyle } from "../../../components/AccountHeaderBackdrop";
import AccountArtworkFooter from "../../../components/AccountArtworkFooter";
import { BrandLockup } from "../../../components/BrandLockup";
import { FeedbackBanner, useAutoDismissMessage } from "../../../components/FeedbackBanner";
import { Action, Field, ui, WorkflowScreen } from "../../../components/WorkflowUI";
import { adminService, type StaffAccount } from "../../../src/services/adminService";
import { useAuthStore } from "../../../src/store/authStore";
import { formatAppDate, localizePropertyStatus, localizeRole, useL } from "../../../src/i18n/localize";
import { useLanguageStore } from "../../../src/store/languageStore";

type Workload = Awaited<ReturnType<typeof adminService.getStaffWorkload>>;
type IconName = React.ComponentProps<typeof MaterialIcons>["name"];

const navy = "#14263E";
const muted = "#536174";
const sun = "#FCC61C";
const sunSoft = "#FFF1C0";
const creamSurface = "#F5F2E9";
const border = "#DEDCD5";

const statusBadgeTones: Record<string, { bg: string; text: string }> = {
  verified: { bg: "#E1F2E7", text: "#245A3B" },
  rejected: { bg: "#FBE7EA", text: "#882A40" },
  pending: { bg: "#FFF1C0", text: "#705213" },
  advisor_verified: { bg: "#FFF1C0", text: "#705213" },
  queued: { bg: "#FFF1C0", text: "#705213" },
  correction_required: { bg: "#FCEBD9", text: "#8C4518" },
  sold: { bg: "#E7EDF8", text: "#304F7D" },
};

const errorText = (error: unknown, fallback: string) =>
  (error as { response?: { data?: { message?: string } } }).response?.data?.message || fallback;

function parseDistricts(value: string): string[] {
  return [...new Set(value.split(",").map(item => item.trim()).filter(Boolean))];
}

function initialsFor(name?: string): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "M";
  return parts.slice(0, 2).map(part => part[0].toUpperCase()).join("");
}

/** Detail tile used for scannable staff contact and account metadata. */
function DetailItem({
  icon,
  label,
  value,
  compact = false,
}: {
  icon: IconName;
  label: string;
  value?: string;
  compact?: boolean;
}) {
  const { tx } = useL();
  return (
    <View style={[styles.detailItem, compact && styles.detailItemCompact]}>
      <View style={styles.detailIcon}>
        <MaterialIcons name={icon} size={17} color={navy} />
      </View>
      <View style={styles.detailCopy}>
        <Text style={styles.detailLabel}>{label}</Text>
        <Text selectable style={styles.detailValue}>{value || tx("Not recorded", "दर्ज नहीं")}</Text>
      </View>
    </View>
  );
}

/** Small metric summary tile for quick staff workload and coverage overview. */
function SummaryStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.statTile}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

/** Consistent icon + Fraunces heading + optional count badge header for cards. */
function SectionHeader({
  icon,
  title,
  count,
  danger = false,
}: {
  icon: IconName;
  title: string;
  count?: string;
  danger?: boolean;
}) {
  return (
    <View style={styles.sectionHeader}>
      <View style={[styles.sectionIcon, danger && styles.sectionIconDanger]}>
        <MaterialIcons name={icon} size={20} color={danger ? "#882A40" : navy} />
      </View>
      <Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>
      {!!count && (
        <View style={styles.countPill}>
          <Text style={styles.countPillText}>{count}</Text>
        </View>
      )}
    </View>
  );
}

export default function StaffDetailsScreen() {
  const { language, tx } = useL();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const user = useAuthStore(state => state.user);
  const authState = useAuthStore(state => state.authState);
  const [person, setPerson] = useState<StaffAccount>();
  const [workload, setWorkload] = useState<Workload>();
  const [districts, setDistricts] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmStatus, setConfirmStatus] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice, clearNotice] = useAutoDismissMessage(5000);
  const [revision, setRevision] = useState(0);
  const active = useRef<AbortController | null>(null);

  // Clear transient confirmation messages when navigating away from this screen.
  useFocusEffect(useCallback(() => () => {
    clearNotice();
  }, [clearNotice]));

  useFocusEffect(useCallback(() => {
    if (!id || authState !== "AUTHENTICATED" || user?.role !== "admin") return;
    const controller = new AbortController();
    active.current = controller;
    setLoading(true);
    setBusy(false);
    setError("");
    setConfirmStatus(false);
    void adminService.getStaff(id, controller.signal).then(row => {
      if (!controller.signal.aborted) {
        setPerson(row);
        setDistricts((row.assignedDistricts ?? []).join(", "));
      }
    }).catch(cause => {
      if (!controller.signal.aborted) {
        const hi = useLanguageStore.getState().language === "hi";
        setError(errorText(cause, hi ? "यह स्टाफ खाता लोड नहीं हो सका।" : "Could not load this staff account."));
      }
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    setWorkload(undefined);
    void adminService.getStaffWorkload(id, { limit: 10 }, controller.signal).then(rows => {
      if (!controller.signal.aborted) setWorkload(rows);
    }).catch(cause => {
      if (!controller.signal.aborted) {
        const hi = useLanguageStore.getState().language === "hi";
        setError(errorText(cause, hi ? "काम और इतिहास लोड नहीं हो सका।" : "Could not load assignments and history."));
      }
    });
    return () => { controller.abort(); };
  }, [authState, id, revision, user?.id, user?.role]));

  const current = person?.id === id ? person : undefined;
  async function run(operation: (signal: AbortSignal) => Promise<void>) {
    const signal = active.current?.signal;
    if (!signal || signal.aborted || busy || !current) return;
    setBusy(true); setError(""); clearNotice();
    try { await operation(signal); }
    catch (cause) {
      if (!signal.aborted) {
        const hi = useLanguageStore.getState().language === "hi";
        setError(errorText(cause, hi ? "यह खाता अपडेट नहीं हो सका।" : "Could not update this account."));
      }
    }
    finally { if (!signal.aborted) setBusy(false); }
  }

  if (authState !== "AUTHENTICATED" || user?.role !== "admin") {
    return (
      <WorkflowScreen title={tx("Staff account", "स्टाफ खाता")} backgroundColor={creamSurface}>
        <View style={styles.card}>
          <Text style={ui.muted}>{tx("Admin sign-in required.", "एडमिन साइन-इन ज़रूरी है।")}</Text>
        </View>
      </WorkflowScreen>
    );
  }

  const parsedDistricts = parseDistricts(districts);
  const isActive = current?.isActive !== false;
  const isAdvisor = current?.role === "advisor";
  const createdLabel = current?.createdAt ? formatAppDate(current.createdAt, language) : undefined;
  const roleLabel = current ? localizeRole(current.role, language) : "";

  const header = (
    <View style={[styles.header, { paddingTop: insets.top + 14 }]}>
      {focused && <StatusBar style="light" />}
      <AccountHeaderBackdrop top={insets.top + 4} />
      <View style={styles.headerInner}>
        <View style={styles.toolbar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tx("Back to staff directory", "स्टाफ सूची पर वापस जाएं")}
            style={styles.headerButton}
            onPress={() => router.canGoBack() ? router.back() : router.replace("/admin/staff")}
          >
            <MaterialIcons name="arrow-back" size={22} color="#fff" />
          </Pressable>
          <BrandLockup style={styles.brand} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tx("Refresh staff account", "स्टाफ खाता रीफ्रेश करें")}
            disabled={loading || busy}
            style={styles.headerButton}
            onPress={() => {
              clearNotice();
              setRevision(value => value + 1);
            }}
          >
            {loading ? <ActivityIndicator color={sun} /> : <MaterialIcons name="refresh" size={22} color="#fff" />}
          </Pressable>
        </View>
        <View style={accountHeaderStyle.titleGroup}>
          <Text accessibilityRole="header" style={[styles.headerTitle, accountHeaderStyle.heading]}>{tx("Staff account", "स्टाफ खाता")}</Text>
          <Text style={styles.headerHint}>
            {tx("Inspect credentials, assign service districts, and manage review access.", "जानकारी देखें, ज़िले चुनें और वेरिफिकेशन की अनुमति मैनेज करें।")}
          </Text>
        </View>
      </View>
    </View>
  );

  return (
    <View style={styles.screen}>
      <WorkflowScreen title={tx("Staff account", "स्टाफ खाता")} header={header} contentStyle={styles.content} backgroundColor={creamSurface}>
        {!!error && (
          <FeedbackBanner variant="error" title={tx("Action required", "ध्यान दें")} message={error} onDismiss={() => setError("")}>
            {!loading && !current && (
              <Action title={tx("Retry", "फिर कोशिश करें")} secondary onPress={() => setRevision(value => value + 1)} />
            )}
          </FeedbackBanner>
        )}

        {!!notice && (
          <FeedbackBanner variant="success" title={tx("Changes saved", "बदलाव सेव हो गए")} message={notice} onDismiss={clearNotice} />
        )}

        {loading && !current && (
          <View style={styles.loadingCard}>
            <ActivityIndicator color={navy} />
            <Text style={styles.loadingText}>{tx("Loading staff profile…", "स्टाफ प्रोफ़ाइल लोड हो रही है…")}</Text>
          </View>
        )}

        {current && (
          <>
            <View style={styles.card}>
              <View style={styles.identityRow}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{initialsFor(current.name)}</Text>
                </View>
                <View style={styles.identityCopy}>
                  <Text accessibilityRole="header" style={styles.staffName}>{current.name}</Text>
                  <View style={styles.pillRow}>
                    <View style={styles.rolePill}>
                      <MaterialIcons name={isAdvisor ? "badge" : "verified-user"} size={14} color={navy} />
                      <Text style={styles.rolePillText}>{roleLabel}</Text>
                    </View>
                    <View style={[styles.statusPill, isActive ? styles.statusActive : styles.statusInactive]}>
                      <View style={[styles.statusDot, isActive ? styles.dotActive : styles.dotInactive]} />
                      <Text style={[styles.statusPillText, isActive ? styles.textActive : styles.textInactive]}>
                        {isActive ? tx("Active", "सक्रिय") : tx("Inactive", "निष्क्रिय")}
                      </Text>
                    </View>
                  </View>
                </View>
              </View>

              {!!current.advisorCode && (
                <View style={styles.advisorStrip}>
                  <View style={styles.advisorCodeBlock}>
                    <Text style={styles.eyebrow}>{tx("ADVISOR CODE", "एडवाइज़र कोड")}</Text>
                    <Text selectable style={styles.advisorCode}>{current.advisorCode}</Text>
                  </View>
                  {!!createdLabel && (
                    <View style={styles.sincePill}>
                      <Text style={styles.sinceLabel}>{tx("Joined", "जुड़े")} {createdLabel}</Text>
                    </View>
                  )}
                </View>
              )}

              <View style={styles.statsRow}>
                <SummaryStat label={tx("Districts", "ज़िले")} value={String((current.assignedDistricts ?? []).length)} />
                <SummaryStat label={tx("Assigned", "सौंपा काम")} value={workload ? String(workload.assigned.length) : "—"} />
                <SummaryStat label={tx("Reviewed", "जांच पूरी")} value={workload ? String(workload.history.length) : "—"} />
              </View>

              <View style={styles.detailGrid}>
                <DetailItem icon="call" label={tx("Mobile number", "मोबाइल नंबर")} value={current.mobile} compact />
                <DetailItem icon="event" label={tx("Created", "खाता बना")} value={createdLabel} compact />
              </View>
              <DetailItem icon="mail-outline" label={tx("Email", "ईमेल")} value={current.email} />
              <DetailItem icon="fingerprint" label={tx("Staff ID", "स्टाफ ID")} value={current.id} />
            </View>

            <View style={styles.card}>
              <SectionHeader
                icon="location-city"
                title={tx("Assigned districts", "ज़िम्मेदारी वाले ज़िले")}
                count={
                  parsedDistricts.length
                    ? `${parsedDistricts.length} ${tx(parsedDistricts.length === 1 ? "district" : "districts", "ज़िले")}`
                    : tx("None", "कोई नहीं")
                }
              />
              {parsedDistricts.length > 0 ? (
                <View style={styles.chipRow}>
                  {parsedDistricts.map(name => (
                    <Pressable
                      key={name}
                      accessibilityRole="button"
                      accessibilityLabel={tx(`Remove ${name}`, `${name} हटाएं`)}
                      disabled={busy || loading}
                      style={({ pressed }) => [styles.districtChip, pressed && styles.pressed]}
                      onPress={() => {
                        const remaining = parsedDistricts.filter(item => item !== name);
                        setDistricts(remaining.join(", "));
                      }}
                    >
                      <MaterialIcons name="place" size={14} color={navy} />
                      <Text style={styles.districtChipText}>{name}</Text>
                      <MaterialIcons name="close" size={14} color={muted} />
                    </Pressable>
                  ))}
                </View>
              ) : (
                <Text style={styles.helperText}>
                  {tx("No districts assigned yet. Enter district names below to scope assignments.", "अभी कोई ज़िला नहीं जुड़ा है। काम सौंपने के लिए नीचे ज़िलों के नाम लिखें।")}
                </Text>
              )}

              <Field
                label={tx("Districts", "ज़िले")}
                hint={tx("Separate district names with commas.", "ज़िलों के नाम कॉमा (,) लगाकर लिखें।")}
                placeholder={tx("e.g. Patna, Gaya, Muzaffarpur", "जैसे पटना, गया, मुज़फ़्फ़रपुर")}
                value={districts}
                onChangeText={setDistricts}
                editable={!busy && !loading}
                style={styles.districtInput}
              />

              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: busy || loading }}
                disabled={busy || loading}
                style={({ pressed }) => [styles.primaryButton, (busy || loading) && styles.disabled, pressed && styles.pressed]}
                onPress={() => void run(async signal => {
                  const values = parseDistricts(districts);
                  const updated = await adminService.updateStaffDistricts(id, values);
                  if (signal.aborted) return;
                  setPerson({ ...current, assignedDistricts: updated.assignedDistricts });
                  setDistricts(updated.assignedDistricts.join(", "));
                  const hi = useLanguageStore.getState().language === "hi";
                  setNotice(hi ? "ज़िले सेव हो गए।" : "Districts saved.");
                })}
              >
                <MaterialIcons name="check" size={18} color={navy} />
                <Text style={styles.primaryButtonText}>{busy ? tx("Saving…", "सेव हो रहा है…") : tx("Save districts", "ज़िले सेव करें")}</Text>
              </Pressable>
            </View>

            {(["assigned", "history"] as const).map(kind => {
              const isAssigned = kind === "assigned";
              const rows = workload?.[kind];
              const cursor = isAssigned ? workload?.nextAssigned : workload?.nextHistory;
              return (
                <View key={kind} style={styles.card}>
                  <SectionHeader
                    icon={isAssigned ? "assignment" : "history"}
                    title={isAssigned ? tx("Current assignments", "मौजूदा काम") : tx("Review history", "जांच इतिहास")}
                    count={rows ? String(rows.length) : undefined}
                  />
                  {!workload && !error && (
                    <View style={styles.inlineLoader}>
                      <ActivityIndicator color={navy} />
                      <Text style={styles.helperText}>
                        {isAssigned ? tx("Loading assignments…", "मौजूदा काम लोड हो रहा है…") : tx("Loading history…", "इतिहास लोड हो रहा है…")}
                      </Text>
                    </View>
                  )}
                  {rows && rows.length === 0 && (
                    <View style={styles.emptyBox}>
                      <MaterialIcons name={isAssigned ? "assignment-turned-in" : "history"} size={24} color={muted} />
                      <Text style={styles.emptyTitle}>
                        {isAssigned ? tx("No current assignments", "अभी कोई काम नहीं सौंपा गया") : tx("No reviews recorded", "अभी कोई जांच दर्ज नहीं")}
                      </Text>
                      <Text style={styles.emptyHint}>
                        {isAssigned
                          ? tx("Active verification tasks assigned to this staff member will appear here.", "इस स्टाफ सदस्य को दिए गए सक्रिय वेरिफिकेशन काम यहां दिखेंगे।")
                          : tx("Completed property reviews handled by this staff member will show here.", "इस स्टाफ सदस्य द्वारा पूरी की गई संपत्ति जांचें यहां दिखेंगी।")}
                      </Text>
                    </View>
                  )}
                  {rows?.map(property => {
                    const tone = statusBadgeTones[property.status] ?? { bg: creamSurface, text: navy };
                    return (
                      <Pressable
                        key={property._id}
                        accessibilityRole="button"
                        style={({ pressed }) => [styles.propertyRow, pressed && styles.pressed]}
                        onPress={() => router.push({ pathname: "/verification/[id]", params: { id: property._id } })}
                      >
                        <View style={styles.propertyIcon}>
                          <MaterialIcons name="home-work" size={18} color={navy} />
                        </View>
                        <View style={styles.propertyCopy}>
                          <Text style={styles.propertyTitle}>{property.title || tx("Property", "संपत्ति")}</Text>
                          <View style={[styles.propertyStatusPill, { backgroundColor: tone.bg }]}>
                            <Text style={[styles.propertyStatusText, { color: tone.text }]}>
                              {localizePropertyStatus(property.status, language)}
                            </Text>
                          </View>
                        </View>
                        <MaterialIcons name="chevron-right" size={21} color={navy} />
                      </Pressable>
                    );
                  })}
                  {cursor && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ disabled: busy || loading }}
                      disabled={busy || loading}
                      style={({ pressed }) => [styles.loadMoreButton, (busy || loading) && styles.disabled, pressed && styles.pressed]}
                      onPress={() => void run(async signal => {
                        const page = await adminService.getStaffWorkload(
                          id,
                          { limit: 10, [isAssigned ? "assignedCursor" : "historyCursor"]: cursor },
                          signal
                        );
                        if (signal.aborted) return;
                        setWorkload(previous => {
                          if (!previous) return previous;
                          const seen = new Set(previous[kind].map(row => row._id));
                          return {
                            ...previous,
                            [kind]: [...previous[kind], ...page[kind].filter(row => !seen.has(row._id))],
                            ...(isAssigned ? { nextAssigned: page.nextAssigned } : { nextHistory: page.nextHistory }),
                          };
                        });
                      })}
                    >
                      <MaterialIcons name="expand-more" size={18} color={navy} />
                      <Text style={styles.loadMoreText}>{tx("Load more", "और देखें")}</Text>
                    </Pressable>
                  )}
                </View>
              );
            })}

            <View style={styles.card}>
              <SectionHeader icon="admin-panel-settings" title={tx("Account access", "खाते की अनुमति")} danger={!isActive} />
              <Text style={styles.helperText}>
                {isActive
                  ? tx("This staff member can currently sign in and handle verification assignments.", "यह स्टाफ सदस्य अभी साइन इन कर सकते हैं और वेरिफिकेशन काम देख सकते हैं।")
                  : tx("Sign-in access is currently disabled for this staff account.", "इस स्टाफ खाते के लिए अभी साइन-इन बंद है।")}
              </Text>
              {confirmStatus ? (
                <View style={[styles.confirmBox, isActive ? styles.confirmDanger : styles.confirmSuccess]}>
                  <Text style={styles.confirmText}>
                    {isActive
                      ? tx("Block this staff member from signing in?", "क्या इस स्टाफ सदस्य का साइन-इन रोकना है?")
                      : tx("Allow this staff member to sign in again?", "क्या इस स्टाफ सदस्य को फिर से साइन इन की अनुमति देनी है?")}
                  </Text>
                  <View style={styles.confirmActions}>
                    <Pressable
                      accessibilityRole="button"
                      disabled={busy}
                      style={({ pressed }) => [styles.confirmButton, isActive ? styles.dangerButton : styles.navyButton, busy && styles.disabled, pressed && styles.pressed]}
                      onPress={() => void run(async signal => {
                        const updated = await adminService.toggleStaffStatus(id, !isActive);
                        if (signal.aborted) return;
                        setPerson({ ...current, isActive: updated.isActive });
                        const hi = useLanguageStore.getState().language === "hi";
                        setNotice(
                          updated.isActive
                            ? (hi ? "खाता फिर से सक्रिय किया गया।" : "Account activated.")
                            : (hi ? "खाता निष्क्रिय किया गया।" : "Account deactivated.")
                        );
                        setConfirmStatus(false);
                      })}
                    >
                      <Text style={styles.confirmButtonText}>{tx("Confirm", "पुष्टि करें")}</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      disabled={busy}
                      style={({ pressed }) => [styles.cancelButton, busy && styles.disabled, pressed && styles.pressed]}
                      onPress={() => setConfirmStatus(false)}
                    >
                      <Text style={styles.cancelButtonText}>{tx("Cancel", "रद्द करें")}</Text>
                    </Pressable>
                  </View>
                </View>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: busy || loading }}
                  disabled={busy || loading}
                  style={({ pressed }) => [
                    styles.accessButton,
                    isActive ? styles.deactivateButton : styles.activateButton,
                    (busy || loading) && styles.disabled,
                    pressed && styles.pressed,
                  ]}
                  onPress={() => setConfirmStatus(true)}
                >
                  <MaterialIcons
                    name={isActive ? "block" : "check-circle-outline"}
                    size={18}
                    color={isActive ? "#882A40" : "#245A3B"}
                  />
                  <Text style={[styles.accessButtonText, isActive ? styles.textInactive : styles.textActive]}>
                    {isActive ? tx("Deactivate account", "खाता निष्क्रिय करें") : tx("Activate account", "खाता सक्रिय करें")}
                  </Text>
                </Pressable>
              )}
            </View>
          </>
        )}
      </WorkflowScreen>
      <View pointerEvents="none">
        <AccountArtworkFooter wavesOnly />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: creamSurface },
  content: { maxWidth: 850, gap: 14 },
  header: { backgroundColor: navy, borderBottomLeftRadius: 30, borderBottomRightRadius: 30, overflow: "hidden" },
  headerInner: { width: "100%", maxWidth: 850, alignSelf: "center", paddingHorizontal: 20, paddingBottom: 20, gap: 14 },
  toolbar: { flexDirection: "row", alignItems: "center", gap: 10 },
  brand: { flex: 1 },
  headerButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#244268", alignItems: "center", justifyContent: "center" },
  headerTitle: { color: "#fff", fontFamily: "Fraunces" },
  headerHint: { color: "#E7EDF5", fontFamily: "Manrope", fontSize: 13, lineHeight: 19 },
  card: {
    padding: 16,
    gap: 12,
    backgroundColor: "#fff",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: border,
    shadowColor: navy,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 2,
  },
  loadingCard: {
    padding: 24,
    gap: 10,
    alignItems: "center",
    backgroundColor: "#fff",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: border,
  },
  loadingText: { color: muted, fontFamily: "Manrope", fontSize: 13 },
  identityRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: navy,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: sun, fontFamily: "ManropeExtraBold", fontSize: 18 },
  identityCopy: { flex: 1, minWidth: 0, gap: 6 },
  staffName: { color: navy, fontFamily: "Fraunces", fontSize: 22, lineHeight: 28, textTransform: "capitalize" },
  pillRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  rolePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: sunSoft,
  },
  rolePillText: { color: navy, fontFamily: "ManropeBold", fontSize: 12 },
  statusPill: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  statusActive: { backgroundColor: "#E1F2E7" },
  statusInactive: { backgroundColor: "#FBE7EA" },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  dotActive: { backgroundColor: "#245A3B" },
  dotInactive: { backgroundColor: "#882A40" },
  statusPillText: { fontFamily: "ManropeBold", fontSize: 12 },
  textActive: { color: "#245A3B" },
  textInactive: { color: "#882A40" },
  advisorStrip: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: "#FFFCF4",
    borderWidth: 1,
    borderColor: "#EFE3B6",
  },
  advisorCodeBlock: { borderStartWidth: 3, borderStartColor: sun, paddingStart: 10, gap: 2 },
  eyebrow: { color: muted, fontFamily: "ManropeExtraBold", fontSize: 10, letterSpacing: 1.1 },
  advisorCode: { color: navy, fontFamily: "ManropeExtraBold", fontSize: 19, letterSpacing: 0.8 },
  sincePill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, backgroundColor: sunSoft },
  sinceLabel: { color: navy, fontFamily: "ManropeBold", fontSize: 12 },
  statsRow: { flexDirection: "row", gap: 8 },
  statTile: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: creamSurface,
    borderWidth: 1,
    borderColor: "#E8E4D9",
    alignItems: "center",
    gap: 2,
  },
  statValue: { color: navy, fontFamily: "ManropeExtraBold", fontSize: 17 },
  statLabel: { color: muted, fontFamily: "Manrope", fontSize: 11 },
  detailGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  detailItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 11,
    borderRadius: 14,
    backgroundColor: "#FAF8F2",
    borderWidth: 1,
    borderColor: "#ECE9E0",
  },
  detailItemCompact: { flexGrow: 1, flexBasis: "46%", minWidth: 138 },
  detailIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: sunSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  detailCopy: { flex: 1, minWidth: 0, gap: 2 },
  detailLabel: { color: muted, fontFamily: "ManropeBold", fontSize: 11 },
  detailValue: { color: navy, fontFamily: "ManropeBold", fontSize: 14 },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  sectionIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: sunSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionIconDanger: { backgroundColor: "#FBE7EA" },
  sectionTitle: { flex: 1, color: navy, fontFamily: "Fraunces", fontSize: 19, lineHeight: 24 },
  countPill: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10, backgroundColor: creamSurface },
  countPillText: { color: navy, fontFamily: "ManropeBold", fontSize: 12 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  districtChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: sunSoft,
    borderWidth: 1,
    borderColor: "#E5CE7A",
  },
  districtChipText: { color: navy, fontFamily: "ManropeBold", fontSize: 12 },
  districtInput: { backgroundColor: "#FAF8F2", borderColor: border, borderRadius: 14 },
  helperText: { color: muted, fontFamily: "Manrope", fontSize: 13, lineHeight: 19 },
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
  inlineLoader: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 },
  emptyBox: {
    alignItems: "center",
    gap: 6,
    padding: 18,
    borderRadius: 14,
    backgroundColor: "#FAF8F2",
    borderWidth: 1,
    borderColor: "#ECE9E0",
  },
  emptyTitle: { color: navy, fontFamily: "ManropeExtraBold", fontSize: 14 },
  emptyHint: { color: muted, fontFamily: "Manrope", fontSize: 12, lineHeight: 18, textAlign: "center" },
  propertyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: "#FAF8F2",
    borderWidth: 1,
    borderColor: border,
  },
  propertyIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: sunSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  propertyCopy: { flex: 1, minWidth: 0, gap: 5 },
  propertyTitle: { color: navy, fontFamily: "ManropeExtraBold", fontSize: 14 },
  propertyStatusPill: { alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 9 },
  propertyStatusText: { fontFamily: "ManropeBold", fontSize: 11 },
  loadMoreButton: {
    minHeight: 44,
    borderRadius: 22,
    backgroundColor: sunSoft,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 16,
  },
  loadMoreText: { color: navy, fontFamily: "ManropeBold", fontSize: 13 },
  accessButton: {
    minHeight: 46,
    borderRadius: 23,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 16,
  },
  deactivateButton: { backgroundColor: "#FFF8F8", borderColor: "#E9C8CE" },
  activateButton: { backgroundColor: "#F7FCF8", borderColor: "#C5DDCC" },
  accessButtonText: { fontFamily: "ManropeExtraBold", fontSize: 14 },
  confirmBox: { padding: 14, borderRadius: 14, borderWidth: 1, gap: 12 },
  confirmDanger: { backgroundColor: "#FFF8F8", borderColor: "#E9C8CE" },
  confirmSuccess: { backgroundColor: "#F7FCF8", borderColor: "#C5DDCC" },
  confirmText: { color: navy, fontFamily: "ManropeBold", fontSize: 14, lineHeight: 20 },
  confirmActions: { flexDirection: "row", gap: 10 },
  confirmButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  dangerButton: { backgroundColor: "#A52D3B" },
  navyButton: { backgroundColor: navy },
  confirmButtonText: { color: "#fff", fontFamily: "ManropeExtraBold", fontSize: 14 },
  cancelButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: 22,
    backgroundColor: creamSurface,
    borderWidth: 1,
    borderColor: border,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  cancelButtonText: { color: navy, fontFamily: "ManropeBold", fontSize: 14 },
  pressed: { opacity: 0.78 },
  disabled: { opacity: 0.5 },
});
