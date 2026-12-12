import { MaterialIcons } from "@/web/icons";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { FONT_BODY, FONT_DISPLAY } from "../constants/typography";
import {
  extractSiteVisitError,
  siteVisitService,
} from "../src/services/siteVisitService";
import { useLanguageStore } from "../src/store/languageStore";
import type { SiteVisit, VisitAdvisorOption } from "../src/types/siteVisit.types";

const NAVY = "#14263E";
const SUN = "#FCC61C";
const SUN_SOFT = "#FFF1C0";
const CREAM = "#F7F4EC";
const MUTED = "#536174";
const OK = "#0B8A3E";

export interface AssignVisitAdvisorModalProps {
  visit: SiteVisit | null;
  visible: boolean;
  onClose: () => void;
  onAssigned: (updatedVisit: SiteVisit) => void;
}

export default function AssignVisitAdvisorModal({
  visit,
  visible,
  onClose,
  onAssigned,
}: AssignVisitAdvisorModalProps) {
  const language = useLanguageStore((s) => s.language);
  const tx = useCallback(
    (en: string, hi: string) => (language === "hi" ? hi : en),
    [language]
  );

  const [advisors, setAdvisors] = useState<VisitAdvisorOption[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const visitId = visit?._id ?? "";

  const loadAdvisors = useCallback(async () => {
    if (!visible || !visitId) return;
    setLoading(true);
    setError("");
    setAdvisors([]);
    setSelectedId("");
    try {
      const res = await siteVisitService.getAvailableAdvisors(visitId);
      const list = res.advisors || [];
      setAdvisors(list);
      // Require a deliberate selection, including after a retry.
    } catch (e: any) {
      setError(
        extractSiteVisitError(
          e,
          tx(
            "Unable to load available advisors.",
            "उपलब्ध एडवाइज़र लोड नहीं हो सके।"
          )
        ).message
      );
    } finally {
      setLoading(false);
    }
  }, [visible, visitId, tx]);

  useEffect(() => {
    if (!visible || !visitId) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        void loadAdvisors();
      }
    });
    return () => {
      active = false;
    };
  }, [visible, visitId, loadAdvisors]);

  const handleAssign = async () => {
    if (!visit?._id || !selectedId || saving) return;
    setSaving(true);
    setError("");
    try {
      const updated = await siteVisitService.assignAdvisor(
        visit._id,
        selectedId,
        visit.staffId?._id
          ? { reassign: true, expectedAdvisorId: visit.staffId._id }
          : undefined
      );
      onAssigned(updated);
      onClose();
    } catch (e: any) {
      setError(
        extractSiteVisitError(
          e,
          tx("Could not assign advisor.", "एडवाइज़र असाइन नहीं हो सका।")
        ).message
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.headerRow}>
            <View style={{ flex: 1, gap: 4 }}>
              <View style={styles.tagRow}>
                <MaterialIcons name="person-add-alt-1" size={14} color={NAVY} />
                <Text style={styles.tagText}>
                  {tx("ADVISOR ASSIGNMENT", "एडवाइज़र असाइनमेंट")}
                </Text>
              </View>
              <Text style={styles.title}>
                {visit?.staffId?._id ? tx("Change advisor", "एडवाइज़र बदलें") : tx("Assign Available Advisor", "उपलब्ध एडवाइज़र चुनें")}
              </Text>
              {Boolean(visit) && (
                <Text style={styles.subtitle} numberOfLines={2}>
                  {visit?.propertyId?.title || tx("Site Visit", "साइट विज़िट")} ·{" "}
                  {visit?.scheduledDate} ({visit?.slotLabel})
                </Text>
              )}
            </View>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={tx("Close", "बंद करें")}
              onPress={onClose}
              style={styles.closeBtn}
            >
              <MaterialIcons name="close" size={20} color={NAVY} />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollBody}
          >
            {visit?.staffId?._id && (
              <Text style={styles.subtitle}>
                {tx(
                  "The visit time stays the same. The previous advisor loses access and the buyer gets a new check-in code.",
                  "विज़िट का समय वही रहेगा। पिछले एडवाइज़र की पहुँच हटेगी और खरीदार को नया चेक-इन कोड मिलेगा।"
                )}
              </Text>
            )}
            {loading ? (
              <View style={styles.loaderBox}>
                <ActivityIndicator color={NAVY} />
                <Text style={styles.muted}>
                  {tx(
                    "Checking advisor schedules for this slot...",
                    "इस समय स्लॉट के लिए एडवाइज़र उपलब्धता जांची जा रही है..."
                  )}
                </Text>
              </View>
            ) : advisors.length === 0 ? (
              <View style={styles.emptyBox}>
                <MaterialIcons name="group-off" size={24} color={MUTED} />
                <Text style={styles.muted}>
                  {tx(
                    "No active advisor accounts found.",
                    "कोई सक्रिय एडवाइज़र खाता नहीं मिला।"
                  )}
                </Text>
                <TouchableOpacity
                  style={styles.retryBtn}
                  onPress={() => void loadAdvisors()}
                >
                  <MaterialIcons name="refresh" size={16} color={NAVY} />
                  <Text style={styles.retryText}>
                    {tx("Retry", "पुनः प्रयास करें")}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={{ gap: 10 }}>
                {advisors.map((advisor) => {
                  const selected = selectedId === advisor._id;
                  const disabled = !advisor.available || advisor.isCurrentlyAssigned || saving;
                  return (
                    <TouchableOpacity
                      key={advisor._id}
                      disabled={disabled}
                      onPress={() => {
                        setError("");
                        setSelectedId(advisor._id);
                      }}
                      style={[
                        styles.advisorCard,
                        selected && styles.advisorCardActive,
                        disabled && styles.advisorCardDisabled,
                      ]}
                    >
                      <View style={{ flex: 1, gap: 4 }}>
                        <View style={styles.nameRow}>
                          <Text style={styles.advisorName}>{advisor.name}</Text>
                          {Boolean(advisor.advisorCode) && (
                            <Text style={styles.codeTag}>{advisor.advisorCode}</Text>
                          )}
                          {advisor.isCurrentlyAssigned && (
                            <View style={styles.currentBadge}>
                              <Text style={styles.currentBadgeText}>
                                {tx("Current", "वर्तमान")}
                              </Text>
                            </View>
                          )}
                        </View>
                        <View style={styles.metaRow}>
                          <Text
                            style={[
                              styles.availText,
                              { color: advisor.available ? OK : "#B42318" },
                            ]}
                          >
                            {advisor.isCurrentlyAssigned ? tx("Assigned to this visit", "इस विज़िट पर नियुक्त") : advisor.available
                              ? tx("Available in this slot", "इस स्लॉट में उपलब्ध")
                              : tx("Booked in this slot", "इस स्लॉट में व्यस्त")}
                          </Text>
                          {advisor.matchesDistrict && (
                            <Text style={styles.districtTag}>
                              · {tx("Covers district", "ज़िला कवर")}
                            </Text>
                          )}
                          <Text style={styles.muted}>
                            · {advisor.busyVisitCountOnDate}{" "}
                            {tx("other visits on this date", "इस दिन अन्य विज़िट")}
                          </Text>
                        </View>
                      </View>
                      <MaterialIcons
                        name={
                          selected
                            ? "radio-button-checked"
                            : disabled
                              ? "block"
                              : "radio-button-unchecked"
                        }
                        size={22}
                        color={selected ? NAVY : MUTED}
                      />
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            {Boolean(error) && (
              <View style={styles.errorBox}>
                <MaterialIcons name="error-outline" size={18} color="#B42318" />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            )}

            <TouchableOpacity
              disabled={saving || loading || !selectedId}
              onPress={() => void handleAssign()}
              style={[
                styles.primaryBtn,
                (saving || loading || !selectedId) && { opacity: 0.55 },
              ]}
            >
              {saving ? (
                <ActivityIndicator color={NAVY} />
              ) : (
                <>
                  <MaterialIcons name="how-to-reg" size={20} color={NAVY} />
                  <Text style={styles.primaryBtnText}>
                    {visit?.staffId?._id ? tx("Confirm change", "बदलाव की पुष्टि करें") : tx("Assign Selected Advisor", "चयनित एडवाइज़र असाइन करें")}
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
    backgroundColor: "rgba(16, 35, 52, 0.54)",
  },
  sheet: {
    maxHeight: "88%",
    width: "100%",
    maxWidth: 620,
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 20,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.18,
    shadowRadius: 32,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(20, 38, 62, 0.08)",
  },
  tagRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    alignSelf: "flex-start",
    backgroundColor: SUN_SOFT,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  tagText: {
    fontFamily: FONT_BODY,
    fontWeight: "800",
    fontSize: 10,
    letterSpacing: 0.7,
    color: NAVY,
  },
  title: {
    fontFamily: FONT_DISPLAY,
    fontWeight: "700",
    fontSize: 21,
    lineHeight: 27,
    color: NAVY,
  },
  subtitle: {
    fontFamily: FONT_BODY,
    fontSize: 13,
    color: MUTED,
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: CREAM,
    alignItems: "center",
    justifyContent: "center",
  },
  scrollBody: {
    paddingTop: 14,
    paddingBottom: 8,
    gap: 14,
  },
  loaderBox: {
    padding: 20,
    alignItems: "center",
    gap: 8,
  },
  emptyBox: {
    backgroundColor: CREAM,
    borderRadius: 14,
    padding: 16,
    alignItems: "center",
    gap: 8,
  },
  retryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: SUN_SOFT,
    borderWidth: 1,
    borderColor: SUN,
  },
  retryText: {
    fontFamily: FONT_BODY,
    fontWeight: "800",
    fontSize: 12.5,
    color: NAVY,
  },
  advisorCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: CREAM,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1.5,
    borderColor: "rgba(20, 38, 62, 0.12)",
  },
  advisorCardActive: {
    backgroundColor: SUN_SOFT,
    borderColor: SUN,
  },
  advisorCardDisabled: {
    opacity: 0.5,
    backgroundColor: "#F1F5F9",
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
  },
  advisorName: {
    fontFamily: FONT_BODY,
    fontWeight: "800",
    fontSize: 14,
    color: NAVY,
  },
  codeTag: {
    fontFamily: FONT_BODY,
    fontWeight: "700",
    fontSize: 11,
    color: NAVY,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  currentBadge: {
    backgroundColor: "#E7EDF8",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  currentBadgeText: {
    fontFamily: FONT_BODY,
    fontWeight: "800",
    fontSize: 10,
    color: "#0A45B5",
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 5,
  },
  availText: {
    fontFamily: FONT_BODY,
    fontWeight: "700",
    fontSize: 12,
  },
  districtTag: {
    fontFamily: FONT_BODY,
    fontWeight: "700",
    fontSize: 11.5,
    color: NAVY,
  },
  muted: {
    fontFamily: FONT_BODY,
    fontSize: 12,
    color: MUTED,
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FEF3F2",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorText: {
    flex: 1,
    fontFamily: FONT_BODY,
    fontWeight: "700",
    fontSize: 12.5,
    color: "#B42318",
  },
  primaryBtn: {
    minHeight: 48,
    borderRadius: 999,
    backgroundColor: SUN,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 18,
  },
  primaryBtnText: {
    fontFamily: FONT_BODY,
    fontWeight: "800",
    fontSize: 14.5,
    color: NAVY,
  },
});
