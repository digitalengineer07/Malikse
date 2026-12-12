import { MaterialIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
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
import {
  formatAppDate,
  localizeDealStatus,
  localizeKycStatus,
  localizePropertyStatus,
  localizePropertyType,
  localizeRole,
  useL,
} from "../src/i18n/localize";
import {
  userService,
  type StaffUserDetailResponse,
  type StaffUserSummary,
} from "../src/services/userService";
import { useLanguageStore } from "../src/store/languageStore";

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

export function UserProfileModal({
  visible,
  userId,
  initialUser,
  onClose,
  onBrowseAll,
}: UserProfileModalProps) {
  const { language, tx } = useL();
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
          const hi = useLanguageStore.getState().language === "hi";
          setDetailState({
            id: userId,
            data: null,
            error:
              err?.response?.data?.message ||
              (hi ? "प्रोफ़ाइल विवरण लोड नहीं हो सके।" : "Could not load full profile details."),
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

  const displayName = profile?.name?.trim() || tx("User profile", "यूज़र प्रोफ़ाइल");
  const mobile = profile?.mobile?.trim() || "";
  const email = profile?.email?.trim() || "";
  const kycVerified = Boolean(profile?.isVerifiedIdentity);
  const kycLabel = kycVerified
    ? tx("Identity verified", "पहचान सत्यापित")
    : localizeKycStatus(profile?.kycStatus || "not_submitted", language);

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
                {!!profile?.role && (
                  <View style={styles.rolePill}>
                    <Text style={styles.rolePillText}>{localizeRole(profile.role, language)}</Text>
                  </View>
                )}
                <View style={[styles.kycPill, kycVerified && styles.kycPillVerified]}>
                  <Text style={[styles.kycPillText, kycVerified && styles.kycPillVerifiedText]}>
                    {kycLabel}
                  </Text>
                </View>
                {profile?.isSuspended && (
                  <View style={styles.warnPill}>
                    <Text style={styles.warnPillText}>{tx("Suspended", "सस्पेंड")}</Text>
                  </View>
                )}
              </View>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tx("Close profile", "प्रोफ़ाइल बंद करें")}
              onPress={onClose}
              style={styles.closeBtn}
            >
              <MaterialIcons name="close" size={20} color={C.ink} />
            </Pressable>
          </View>

          <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
            {!!error && (
              <Text accessibilityRole="alert" style={styles.errorText}>
                {error}
              </Text>
            )}

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>{tx("Contact details", "संपर्क विवरण")}</Text>

              <View style={styles.contactRow}>
                <MaterialIcons name="call" size={18} color={C.ink} />
                <View style={styles.contactCopy}>
                  <Text style={styles.contactLabel}>{tx("Mobile", "मोबाइल")}</Text>
                  <Text selectable style={styles.contactValue}>
                    {mobile ? (/^\d{10}$/.test(mobile) ? `+91 ${mobile}` : mobile) : tx("Not added", "दर्ज नहीं")}
                  </Text>
                </View>
                {!!mobile && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={tx("Call user", "कॉल करें")}
                    style={styles.actionChip}
                    onPress={() => void Linking.openURL(`tel:${mobile}`).catch(() => { })}
                  >
                    <MaterialIcons name="call" size={14} color={C.ink} />
                    <Text style={styles.actionChipText}>{tx("Call", "कॉल")}</Text>
                  </Pressable>
                )}
              </View>

              <View style={styles.contactRow}>
                <MaterialIcons name="mail-outline" size={18} color={C.ink} />
                <View style={styles.contactCopy}>
                  <Text style={styles.contactLabel}>{tx("Email", "ईमेल")}</Text>
                  <Text selectable style={styles.contactValue}>
                    {email || tx("Not added", "दर्ज नहीं")}
                  </Text>
                </View>
                {!!email && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={tx("Email user", "ईमेल करें")}
                    style={styles.actionChip}
                    onPress={() => void Linking.openURL(`mailto:${email}`).catch(() => { })}
                  >
                    <MaterialIcons name="mail-outline" size={14} color={C.ink} />
                    <Text style={styles.actionChipText}>{tx("Email", "ईमेल")}</Text>
                  </Pressable>
                )}
              </View>

              {!!profile?.createdAt && (
                <View style={styles.contactRow}>
                  <MaterialIcons name="event" size={18} color={C.ink} />
                  <View style={styles.contactCopy}>
                    <Text style={styles.contactLabel}>{tx("Member since", "सदस्यता तारीख")}</Text>
                    <Text style={styles.contactValue}>{formatAppDate(profile.createdAt, language)}</Text>
                  </View>
                </View>
              )}

              {!!profile?.advisorCode && (
                <View style={styles.contactRow}>
                  <MaterialIcons name="badge" size={18} color={C.ink} />
                  <View style={styles.contactCopy}>
                    <Text style={styles.contactLabel}>{tx("Advisor ID", "एडवाइज़र ID")}</Text>
                    <Text selectable style={styles.contactValue}>{profile.advisorCode}</Text>
                  </View>
                </View>
              )}
            </View>

            {loading && (
              <View style={styles.loadingRow}>
                <ActivityIndicator size="small" color={C.ink} />
                <Text style={styles.mutedText}>{tx("Loading listings & deals…", "लिस्टिंग और डील लोड हो रही हैं…")}</Text>
              </View>
            )}

            {properties.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>
                  {tx("Properties", "प्रॉपर्टी")} ({properties.length})
                </Text>
                {properties.map((p) => (
                  <Pressable
                    key={p._id}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.itemRow, pressed && { opacity: 0.78 }]}
                    onPress={() => {
                      onClose();
                      router.push({ pathname: "/verification/[id]", params: { id: p._id } });
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle} numberOfLines={1}>
                        {p.title || localizePropertyType(p.type, language)}
                      </Text>
                      <Text style={styles.itemSub} numberOfLines={1}>
                        {localizePropertyStatus(p.status, language)} · ₹{Number(p.price || 0).toLocaleString("en-IN")}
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
                <Text style={styles.sectionTitle}>
                  {tx("Deals", "डील")} ({deals.length})
                </Text>
                {deals.map((d) => {
                  const propTitle = typeof d.propertyId === "object" ? d.propertyId?.title : undefined;
                  return (
                    <Pressable
                      key={d._id}
                      accessibilityRole="button"
                      style={({ pressed }) => [styles.itemRow, pressed && { opacity: 0.78 }]}
                      onPress={() => {
                        onClose();
                        router.push(`/deal/${d._id}` as any);
                      }}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.itemTitle} numberOfLines={1}>
                          {propTitle || tx("Property deal", "प्रॉपर्टी डील")}
                        </Text>
                        <Text style={styles.itemSub} numberOfLines={1}>
                          {localizeDealStatus(d.status, language)} · ₹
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

          {onBrowseAll && (
            <Pressable
              accessibilityRole="button"
              style={({ pressed }) => [styles.browseAllBtn, pressed && { opacity: 0.85 }]}
              onPress={onBrowseAll}
            >
              <MaterialIcons name="people-outline" size={18} color={C.ink} />
              <Text style={styles.browseAllText}>{tx("Browse all users & contacts", "सभी यूज़र और संपर्क देखें")}</Text>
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
    maxWidth: 460,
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
    fontFamily: "ManropeExtraBold",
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
    fontFamily: "Fraunces",
    fontSize: 19,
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
    fontFamily: "ManropeBold",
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
    fontFamily: "ManropeBold",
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
    fontFamily: "ManropeBold",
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
    flexGrow: 0,
  },
  scrollContent: {
    padding: 16,
    gap: 14,
  },
  section: {
    gap: 10,
    padding: 12,
    borderRadius: 16,
    backgroundColor: "#FAF8F2",
    borderWidth: 1,
    borderColor: C.border,
  },
  sectionTitle: {
    fontFamily: "ManropeExtraBold",
    fontSize: 13,
    color: C.ink,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  contactRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  contactCopy: {
    flex: 1,
    minWidth: 0,
  },
  contactLabel: {
    fontFamily: "Manrope_400Regular",
    fontSize: 11,
    color: C.muted,
  },
  contactValue: {
    fontFamily: "ManropeBold",
    fontSize: 14,
    color: C.ink,
  },
  actionChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: C.sunSoft,
    borderWidth: 1,
    borderColor: C.sun,
  },
  actionChipText: {
    fontFamily: "ManropeBold",
    fontSize: 12,
    color: C.ink,
  },
  loadingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 6,
  },
  mutedText: {
    fontFamily: "Manrope_400Regular",
    fontSize: 13,
    color: C.muted,
  },
  errorText: {
    fontFamily: "ManropeBold",
    fontSize: 12,
    color: "#9A2D20",
  },
  itemRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 10,
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: C.border,
  },
  itemTitle: {
    fontFamily: "ManropeBold",
    fontSize: 13,
    color: C.ink,
  },
  itemSub: {
    fontFamily: "Manrope_400Regular",
    fontSize: 12,
    color: C.muted,
  },
  browseAllBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 13,
    paddingHorizontal: 16,
    backgroundColor: C.sun,
    borderTopWidth: 1,
    borderTopColor: C.border,
  },
  browseAllText: {
    fontFamily: "ManropeExtraBold",
    fontSize: 14,
    color: C.ink,
  },
});