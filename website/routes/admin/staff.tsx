import TextInput from "../../components/FormInput";
import React, { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import { useRouter, useFocusEffect } from "@/web/navigation";
import { MaterialIcons } from "@/web/icons";
import AppHeader from "../../components/AppHeader";
import WebFooter from "../../components/WebFooter";
import { FONT_BODY, FONT_DISPLAY } from "../../constants/typography";
import { adminService, type StaffAccount, type StaffRole } from "../../src/services/adminService";
import { useAuthStore } from "../../src/store/authStore";

const C = {
  bg: "#F7F4EC",
  bgSoft: "#FCF9F1",
  navy: "#14263E",
  navySoft: "#1C3556",
  gold: "#FCC61C",
  goldBg: "#FFF4CC",
  goldBorder: "rgba(232, 174, 0, 0.35)",
  white: "#FFFFFF",
  border: "rgba(20, 38, 62, 0.10)",
  muted: "rgba(20, 38, 62, 0.65)",
  danger: "#B91C1C",
  dangerBg: "#FEF2F2",
  success: "#0B8A3E",
};

export default function ManageStaffScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isMobile = width < 640;
  const isTablet = width >= 640 && width < 1024;
  const isDesktop = width >= 1024;

  const { user, authState } = useAuthStore();
  const [staff, setStaff] = useState<StaffAccount[]>([]);
  const [role, setRole] = useState<StaffRole>("advisor");
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [nextCursor, setNextCursor] = useState<string>();
  const [moreBusy, setMoreBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [selectedStaff, setSelectedStaff] = useState<any>(null);
  const [workload, setWorkload] = useState<any>({ assigned: [], history: [] });
  const [loadingWorkload, setLoadingWorkload] = useState(false);

  const containerStyle = {
    width: "100%" as const,
    maxWidth: 1180,
    alignSelf: "center" as const,
    paddingHorizontal: isMobile ? 16 : isTablet ? 20 : 28,
  };

  const loadMore = async () => {
    if (!nextCursor || moreBusy) return;
    setMoreBusy(true);
    try {
      const rows = await adminService.listStaff(nextCursor);
      setStaff((old) => [...old, ...rows]);
      setNextCursor((rows as any).nextCursor);
    } catch {
      setError("Could not load the next page");
    } finally {
      setMoreBusy(false);
    }
  };

  useFocusEffect(
    React.useCallback(() => {
      if (authState !== "AUTHENTICATED" || user?.role !== "admin" || !user.id) return;
      setLoading(true);
      adminService
        .listStaff()
        .then((rows) => {
          setStaff(rows);
          setNextCursor((rows as any).nextCursor);
        })
        .catch((cause) => {
          setError(cause.response?.data?.message || "Could not load staff accounts");
        })
        .finally(() => setLoading(false));
    }, [authState, user])
  );

  const create = async () => {
    if (saving) return;
    setError("");
    setMessage("");
    if (name.trim().length < 2 || !/^[0-9]{10}$/.test(mobile.trim()) || password.length < 8) {
      setError("Enter a name, 10-digit mobile number and password of at least 8 characters.");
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
      setStaff((current) => [person, ...current]);
      setName("");
      setMobile("");
      setEmail("");
      setPassword("");
      setMessage(
        `${person.name} can now sign in as ${person.role} with the mobile number and password you set.`
      );
    } catch (cause: any) {
      setError(cause.response?.data?.message || "Could not create staff account. Check that the API is reachable.");
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (staffMember: StaffAccount) => {
    try {
      const updated = await adminService.toggleStaffStatus(staffMember.id, !staffMember.isActive);
      setStaff(staff.map((s) => (s.id === staffMember.id ? { ...s, isActive: updated.isActive } : s)));
    } catch (e: any) {
      setError(e.response?.data?.message || "Failed to toggle status");
    }
  };

  const moreWorkload = async (kind: "assigned" | "history") => {
    if (!selectedStaff || loadingWorkload) return;
    setLoadingWorkload(true);
    const next = kind === "assigned" ? "nextAssigned" : "nextHistory";
    try {
      const data = await adminService.getStaffWorkload(selectedStaff.id, {
        [kind + "Cursor"]: workload[next],
      });
      setWorkload((old: any) => ({
        ...old,
        [kind]: [...old[kind], ...data[kind]],
        [next]: data[next],
      }));
    } catch {
      setError("Could not load staff workload");
    } finally {
      setLoadingWorkload(false);
    }
  };

  const viewWorkload = async (staffMember: StaffAccount) => {
    if (selectedStaff?.id === staffMember.id) {
      setSelectedStaff(null);
      return;
    }
    setSelectedStaff(staffMember);
    setLoadingWorkload(true);
    try {
      const data = await adminService.getStaffWorkload(staffMember.id);
      setWorkload(data);
    } catch (e) {
      console.error(e);
      setWorkload({ assigned: [], history: [] });
    } finally {
      setLoadingWorkload(false);
    }
  };

  if (authState !== "AUTHENTICATED" || user?.role !== "admin") {
    return (
      <View style={styles.screen}>
        <AppHeader showBack={true} fallbackRoute="/admin/dashboard" />
        <View style={[containerStyle, { paddingVertical: 48, flex: 1, justifyContent: "center" }]}>
          <View style={styles.authCard}>
            <Text style={styles.authTitle}>Admin sign in required</Text>
            <TouchableOpacity style={styles.button} onPress={() => router.replace("/login")}>
              <Text style={styles.buttonText}>Go to sign in</Text>
            </TouchableOpacity>
          </View>
        </View>
        <WebFooter />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <AppHeader showBack={true} fallbackRoute="/admin/dashboard" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          style={{ flex: 1 }}
          contentContainerStyle={{ flexGrow: 1, justifyContent: "space-between" }}
        >
          <View>
            {/* Navy Header Band */}
            <View
              style={[
                styles.heroBand,
                {
                  paddingTop: isMobile ? 20 : 28,
                  paddingBottom: isMobile ? 28 : 36,
                },
              ]}
            >
              <View style={containerStyle}>
                <TouchableOpacity
                  style={styles.backPill}
                  onPress={() => (router.canGoBack() ? router.back() : router.replace("/admin/dashboard"))}
                >
                  <MaterialIcons name="arrow-back" size={16} color={C.white} />
                  <Text style={styles.backPillText}>Admin dashboard</Text>
                </TouchableOpacity>
                <Text style={[styles.title, isMobile && { fontSize: 26, lineHeight: 32 }]}>
                  Advisors and Verifiers
                </Text>
                <Text style={styles.description}>
                  Create staff accounts and track their active assignments and review history.
                </Text>
              </View>
            </View>

            {/* Responsive Split Content */}
            <View
              style={[
                containerStyle,
                styles.mainWrap,
                isDesktop && styles.mainWrapDesktop,
                { paddingVertical: isMobile ? 20 : 28 },
              ]}
            >
              {/* Left Column: Create Staff Form */}
              <View style={[styles.card, isDesktop && styles.formCardDesktop]}>
                <Text style={styles.heading}>Create staff account</Text>
                <View style={styles.roles}>
                  {(["advisor", "verifier"] as StaffRole[]).map((value) => (
                    <TouchableOpacity
                      key={value}
                      style={[styles.role, role === value && styles.roleSelected]}
                      onPress={() => setRole(value)}
                    >
                      <Text style={[styles.roleText, role === value && styles.roleTextSelected]}>
                        {value === "advisor" ? "Advisor" : "Verifier"}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={styles.label}>Full name</Text>
                <TextInput
                  accessibilityLabel="Full name"
                  editable={!saving}
                  style={styles.input}
                  value={name}
                  onChangeText={setName}
                  placeholder="Staff member's name"
                />

                <Text style={styles.label}>Mobile number</Text>
                <TextInput
                  accessibilityLabel="Mobile number"
                  editable={!saving}
                  style={styles.input}
                  value={mobile}
                  onChangeText={setMobile}
                  placeholder="10-digit number"
                  keyboardType="phone-pad"
                  maxLength={10}
                />

                <Text style={styles.label}>Email (optional)</Text>
                <TextInput
                  accessibilityLabel="Email (optional)"
                  editable={!saving}
                  style={styles.input}
                  value={email}
                  onChangeText={setEmail}
                  placeholder="name@example.com"
                  keyboardType="email-address"
                  autoCapitalize="none"
                />

                <Text style={styles.label}>Temporary password</Text>
                <TextInput
                  accessibilityLabel="Temporary password"
                  editable={!saving}
                  style={styles.input}
                  value={password}
                  onChangeText={setPassword}
                  placeholder="At least 8 characters"
                  secureTextEntry
                  autoCapitalize="none"
                />

                {error ? <Text style={styles.error}>{error}</Text> : null}
                {message ? <Text style={styles.success}>{message}</Text> : null}

                <TouchableOpacity style={styles.button} onPress={create} disabled={saving}>
                  <Text style={styles.buttonText}>
                    {saving ? "Creating…" : `Create ${role === "advisor" ? "Advisor" : "Verifier"}`}
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Right Column: Staff Accounts List */}
              <View style={isDesktop ? { flex: 1, minWidth: 0 } : undefined}>
                <View style={styles.listHeader}>
                  <Text style={styles.heading}>Staff accounts ({staff.length})</Text>
                  {nextCursor ? (
                    <TouchableOpacity disabled={moreBusy} onPress={loadMore}>
                      <Text style={styles.linkText}>{moreBusy ? "Loading…" : "Load more"}</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>

                {loading ? (
                  <ActivityIndicator color={C.navy} style={{ marginTop: 20 }} />
                ) : staff.length === 0 ? (
                  <View style={styles.emptyBox}>
                    <Text style={styles.emptyText}>No Advisors or Verifiers created yet.</Text>
                  </View>
                ) : (
                  staff.map((person) => (
                    <View style={styles.staffRow} key={person.id}>
                      <TouchableOpacity style={styles.staffHeader} onPress={() => viewWorkload(person)}>
                        <View style={styles.staffAvatar}>
                          <Text style={styles.staffAvatarText}>
                            {person.name?.charAt(0).toUpperCase() || "S"}
                          </Text>
                        </View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text
                            style={[
                              styles.staffName,
                              person.isActive === false && {
                                color: C.danger,
                                textDecorationLine: "line-through",
                              },
                            ]}
                          >
                            {person.name} · {person.role}
                          </Text>
                          <Text style={styles.staffDetail}>
                            {person.mobile}
                            {person.email ? ` · ${person.email}` : ""}
                          </Text>
                          {person.isActive === false ? (
                            <Text style={{ color: C.danger, fontSize: 12, fontWeight: "700", marginTop: 3 }}>
                              Deactivated
                            </Text>
                          ) : null}
                        </View>
                        <MaterialIcons
                          name={selectedStaff?.id === person.id ? "expand-less" : "expand-more"}
                          size={22}
                          color={C.navy}
                        />
                      </TouchableOpacity>

                      {selectedStaff?.id === person.id && (
                        <View style={styles.workloadWrap}>
                          {workload.nextAssigned && (
                            <TouchableOpacity
                              disabled={loadingWorkload}
                              onPress={() => moreWorkload("assigned")}
                            >
                              <Text style={styles.linkText}>More assignments</Text>
                            </TouchableOpacity>
                          )}
                          {workload.nextHistory && (
                            <TouchableOpacity
                              disabled={loadingWorkload}
                              onPress={() => moreWorkload("history")}
                            >
                              <Text style={styles.linkText}>More review history</Text>
                            </TouchableOpacity>
                          )}
                          <Text style={styles.workloadTitle}>Currently Assigned</Text>
                          {loadingWorkload ? (
                            <ActivityIndicator color={C.navy} />
                          ) : workload.assigned.length === 0 ? (
                            <Text style={styles.emptyText}>No properties currently assigned.</Text>
                          ) : (
                            workload.assigned.map((prop: any) => (
                              <TouchableOpacity
                                key={`a_${prop._id}`}
                                style={styles.propRow}
                                onPress={() =>
                                  router.push({ pathname: "/verification/[id]", params: { id: prop._id } })
                                }
                              >
                                <View style={{ flex: 1, minWidth: 0 }}>
                                  <Text style={{ color: C.navy, fontWeight: "700" }}>{prop.title}</Text>
                                  <Text style={{ color: C.muted, fontSize: 12 }}>Status: {prop.status}</Text>
                                </View>
                                <MaterialIcons name="chevron-right" size={20} color={C.muted} />
                              </TouchableOpacity>
                            ))
                          )}

                          <Text style={[styles.workloadTitle, { marginTop: 18 }]}>Verification History</Text>
                          {loadingWorkload ? (
                            <ActivityIndicator color={C.navy} />
                          ) : workload.history.length === 0 ? (
                            <Text style={styles.emptyText}>No history yet.</Text>
                          ) : (
                            workload.history.map((prop: any) => (
                              <TouchableOpacity
                                key={`h_${prop._id}`}
                                style={styles.propRow}
                                onPress={() =>
                                  router.push({ pathname: "/verification/[id]", params: { id: prop._id } })
                                }
                              >
                                <View style={{ flex: 1, minWidth: 0 }}>
                                  <Text style={{ color: C.navy, fontWeight: "700" }}>{prop.title}</Text>
                                  <Text style={{ color: C.muted, fontSize: 12 }}>
                                    Current Status: {prop.status}
                                  </Text>
                                </View>
                                <MaterialIcons name="chevron-right" size={20} color={C.muted} />
                              </TouchableOpacity>
                            ))
                          )}

                          <TouchableOpacity
                            style={[
                              styles.statusToggleBtn,
                              person.isActive === false
                                ? { backgroundColor: C.bgSoft, borderColor: C.border }
                                : { backgroundColor: C.dangerBg, borderColor: "rgba(185, 28, 28, 0.25)" },
                            ]}
                            onPress={() => toggleStatus(person)}
                          >
                            <Text
                              style={{
                                color: person.isActive === false ? C.navy : C.danger,
                                fontWeight: "700",
                              }}
                            >
                              {person.isActive === false ? "Re-activate Account" : "Deactivate Account"}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      )}
                    </View>
                  ))
                )}
              </View>
            </View>
          </View>
          <WebFooter />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  heroBand: { backgroundColor: C.navy },
  backPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.12)",
    marginBottom: 14,
  },
  backPillText: { fontFamily: FONT_BODY, color: C.white, fontSize: 12.5, fontWeight: "700" },
  title: {
    fontFamily: FONT_DISPLAY,
    fontSize: 32,
    lineHeight: 38,
    fontWeight: "600",
    color: C.white,
    letterSpacing: -0.6,
  },
  description: {
    fontFamily: FONT_BODY,
    color: "rgba(255, 255, 255, 0.78)",
    fontSize: 14.5,
    lineHeight: 21,
    marginTop: 6,
  },
  mainWrap: {
    flexDirection: "column",
    gap: 24,
  },
  mainWrapDesktop: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 28,
  },
  card: {
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 18,
    padding: 20,
  },
  formCardDesktop: {
    width: 390,
    flexShrink: 0,
  },
  listHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  heading: {
    fontFamily: FONT_DISPLAY,
    fontSize: 20,
    fontWeight: "600",
    color: C.navy,
    marginBottom: 14,
  },
  linkText: { fontFamily: FONT_BODY, color: C.navy, fontWeight: "700", fontSize: 13 },
  roles: { flexDirection: "row", gap: 10, marginBottom: 12 },
  role: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.bgSoft,
    alignItems: "center",
  },
  roleSelected: { backgroundColor: C.navy, borderColor: C.navy },
  roleText: { fontFamily: FONT_BODY, color: C.navy, fontWeight: "700" },
  roleTextSelected: { color: C.gold },
  label: {
    fontFamily: FONT_BODY,
    color: C.navy,
    fontSize: 13,
    fontWeight: "700",
    marginTop: 10,
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.bgSoft,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14.5,
    color: C.navy,
  },
  button: {
    marginTop: 18,
    backgroundColor: C.gold,
    borderRadius: 12,
    paddingVertical: 13,
    paddingHorizontal: 16,
    alignItems: "center",
  },
  buttonText: { fontFamily: FONT_BODY, color: C.navy, textAlign: "center", fontWeight: "800", fontSize: 14 },
  error: { fontFamily: FONT_BODY, color: C.danger, marginTop: 12, fontSize: 13, fontWeight: "600" },
  success: { fontFamily: FONT_BODY, color: C.success, marginTop: 12, fontSize: 13, fontWeight: "600" },
  emptyBox: {
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 14,
    padding: 22,
  },
  emptyText: { fontFamily: FONT_BODY, color: C.muted, fontSize: 13.5 },
  staffRow: {
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 14,
    overflow: "hidden",
    marginBottom: 10,
  },
  staffHeader: { padding: 14, flexDirection: "row", alignItems: "center", gap: 12 },
  staffAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: C.goldBg,
    borderWidth: 1,
    borderColor: C.goldBorder,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  staffAvatarText: { fontFamily: FONT_BODY, color: C.navy, fontWeight: "800", fontSize: 15 },
  staffName: { fontFamily: FONT_BODY, color: C.navy, fontWeight: "700", fontSize: 14.5, textTransform: "capitalize" },
  staffDetail: { fontFamily: FONT_BODY, color: C.muted, fontSize: 12.5, marginTop: 2 },
  workloadWrap: {
    padding: 16,
    backgroundColor: C.bgSoft,
    borderTopWidth: 1,
    borderTopColor: C.border,
  },
  workloadTitle: { fontFamily: FONT_BODY, fontSize: 13.5, fontWeight: "800", color: C.navy, marginBottom: 10 },
  propRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: C.white,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.border,
    marginBottom: 8,
  },
  statusToggleBtn: {
    marginTop: 16,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
  },
  authCard: {
    maxWidth: 460,
    width: "100%",
    alignSelf: "center",
    backgroundColor: C.white,
    borderRadius: 18,
    padding: 24,
    borderWidth: 1,
    borderColor: C.border,
    gap: 12,
  },
  authTitle: { fontFamily: FONT_DISPLAY, fontSize: 22, color: C.navy },
});
