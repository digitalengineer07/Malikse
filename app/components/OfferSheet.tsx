import { AppTheme } from "../constants/theme";
import TextInput from "./FormInput";
import React, { useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Linking } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { t } from "../src/i18n/translations";
import { useL } from "../src/i18n/localize";
import { useAuthStore } from "../src/store/authStore";
import { userService } from "../src/services/userService";
import { websiteUrl } from "../src/utils/websiteUrl";

interface OfferSheetProps {
  propertyId: string;
  askingPrice: number;
  onSubmit: (amount: number) => Promise<void>;
  onCancel: () => void;
}

export default function OfferSheet({ askingPrice, onSubmit, onCancel }: OfferSheetProps) {
  const { language, tx } = useL();
  const user = useAuthStore((s) => s.user);
  const needsTerms = Boolean(user?.role === "user" && !user?.termsAcceptedAt);
  const [termsAccepted, setTermsAccepted] = useState(!needsTerms);
  const [offer, setOffer] = useState(askingPrice.toString());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const parsedOffer = Number(offer);
  const commission = (Number.isFinite(parsedOffer) ? parsedOffer : 0) * 0.0118; // 1% + 18% GST

  const handleSubmit = async () => {
    if (loading) return;
    if (!Number.isFinite(parsedOffer) || parsedOffer <= 0) { setError(tx("Enter a positive offer amount", "सही ऑफ़र राशि दर्ज करें")); return; }
    if (needsTerms && !termsAccepted) {
      setError(tx("Please accept the Terms & Conditions before submitting an offer.", "ऑफ़र भेजने से पहले कृपया नियम एवं शर्तें स्वीकार करें।"));
      return;
    }
    setError("");
    setLoading(true);
    try {
      if (needsTerms) await userService.acceptTerms();
      await onSubmit(parsedOffer);
    } catch (cause: any) {
      setError(cause.response?.data?.error || cause.response?.data?.message || tx("Could not submit offer. Please try again.", "ऑफ़र भेजा नहीं जा सका। फिर कोशिश करें।"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{t(language, "deal_make_offer")}</Text>
      
      <Text style={styles.label}>{t(language, "deal_offer_amount")}</Text>
      <TextInput
        accessibilityLabel={t(language, "deal_offer_amount")}
        editable={!loading}
        style={styles.input}
        value={offer}
        onChangeText={setOffer}
        keyboardType="numeric"
        placeholder={tx("Enter amount in ₹", "राशि ₹ में दर्ज करें")}
      />

      <View style={styles.commissionBox}>
        <Text style={styles.commissionText}>{t(language, "deal_commission_note")}</Text>
        <Text style={styles.commissionAmount}>
          {tx("Est. Commission:", "अनुमानित कमीशन:")} ₹{commission.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
        </Text>
      </View>

      {needsTerms && (
        <TouchableOpacity
          accessibilityRole="checkbox"
          accessibilityState={{ checked: termsAccepted }}
          onPress={() => setTermsAccepted((v) => !v)}
          style={{ flexDirection: "row", alignItems: "flex-start", gap: 8, backgroundColor: "#FFFBEB", padding: 10, borderRadius: 10, marginBottom: 12 }}
        >
          <MaterialIcons name={termsAccepted ? "check-box" : "check-box-outline-blank"} size={18} color="#14263E" />
          <Text style={{ flex: 1, fontSize: 12.5, lineHeight: 18, color: "#14263E" }}>
            {tx("I agree to MalikSe's ", "मैं MalikSe की ")}
            <Text style={{ textDecorationLine: "underline", fontWeight: "700" }} onPress={() => void Linking.openURL(websiteUrl("/terms-and-conditions")).catch(() => {})}>
              {tx("Terms & Conditions", "नियम एवं शर्तें")}
            </Text>
            {tx(" before submitting this offer.", " यह ऑफ़र भेजने से पहले स्वीकार करता/करती हूँ।")}
          </Text>
        </TouchableOpacity>
      )}
      {!!error && <Text accessibilityRole="alert" style={{ color: "#B91C1C", marginBottom: 12 }}>{error}</Text>}
      <View style={styles.row}>
        <TouchableOpacity style={styles.cancelBtn} onPress={onCancel} disabled={loading}>
          <Text style={styles.cancelTxt}>{t(language, "cancel")}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.submitBtn, (needsTerms && !termsAccepted) && { opacity: 0.55 }]} onPress={handleSubmit} disabled={loading || (needsTerms && !termsAccepted)}>
          {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitTxt}>{t(language, "deal_submit_offer")}</Text>}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 20,
    backgroundColor: "transparent",
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
  },
  title: {
    fontSize: 20,
    fontWeight: "bold",
    marginBottom: 20,
    color: "#111",
  },
  label: {
    fontSize: 14,
    color: "#444",
    marginBottom: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: "#CCC",
    borderRadius: 8,
    padding: 12,
    fontSize: 18,
    marginBottom: 16,
  },
  commissionBox: {
    backgroundColor: "#F8F9FA",
    padding: 12,
    borderRadius: 8,
    marginBottom: 20,
  },
  commissionText: {
    fontSize: 12,
    color: "#666",
    marginBottom: 4,
  },
  commissionAmount: {
    fontSize: 14,
    fontWeight: "bold",
    color: "#333",
  },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
  cancelBtn: {
    flex: 1,
    minWidth: 100,
    minHeight: 50,
    padding: 14,
    marginRight: 8,
    borderRadius: 8,
    alignItems: "center",
    backgroundColor: AppTheme.colors.primaryLight,
  },
  submitBtn: {
    flex: 1,
    padding: 14,
    marginLeft: 8,
    borderRadius: 8,
    alignItems: "center",
    backgroundColor: AppTheme.colors.primary,
  },
  cancelTxt: {
    fontSize: 16,
    color: "#333",
  },
  submitTxt: {
    fontSize: 16,
    color: "#fff",
    fontWeight: "bold",
  },
});
