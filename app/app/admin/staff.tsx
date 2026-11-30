import React, { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect, useIsFocused, useRouter } from "expo-router";
import { MaterialIcons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AccountHeaderBackdrop, accountHeaderStyle } from "../../components/AccountHeaderBackdrop";
import AccountArtworkFooter from "../../components/AccountArtworkFooter";
import { BrandLockup } from "../../components/BrandLockup";
import { FeedbackBanner, useAutoDismissMessage } from "../../components/FeedbackBanner";
import { WorkflowScreen } from "../../components/WorkflowUI";
import { adminService, type StaffAccount, type StaffRole } from "../../src/services/adminService";
import { useAuthStore } from "../../src/store/authStore";
import { formatAppDate, localizeRole, useL } from "../../src/i18n/localize";
import { useLanguageStore } from "../../src/store/languageStore";

type ViewMode = "directory" | "create";

const navy = "#14263E";
const muted = "#536174";
const sun = "#FCC61C";
const sunSoft = "#FFF1C0";
const creamSurface = "#F5F2E9";
const border = "#DEDCD5";

const roleIcons: Record<StaffRole, "badge" | "verified-user"> = {
  advisor: "badge",
  verifier: "verified-user",
};

/** Build clean avatar initials for a staff directory card. */
function initialsFor(name?: string): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "M";
  return parts.slice(0, 2).map(part => part[0].toUpperCase()).join("");
}

export default function ManageStaffScreen() {
  const { language, tx } = useL();
  const roleDescriptions: Record<StaffRole, { label: string; hint: string; icon: "badge" | "verified-user" }> = {
    advisor: {
      label: tx("Advisor", "एडवाइज़र"),
      hint: tx("Guides sellers, assigns listing code, and checks submissions.", "विक्रेता की मदद करते हैं, लिस्टिंग कोड देते हैं और जानकारी जांचते हैं।"),
      icon: roleIcons.advisor,
    },
    verifier: {
      label: tx("Verifier", "वेरिफायर"),
      hint: tx("Completes document and site verification reviews.", "दस्तावेज़ और साइट की जांच पूरी करते हैं।"),
      icon: roleIcons.verifier,
    },
  };
  const router = useRouter();
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const [view, setView] = useState<ViewMode>("directory");
  const [search, setSearch] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const directoryRequest = useRef<AbortController | null>(null);
  const query = search.trim();
  const { user, authState } = useAuthStore();
  const isAdmin = authState === "AUTHENTICATED" && user?.role === "admin" && Boolean(user.id);
  const [staff, setStaff] = useState<StaffAccount[]>([]);
  const [role, setRole] = useState<StaffRole>("advisor");
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [nextCursor, setNextCursor] = useState<string>();
  const [moreBusy, setMoreBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage, clearMessage] = useAutoDismissMessage(5000);
  const [revision, setRevision] = useState(0);

  // Clear transient confirmation messages when navigating away from this screen.
  useFocusEffect(useCallback(() => () => {
    clearMessage();
  }, [clearMessage]));

  const loadMore = async () => {
    const signal = directoryRequest.current?.signal;
    if (!nextCursor || moreBusy || !signal || signal.aborted) return;
    setMoreBusy(true);
    try {
      const rows = await adminService.listStaff(nextCursor, query, signal);
      if (signal.aborted) return;
      setStaff(previous => {
        const ids = new Set(previous.map(person => person.id));
        return [...previous, ...rows.filter(person => !ids.has(person.id))];
      });
      setNextCursor(rows.nextCursor);
    } catch {
      if (!signal.aborted) {
        setError(
          useLanguageStore.getState().language === "hi"
            ? "अगला पेज लोड नहीं हो सका।"
            : "Could not load the next page."
        );
      }
    } finally {
      if (!signal.aborted) setMoreBusy(false);
    }
  };

  useFocusEffect(useCallback(() => {
    if (!isAdmin || view !== "directory") return;
    const controller = new AbortController();
    directoryRequest.current = controller;
    setLoading(true);
    setMoreBusy(false);
    setNextCursor(undefined);
    const timer = setTimeout(() => {
      void adminService.listStaff(undefined, query, controller.signal).then(rows => {
        if (!controller.signal.aborted) {
          setStaff(rows);
          setNextCursor(rows.nextCursor);
        }
      }).catch(cause => {
        if (!controller.signal.aborted) {
          setError(
            cause.response?.data?.message
              || (useLanguageStore.getState().language === "hi" ? "स्टाफ खाते लोड नहीं हो सके।" : "Could not load staff accounts.")
          );
        }
      }).finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    }, query ? 250 : 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [isAdmin, query, revision, view]));

  const create = async () => {
    if (saving) return;
    setError("");
    clearMessage();
    const hi = useLanguageStore.getState().language === "hi";
    if (name.trim().length < 2 || !/^[0-9]{10}$/.test(mobile.trim()) || password.length < 8) {
      setError(
        hi
          ? "पूरा नाम, 10 अंकों का मोबाइल नंबर और कम से कम 8 अक्षरों का पासवर्ड लिखें।"
          : "Enter a full name, 10-digit mobile number, and password of at least 8 characters."
      );
      return;
    }
    setSaving(true);
    try {
      const person = await adminService.createStaff({
        role,
        name: name.trim(),
        mobile: mobile.trim(),
        email: email.trim() || undefined,
        password,
      });
      setStaff(current => [person, ...current.filter(row => row.id !== person.id)]);
      setName("");
      setMobile("");
      setEmail("");
      setPassword("");
      setShowPassword(false);
      const roleLabel = person.role === "advisor" ? (hi ? "एडवाइज़र" : "an Advisor") : (hi ? "वेरिफायर" : "a Verifier");
      setMessage(
        hi
          ? `${person.name} को ${roleLabel} के रूप में जोड़ा गया${person.advisorCode ? ` (${person.advisorCode})` : ""}।`
          : `${person.name} was added as ${roleLabel}${person.advisorCode ? ` (${person.advisorCode})` : ""}.`
      );
      setSearch("");
      setView("directory");
    } catch (cause: any) {
      setError(
        cause.response?.data?.message
          || (hi ? "स्टाफ खाता बन नहीं सका। जांचें कि API चालू है।" : "Could not create staff account. Check that the API is reachable.")
      );
    } finally {
      setSaving(false);
    }
  };

  const clearSearch = () => {
    if (query) {
      directoryRequest.current?.abort();
      setStaff([]);
      setLoading(true);
      setError("");
      setNextCursor(undefined);
    }
    setSearch("");
  };

  if (authState !== "AUTHENTICATED" || user?.role !== "admin") {
    return (
      <WorkflowScreen title={tx("Staff accounts", "स्टाफ खाते")} backgroundColor={creamSurface}>
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{tx("Admin sign-in required", "एडमिन साइन-इन ज़रूरी है")}</Text>
          <Text style={styles.helperText}>
            {tx("Sign in with an administrator account to manage MalikSe staff.", "MalikSe स्टाफ को मैनेज करने के लिए एडमिन खाते से साइन इन करें।")}
          </Text>
          <Pressable accessibilityRole="button" style={styles.primaryButton} onPress={() => router.replace("/login")}>
            <Text style={styles.primaryButtonText}>{tx("Go to sign in", "साइन-इन पर जाएं")}</Text>
          </Pressable>
        </View>
      </WorkflowScreen>
    );
  }

  const header = (
    <View style={[styles.header, { paddingTop: insets.top + 14 }]}>
      {focused && <StatusBar style="light" />}
      <AccountHeaderBackdrop top={insets.top + 4} />
      <View style={styles.headerInner}>
        <View style={styles.toolbar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tx("Back to Admin dashboard", "एडमिन डैशबोर्ड पर वापस जाएं")}
            style={styles.headerButton}
            onPress={() => router.dismissTo("/admin/dashboard")}
          >
            <MaterialIcons name="arrow-back" size={22} color="#fff" />
          </Pressable>
          <BrandLockup style={styles.brand} />
          {view === "directory" && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tx("Refresh staff directory", "स्टाफ सूची रीफ्रेश करें")}
              disabled={loading || saving}
              style={styles.headerButton}
              onPress={() => {
                setError("");
                clearMessage();
                setRevision(value => value + 1);
              }}
            >
              {loading ? <ActivityIndicator color={sun} /> : <MaterialIcons name="refresh" size={22} color="#fff" />}
            </Pressable>
          )}
        </View>
        <View style={accountHeaderStyle.titleGroup}>
          <Text accessibilityRole="header" style={[styles.headerTitle, accountHeaderStyle.heading]}>{tx("Staff accounts", "स्टाफ खाते")}</Text>
          <Text style={styles.headerHint}>
            {tx("Manage field advisors, document verifiers, and district coverage.", "फ़ील्ड एडवाइज़र, डॉक्यूमेंट वेरिफायर और उनके ज़िले मैनेज करें।")}
          </Text>
        </View>
      </View>
    </View>
  );

  return (
    <View style={styles.screen}>
      <WorkflowScreen title={tx("Staff accounts", "स्टाफ खाते")} header={header} contentStyle={styles.content} backgroundColor={creamSurface}>
        <View style={styles.segmentedBar}>
          {(["directory", "create"] as const).map(value => {
            const selected = view === value;
            return (
              <Pressable
                key={value}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                disabled={saving}
                style={({ pressed }) => [styles.segment, selected && styles.segmentSelected, pressed && styles.pressed]}
                onPress={() => {
                  setError("");
                  clearMessage();
                  setView(value);
                }}
              >
                <MaterialIcons name={value === "directory" ? "groups" : "person-add"} size={18} color={navy} />
                <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>
                  {value === "directory" ? tx("Directory", "स्टाफ सूची") : tx("Add staff", "नया स्टाफ जोड़ें")}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {!!error && (
          <FeedbackBanner variant="error" title={tx("Action required", "ध्यान दें")} message={error} onDismiss={() => setError("")} />
        )}

        {!!message && (
          <FeedbackBanner variant="success" title={tx("Account created", "खाता बन गया")} message={message} onDismiss={clearMessage} />
        )}

        {view === "create" ? (
          <View style={styles.card}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionIcon}>
                <MaterialIcons name="person-add" size={20} color={navy} />
              </View>
              <View style={styles.sectionHeaderCopy}>
                <Text accessibilityRole="header" style={styles.sectionTitle}>{tx("Create staff account", "स्टाफ खाता बनाएं")}</Text>
                <Text style={styles.helperText}>
                  {tx("Provision an Advisor or Verifier with initial sign-in credentials.", "शुरुआती साइन-इन जानकारी के साथ एडवाइज़र या वेरिफायर जोड़ें।")}
                </Text>
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>{tx("Role", "भूमिका")}</Text>
              <View style={styles.roleGrid}>
                {(["advisor", "verifier"] as StaffRole[]).map(value => {
                  const selected = role === value;
                  const meta = roleDescriptions[value];
                  return (
                    <Pressable
                      key={value}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      disabled={saving}
                      style={({ pressed }) => [styles.roleTile, selected && styles.roleTileSelected, pressed && styles.pressed]}
                      onPress={() => setRole(value)}
                    >
                      <View style={styles.roleTileTop}>
                        <View style={[styles.roleIconBox, selected && styles.roleIconBoxSelected]}>
                          <MaterialIcons name={meta.icon} size={18} color={navy} />
                        </View>
                        {selected && <MaterialIcons name="check-circle" size={18} color={navy} />}
                      </View>
                      <Text style={styles.roleTileTitle}>{meta.label}</Text>
                      <Text style={styles.roleTileHint}>{meta.hint}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>{tx("Full name", "पूरा नाम")}</Text>
              <TextInput
                accessibilityLabel={tx("Full name", "पूरा नाम")}
                editable={!saving}
                style={styles.input}
                value={name}
                onChangeText={setName}
                placeholder={tx("Staff member's full name", "स्टाफ सदस्य का पूरा नाम")}
                placeholderTextColor={muted}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>{tx("Mobile number", "मोबाइल नंबर")}</Text>
              <View style={styles.phoneWrap}>
                <View style={styles.phonePrefix}>
                  <Text style={styles.phonePrefixText}>+91</Text>
                </View>
                <TextInput
                  accessibilityLabel={tx("Mobile number", "मोबाइल नंबर")}
                  editable={!saving}
                  style={styles.phoneInput}
                  value={mobile}
                  onChangeText={value => setMobile(value.replace(/\D/g, "").slice(0, 10))}
                  placeholder={tx("10-digit number", "10 अंकों का नंबर")}
                  placeholderTextColor={muted}
                  keyboardType="phone-pad"
                  maxLength={10}
                />
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>{tx("Email (optional)", "ईमेल (वैकल्पिक)")}</Text>
              <TextInput
                accessibilityLabel={tx("Email (optional)", "ईमेल (वैकल्पिक)")}
                editable={!saving}
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                placeholder="name@malikse.com"
                placeholderTextColor={muted}
                keyboardType="email-address"
                autoCapitalize="none"
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>{tx("Temporary password", "अस्थायी पासवर्ड")}</Text>
              <View style={styles.passwordWrap}>
                <TextInput
                  accessibilityLabel={tx("Temporary password", "अस्थायी पासवर्ड")}
                  editable={!saving}
                  style={styles.passwordInput}
                  value={password}
                  onChangeText={setPassword}
                  placeholder={tx("At least 8 characters", "कम से कम 8 अक्षर")}
                  placeholderTextColor={muted}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={showPassword ? tx("Hide password", "पासवर्ड छिपाएं") : tx("Show password", "पासवर्ड दिखाएं")}
                  disabled={saving}
                  style={styles.eyeButton}
                  onPress={() => setShowPassword(visible => !visible)}
                >
                  <MaterialIcons name={showPassword ? "visibility-off" : "visibility"} size={20} color={navy} />
                </Pressable>
              </View>
              <Text style={styles.helperText}>
                {tx("Share this temporary password securely with the staff member.", "यह अस्थायी पासवर्ड स्टाफ सदस्य को सुरक्षित तरीके से दें।")}
              </Text>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: saving }}
              disabled={saving}
              style={({ pressed }) => [styles.primaryButton, saving && styles.disabled, pressed && styles.pressed]}
              onPress={create}
            >
              {saving ? (
                <ActivityIndicator color={navy} />
              ) : (
                <MaterialIcons name="person-add" size={18} color={navy} />
              )}
              <Text style={styles.primaryButtonText}>
                {saving
                  ? tx("Creating…", "बन रहा है…")
                  : tx(`Create ${roleDescriptions[role].label}`, `${roleDescriptions[role].label} जोड़ें`)}
              </Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={[styles.searchBox, searchFocused && styles.searchBoxFocused]}>
              <MaterialIcons name="search" size={20} color={searchFocused ? navy : muted} />
              <TextInput
                accessibilityLabel={tx("Search staff by name, ID, mobile or email", "नाम, ID, मोबाइल या ईमेल से स्टाफ खोजें")}
                placeholder={tx("Search by name, ID, mobile, or email", "नाम, ID, मोबाइल या ईमेल से खोजें")}
                placeholderTextColor={muted}
                style={styles.searchInput}
                value={search}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setSearchFocused(false)}
                onChangeText={value => {
                  setSearch(value);
                  clearMessage();
                  if (value.trim() === query) return;
                  directoryRequest.current?.abort();
                  setStaff([]);
                  setLoading(true);
                  setError("");
                  setNextCursor(undefined);
                }}
                maxLength={100}
                autoCapitalize="none"
                autoCorrect={false}
              />
              {!!search && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={tx("Clear staff search", "खोज साफ़ करें")}
                  onPress={clearSearch}
                  style={styles.clearSearch}
                >
                  <MaterialIcons name="close" size={18} color={navy} />
                </Pressable>
              )}
            </View>

            <View style={styles.directoryBar}>
              <Text style={styles.directoryTitle}>
                {query ? tx("Matching accounts", "मिलते-जुलते खाते") : tx("All staff members", "सभी स्टाफ सदस्य")}
              </Text>
              <View style={styles.countPill}>
                <Text style={styles.countPillText}>
                  {loading && !staff.length
                    ? tx("Loading…", "लोड हो रहा है…")
                    : `${staff.length}${nextCursor ? "+" : ""} ${tx(staff.length === 1 && !nextCursor ? "account" : "accounts", "खाते")}`}
                </Text>
              </View>
            </View>

            {loading && !staff.length ? (
              <View style={styles.loadingCard}>
                <ActivityIndicator color={navy} />
                <Text style={styles.helperText}>{tx("Loading staff directory…", "स्टाफ सूची लोड हो रही है…")}</Text>
              </View>
            ) : !staff.length && !error ? (
              <View style={styles.emptyCard}>
                <View style={styles.emptyIcon}>
                  <MaterialIcons name={query ? "search-off" : "groups"} size={28} color={navy} />
                </View>
                <Text style={styles.emptyTitle}>
                  {query ? tx("No matching staff", "कोई मिलता स्टाफ नहीं मिला") : tx("No staff accounts yet", "अभी कोई स्टाफ खाता नहीं है")}
                </Text>
                <Text style={styles.emptyHint}>
                  {query
                    ? tx(`No advisor or verifier matched "${query}".`, `"${query}" से कोई एडवाइज़र या वेरिफायर नहीं मिला।`)
                    : tx("Create your first Advisor or Verifier account to start assigning verification work.", "वेरिफिकेशन का काम शुरू करने के लिए पहला एडवाइज़र या वेरिफायर खाता बनाएं।")}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.emptyAction, pressed && styles.pressed]}
                  onPress={() => {
                    if (query) clearSearch();
                    else { setError(""); setView("create"); }
                  }}
                >
                  <Text style={styles.emptyActionText}>
                    {query ? tx("Clear search", "खोज साफ़ करें") : tx("Add staff member", "स्टाफ सदस्य जोड़ें")}
                  </Text>
                </Pressable>
              </View>
            ) : (
              staff.map(person => {
                const isActive = person.isActive !== false;
                const isAdvisor = person.role === "advisor";
                const districts = person.assignedDistricts ?? [];
                const roleLabel = localizeRole(person.role, language);
                const statusLabel = isActive ? tx("Active", "सक्रिय") : tx("Inactive", "निष्क्रिय");
                return (
                  <Pressable
                    key={person.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${person.name}, ${roleLabel}, ${statusLabel}`}
                    style={({ pressed }) => [styles.staffCard, pressed && styles.pressed]}
                    onPress={() => router.push({ pathname: "/admin/staff/[id]", params: { id: person.id } })}
                  >
                    <View style={styles.staffCardTop}>
                      <View style={styles.staffIdentity}>
                        <View style={styles.avatar}>
                          <Text style={styles.avatarText}>{initialsFor(person.name)}</Text>
                        </View>
                        <View style={styles.staffNameWrap}>
                          <Text style={styles.staffName}>{person.name}</Text>
                          {!!person.createdAt && (
                            <Text style={styles.staffJoined}>
                              {tx("Joined", "जुड़े")} {formatAppDate(person.createdAt, language)}
                            </Text>
                          )}
                        </View>
                      </View>
                      <View style={styles.topRightBadges}>
                        <View style={styles.rolePill}>
                          <MaterialIcons name={isAdvisor ? "badge" : "verified-user"} size={12} color={navy} />
                          <Text style={styles.rolePillText}>{roleLabel}</Text>
                        </View>
                        <View style={[styles.statusPill, isActive ? styles.statusActive : styles.statusInactive]}>
                          <View style={[styles.statusDot, isActive ? styles.dotActive : styles.dotInactive]} />
                          <Text style={[styles.statusPillText, isActive ? styles.textActive : styles.textInactive]}>
                            {statusLabel}
                          </Text>
                        </View>
                      </View>
                    </View>

                    {!!person.advisorCode && (
                      <View style={styles.advisorCodeBar}>
                        <View style={styles.advisorCodeLeft}>
                          <Text style={styles.advisorCodeLabel}>{tx("ADVISOR ID", "एडवाइज़र ID")}</Text>
                          <Text style={styles.advisorCodeValue}>{person.advisorCode}</Text>
                        </View>
                        <View style={styles.advisorCodeBadge}>
                          <MaterialIcons name="qr-code-2" size={14} color={navy} />
                          <Text style={styles.advisorCodeBadgeText}>{tx("Unique ID", "यूनिक ID")}</Text>
                        </View>
                      </View>
                    )}

                    <View style={styles.staffCardFooter}>
                      <View style={styles.staffMetaStrip}>
                        <View style={styles.metaItem}>
                          <MaterialIcons name="call" size={15} color={muted} />
                          <Text style={styles.metaText}>{person.mobile}</Text>
                        </View>
                        {!!person.email && (
                          <View style={styles.metaItem}>
                            <MaterialIcons name="mail-outline" size={15} color={muted} />
                            <Text style={styles.metaText}>{person.email}</Text>
                          </View>
                        )}
                        {districts.length > 0 && (
                          <View style={styles.metaItem}>
                            <MaterialIcons name="place" size={15} color={navy} />
                            <Text style={styles.districtSummary}>
                              {districts.slice(0, 3).join(", ")}
                              {districts.length > 3 ? ` +${districts.length - 3} ${tx("more", "और")}` : ""}
                            </Text>
                          </View>
                        )}
                      </View>
                      <View style={styles.chevronCircle}>
                        <MaterialIcons name="chevron-right" size={20} color={navy} />
                      </View>
                    </View>
                  </Pressable>
                );
              })
            )}

            {!!nextCursor && (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: moreBusy }}
                disabled={moreBusy}
                style={({ pressed }) => [styles.loadMoreButton, moreBusy && styles.disabled, pressed && styles.pressed]}
                onPress={loadMore}
              >
                {moreBusy ? <ActivityIndicator color={navy} /> : <MaterialIcons name="expand-more" size={18} color={navy} />}
                <Text style={styles.loadMoreText}>{moreBusy ? tx("Loading…", "लोड हो रहा है…") : tx("Load more accounts", "और खाते देखें")}</Text>
              </Pressable>
            )}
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
  segmentedBar: {
    flexDirection: "row",
    gap: 6,
    padding: 5,
    borderRadius: 16,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: border,
  },
  segment: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    paddingHorizontal: 12,
  },
  segmentSelected: { backgroundColor: sunSoft, borderWidth: 1, borderColor: "#E5CE7A" },
  segmentText: { color: muted, fontFamily: "ManropeBold", fontSize: 14 },
  segmentTextSelected: { color: navy, fontFamily: "ManropeExtraBold" },
  card: {
    padding: 16,
    gap: 14,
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
  sectionHeader: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  sectionIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: sunSoft, alignItems: "center", justifyContent: "center" },
  sectionHeaderCopy: { flex: 1, minWidth: 0, gap: 2 },
  sectionTitle: { color: navy, fontFamily: "Fraunces", fontSize: 20, lineHeight: 26 },
  helperText: { color: muted, fontFamily: "Manrope", fontSize: 13, lineHeight: 19 },
  fieldGroup: { gap: 6 },
  fieldLabel: { color: navy, fontFamily: "ManropeBold", fontSize: 13 },
  roleGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  roleTile: {
    flexGrow: 1,
    flexBasis: 140,
    minWidth: 0,
    padding: 12,
    gap: 6,
    borderRadius: 16,
    backgroundColor: "#FAF8F2",
    borderWidth: 1,
    borderColor: border,
  },
  roleTileSelected: { backgroundColor: "#FFF5CD", borderColor: "#DFC052" },
  roleTileTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 2 },
  roleIconBox: { width: 34, height: 34, borderRadius: 10, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  roleIconBoxSelected: { backgroundColor: sun },
  roleTileTitle: { color: navy, fontFamily: "ManropeExtraBold", fontSize: 15 },
  roleTileHint: { color: muted, fontFamily: "Manrope", fontSize: 12, lineHeight: 17 },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: border,
    borderRadius: 14,
    backgroundColor: "#FAF8F2",
    paddingHorizontal: 14,
    color: navy,
    fontFamily: "Manrope",
    fontSize: 15,
  },
  phoneWrap: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: border,
    borderRadius: 14,
    backgroundColor: "#FAF8F2",
    overflow: "hidden",
  },
  phonePrefix: {
    alignSelf: "stretch",
    paddingHorizontal: 13,
    justifyContent: "center",
    borderEndWidth: 1,
    borderEndColor: border,
    backgroundColor: "#F2EEE3",
  },
  phonePrefixText: { color: navy, fontFamily: "ManropeBold", fontSize: 14 },
  phoneInput: { flex: 1, minWidth: 0, minHeight: 46, paddingHorizontal: 12, color: navy, fontFamily: "Manrope", fontSize: 15 },
  passwordWrap: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: border,
    borderRadius: 14,
    backgroundColor: "#FAF8F2",
  },
  passwordInput: { flex: 1, minWidth: 0, minHeight: 46, paddingHorizontal: 14, color: navy, fontFamily: "Manrope", fontSize: 15 },
  eyeButton: { width: 46, height: 46, alignItems: "center", justifyContent: "center" },
  primaryButton: {
    minHeight: 50,
    borderRadius: 25,
    backgroundColor: sun,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 18,
  },
  primaryButtonText: { color: navy, fontFamily: "ManropeExtraBold", fontSize: 15 },
  searchBox: {
    minHeight: 50,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: border,
  },
  searchBoxFocused: { borderColor: navy, borderWidth: 1.5 },
  searchInput: { flex: 1, minWidth: 0, minHeight: 46, fontFamily: "Manrope", fontSize: 15, color: navy },
  clearSearch: { width: 38, height: 38, borderRadius: 19, backgroundColor: creamSurface, alignItems: "center", justifyContent: "center" },
  directoryBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingHorizontal: 2 },
  directoryTitle: { color: navy, fontFamily: "Fraunces", fontSize: 19 },
  countPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: "#fff", borderWidth: 1, borderColor: border },
  countPillText: { color: navy, fontFamily: "ManropeBold", fontSize: 12 },
  loadingCard: {
    padding: 24,
    gap: 10,
    alignItems: "center",
    backgroundColor: "#fff",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: border,
  },
  emptyCard: {
    padding: 24,
    gap: 8,
    alignItems: "center",
    backgroundColor: "#fff",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: border,
  },
  emptyIcon: { width: 52, height: 52, borderRadius: 16, backgroundColor: sunSoft, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  emptyTitle: { color: navy, fontFamily: "Fraunces", fontSize: 19 },
  emptyHint: { color: muted, fontFamily: "Manrope", fontSize: 13, lineHeight: 19, textAlign: "center", maxWidth: 320 },
  emptyAction: { marginTop: 6, minHeight: 44, paddingHorizontal: 18, borderRadius: 22, backgroundColor: sunSoft, justifyContent: "center" },
  emptyActionText: { color: navy, fontFamily: "ManropeBold", fontSize: 13 },
  staffCard: {
    padding: 15,
    gap: 12,
    backgroundColor: "#fff",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: border,
    shadowColor: navy,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  staffCardTop: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 10 },
  staffIdentity: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 11 },
  avatar: { width: 44, height: 44, borderRadius: 14, backgroundColor: navy, alignItems: "center", justifyContent: "center" },
  avatarText: { color: sun, fontFamily: "ManropeExtraBold", fontSize: 15 },
  staffNameWrap: { flex: 1, minWidth: 0, gap: 2 },
  staffName: { color: navy, fontFamily: "ManropeExtraBold", fontSize: 16, lineHeight: 21, textTransform: "capitalize" },
  staffJoined: { color: muted, fontFamily: "Manrope", fontSize: 11 },
  topRightBadges: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 6, flexShrink: 0 },
  rolePill: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, backgroundColor: sunSoft },
  rolePillText: { color: navy, fontFamily: "ManropeBold", fontSize: 11 },
  statusPill: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10 },
  statusActive: { backgroundColor: "#E1F2E7" },
  statusInactive: { backgroundColor: "#FBE7EA" },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  dotActive: { backgroundColor: "#245A3B" },
  dotInactive: { backgroundColor: "#882A40" },
  statusPillText: { fontFamily: "ManropeBold", fontSize: 11 },
  textActive: { color: "#245A3B" },
  textInactive: { color: "#882A40" },
  advisorCodeBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: "#FFFCF4",
    borderWidth: 1,
    borderColor: "#EFE3B6",
  },
  advisorCodeLeft: { borderStartWidth: 3, borderStartColor: sun, paddingStart: 9, gap: 1 },
  advisorCodeLabel: { color: muted, fontFamily: "ManropeExtraBold", fontSize: 9, letterSpacing: 1 },
  advisorCodeValue: { color: navy, fontFamily: "ManropeExtraBold", fontSize: 15, letterSpacing: 0.6 },
  advisorCodeBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 9,
    backgroundColor: sunSoft,
  },
  advisorCodeBadgeText: { color: navy, fontFamily: "ManropeBold", fontSize: 11 },
  staffCardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#ECE9E0",
  },
  chevronCircle: { width: 32, height: 32, borderRadius: 16, backgroundColor: creamSurface, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  staffMetaStrip: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  metaItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  metaText: { color: muted, fontFamily: "Manrope", fontSize: 13 },
  districtSummary: { color: navy, fontFamily: "ManropeBold", fontSize: 12 },
  loadMoreButton: {
    minHeight: 46,
    borderRadius: 23,
    backgroundColor: sunSoft,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 16,
  },
  loadMoreText: { color: navy, fontFamily: "ManropeBold", fontSize: 13 },
  pressed: { opacity: 0.78 },
  disabled: { opacity: 0.5 },
});
