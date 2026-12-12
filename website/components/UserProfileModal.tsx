import { MaterialIcons } from "@/web/icons";
import { useRouter } from "@/web/navigation";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { FONT_BODY, FONT_DISPLAY, FONT_NUMERIC } from "../constants/typography";
import {
  userService,
  type StaffUserDetailResponse,
  type StaffUserSummary,
} from "../src/services/userService";

type ProfileUserPreview = Partial<Omit<StaffUserSummary, "role">> & { role?: string };

interface UserProfileModalProps {
  visible: boolean;
  userId: string | null;
  initialUser?: ProfileUserPreview | null;
  onClose: () => void;
  onBrowseAll?: () => void;
}

const C = {
  ink: "#14263E",
  muted: "#536174",
  sun: "#FCC61C",
  sunSoft: "#FFF1C0",
  cream: "#F5F2E9",
  border: "#DEDCD5",
  green: "#245A3B",
  greenBg: "#E1F2E7",
};

function initialsFor(name?: string): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "U";
  return parts.slice(0, 2).map((part) => part[0].toUpperCase()).join("");
}

function formatDate(dateString?: string): string {
  if (!dateString) return "";
  try {
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  } catch {
    return "";
  }
}

function roleLabel(role?: string): string {
  switch (role) {
    case "advisor":
      return "Advisor";
    case "verifier":
      return "Verifier";
    case "admin":
      return "Admin";
    default:
      return "User";
  }
}

function kycLabelFor(status?: string): string {
  switch (status) {
    case "approved":
      return "Approved";
    case "pending":
    case "submitted":
      return "Pending KYC";
    case "correction_required":
      return "Corrections Needed";
    case "rejected":
      return "Rejected";
    default:
      return "Unverified";
  }
}

export function UserProfileModal({
  visible,
  userId,
  initialUser,
  onClose,
  onBrowseAll,
}: UserProfileModalProps) {
  const router = useRouter();
  const [detailState, setDetailState] = useState<{
    id: string;
    data: StaffUserDetailResponse | null;
    error: string;
  } | null>(null);

  useEffect(() => {
    if (!visible || !userId) return;
    const controller = new AbortController();
    userService
      .getStaffUserDetails(userId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setDetailState({ id: userId, data, error: "" });
        }
      })
      .catch((err: any) => {
        if (!controller.signal.aborted) {
          setDetailState({
            id: userId,
            data: null,
            error: err?.response?.data?.message || "Could not load full profile details.",
          });
        }
      });
    return () => controller.abort();
  }, [visible, userId]);

  const currentDetails = detailState?.id === userId ? detailState.data : null;
  const loading = Boolean(visible && userId && detailState?.id !== userId);
  const error = detailState?.id === userId ? detailState.error : "";

  const profile: ProfileUserPreview | null = currentDetails?.user ?? initialUser ?? null;
  const properties = currentDetails?.properties ?? [];
  const deals = currentDetails?.deals ?? [];

  const displayName = profile?.name?.trim() || "User profile";
  const mobile = profile?.mobile?.trim() || "";
  const email = profile?.email?.trim() || "";
  const kycVerified = Boolean(profile?.isVerifiedIdentity);
  const kycLabel = kycVerified ? "Identity verified" : kycLabelFor(profile?.kycStatus);
  const memberSince = formatDate(profile?.createdAt);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{initialsFor(displayName)}</Text>
            </View>
            <View style={styles.headerCopy}>
              <Text style={styles.name} numberOfLines={2}>
                {displayName}
              </Text>
              <View style={styles.badgeRow}>
                {Boolean(profile?.role) && (
                  <View style={styles.rolePill}>
                    <Text style={styles.rolePillText}>{roleLabel(profile?.role)}</Text>
                  </View>
                )}
                <View style={[styles.kycPill, kycVerified && styles.kycPillVerified]}>
                  <Text style={[styles.kycPillText, kycVerified && styles.kycPillVerifiedText]}>
                    {kycLabel}
                  </Text>
                </View>
                {Boolean(profile?.isSuspended) && (
                  <View style={styles.warnPill}>
                    <Text style={styles.warnPillText}>Suspended</Text>
                  </View>
                )}
              </View>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close profile"
              onPress={onClose}
              style={styles.closeBtn}
            >
              <MaterialIcons name="close" size={20} color={C.ink} />
            </Pressable>
          </View>

          <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
            {Boolean(error) && (
              <Text accessibilityRole="alert" style={styles.errorText}>
                {error}
              </Text>
            )}

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Contact details</Text>

              <View style={styles.contactRow}>
                <MaterialIcons name="call" size={18} color={C.ink} />
                <View style={styles.contactCopy}>
                  <Text style={styles.contactLabel}>Mobile</Text>
                  <Text selectable style={styles.contactValue}>
                    {mobile ? (/^\d{10}$/.test(mobile) ? `+91 ${mobile}` : mobile) : "Not added"}
                  </Text>
                </View>
                {Boolean(mobile) && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Call user"
                    style={styles.actionChip}
                    onPress={() => void Linking.openURL(`tel:${mobile}`).catch(() => {})}
                  >
                    <MaterialIcons name="call" size={14} color={C.ink} />
                    <Text style={styles.actionChipText}>Call</Text>
                  </Pressable>
                )}
              </View>

              <View style={styles.contactRow}>
                <MaterialIcons name="mail-outline" size={18} color={C.ink} />
                <View style={styles.contactCopy}>
                  <Text style={styles.contactLabel}>Email</Text>
                  <Text selectable style={styles.contactValue}>
                    {email || "Not added"}
                  </Text>
                </View>
                {Boolean(email) && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Email user"
                    style={styles.actionChip}
                    onPress={() => void Linking.openURL(`mailto:${email}`).catch(() => {})}
                  >
                    <MaterialIcons name="mail-outline" size={14} color={C.ink} />
                    <Text style={styles.actionChipText}>Email</Text>
                  </Pressable>
                )}
              </View>

              {Boolean(memberSince) && (
                <View style={styles.contactRow}>
                  <MaterialIcons name="event" size={18} color={C.ink} />
                  <View style={styles.contactCopy}>
                    <Text style={styles.contactLabel}>Member since</Text>
                    <Text style={styles.contactValue}>{memberSince}</Text>
                  </View>
                </View>
              )}

              {Boolean(profile?.advisorCode) && (
                <View style={styles.contactRow}>
                  <MaterialIcons name="badge" size={18} color={C.ink} />
                  <View style={styles.contactCopy}>
                    <Text style={styles.contactLabel}>Advisor ID</Text>
                    <Text selectable style={styles.contactValue}>
                      {profile?.advisorCode}
                    </Text>
                  </View>
                </View>
              )}
            </View>

            {loading && (
              <View style={styles.loadingRow}>
                <ActivityIndicator size="small" color={C.ink} />
                <Text style={styles.mutedText}>Loading listings & deals…</Text>
              </View>
            )}

            {properties.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Properties ({properties.length})</Text>
                {properties.map((p) => (
                  <Pressable
                    key={p._id}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.itemRow, pressed && { opacity: 0.78 }]}
                    onPress={() => {
                      onClose();
                      router.push(`/verification/${encodeURIComponent(p._id)}` as any);
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle} numberOfLines={1}>
                        {p.title || p.type || "Property"}
                      </Text>
                      <Text style={styles.itemSub} numberOfLines={1}>
                        {p.status} · ₹{Number(p.price || 0).toLocaleString("en-IN")}
                        {p.location?.district ? ` · ${p.location.district}` : ""}
                      </Text>
                    </View>
                    <MaterialIcons name="chevron-right" size={18} color={C.ink} />
                  </Pressable>
                ))}
              </View>
            )}

            {deals.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Deals ({deals.length})</Text>
                {deals.map((d) => {
                  const propTitle = typeof d.propertyId === "object" ? d.propertyId?.title : undefined;
                  return (
                    <Pressable
                      key={d._id}
                      accessibilityRole="button"
                      style={({ pressed }) => [styles.itemRow, pressed && { opacity: 0.78 }]}
                      onPress={() => {
                        onClose();
                        router.push(`/deal/${encodeURIComponent(d._id)}` as any);
                      }}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.itemTitle} numberOfLines={1}>
                          {propTitle || "Property deal"}
                        </Text>
                        <Text style={styles.itemSub} numberOfLines={1}>
                          {d.status.replaceAll("_", " ")} · ₹
                          {Number(d.counterAmount || d.offerAmount || 0).toLocaleString("en-IN")}
                        </Text>
                      </View>
                      <MaterialIcons name="chevron-right" size={18} color={C.ink} />
                    </Pressable>
                  );
                })}
              </View>
            )}
          </ScrollView>

          {Boolean(onBrowseAll) && (
            <Pressable
              accessibilityRole="button"
              style={({ pressed }) => [styles.browseAllBtn, pressed && { opacity: 0.85 }]}
              onPress={onBrowseAll}
            >
              <MaterialIcons name="people-outline" size={18} color={C.ink} />
              <Text style={styles.browseAllText}>Browse all users & contacts</Text>
            </Pressable>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(20, 38, 62, 0.55)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  card: {
    width: "100%",
    maxWidth: 480,
    maxHeight: "86%",
    backgroundColor: "#FFFFFF",
    borderRadius: 22,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: C.border,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 16,
    backgroundColor: C.cream,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: C.sun,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontFamily: FONT_BODY,
    fontSize: 18,
    color: C.ink,
    fontWeight: "800",
  },
  headerCopy: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  name: {
    fontFamily: FONT_DISPLAY,
    fontSize: 20,
    fontWeight: "600",
    color: C.ink,
  },
  badgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  rolePill: {
    backgroundColor: C.ink,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  rolePillText: {
    color: "#FFFFFF",
    fontFamily: FONT_BODY,
    fontWeight: "700",
    fontSize: 11,
  },
  kycPill: {
    backgroundColor: C.sunSoft,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  kycPillVerified: {
    backgroundColor: C.greenBg,
  },
  kycPillText: {
    color: "#705213",
    fontFamily: FONT_BODY,
    fontWeight: "700",
    fontSize: 11,
  },
  kycPillVerifiedText: {
    color: C.green,
  },
  warnPill: {
    backgroundColor: "#FBE7EA",
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  warnPillText: {
    color: "#882A40",
    fontFamily: FONT_BODY,
    fontWeight: "700",
    fontSize: 11,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: C.border,
  },
  scroll: {
    flexShrink: 1,
  },
  scrollContent: {
    padding: 16,
    gap: 14,
  },
  errorText: {
    backgroundColor: "#FBE7EA",
    color: "#882A40",
    borderRadius: 10,
    padding: 10,
    fontFamily: FONT_BODY,
    fontSize: 13,
  },
  section: {
    gap: 8,
  },
  sectionTitle: {
    fontFamily: FONT_BODY,
    fontWeight: "700",
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 0.7,
    color: C.muted,
  },
  contactRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: C.cream,
    borderWidth: 1,
    borderColor: C.border,
  },
  contactCopy: {
    flex: 1,
    minWidth: 0,
  },
  contactLabel: {
    fontFamily: FONT_BODY,
    fontSize: 11,
    color: C.muted,
  },
  contactValue: {
    fontFamily: FONT_NUMERIC,
    fontWeight: "700",
    fontSize: 14,
    color: C.ink,
  },
  actionChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: C.sun,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  actionChipText: {
    fontFamily: FONT_BODY,
    fontWeight: "700",
    fontSize: 12,
    color: C.ink,
  },
  loadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 6,
  },
  mutedText: {
    fontFamily: FONT_BODY,
    fontSize: 13,
    color: C.muted,
  },
  itemRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
    borderRadius: 14,
    backgroundColor: "#F8F7F3",
    borderWidth: 1,
    borderColor: C.border,
  },
  itemTitle: {
    fontFamily: FONT_BODY,
    fontWeight: "700",
    fontSize: 14,
    color: C.ink,
  },
  itemSub: {
    fontFamily: FONT_BODY,
    fontSize: 12,
    color: C.muted,
  },
  browseAllBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 16,
    backgroundColor: C.sun,
    borderTopWidth: 1,
    borderTopColor: C.border,
  },
  browseAllText: {
    fontFamily: FONT_BODY,
    fontWeight: "800",
    fontSize: 14,
    color: C.ink,
  },
});

