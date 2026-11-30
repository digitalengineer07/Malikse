import React, { useState } from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { useAuthStore } from "../src/store/authStore";
import { authService } from "../src/services/authService";
import { useL } from "../src/i18n/localize";

export default function IdentityReviewNotice() {
  const { tx } = useL();
  const user = useAuthStore(state => state.user);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return <View style={{ flex: 1, padding: 24, gap: 18, paddingTop: 60 }}>
    <Text style={{ fontSize: 26, fontWeight: "700" }}>{tx("Identity verification", "पहचान (KYC) जांच")}</Text>
    <Text>{user?.isVerifiedIdentity
      ? tx("Your identity review is approved. You can list properties and make offers.", "आपकी पहचान की जांच मंज़ूर हो चुकी है। अब आप प्रॉपर्टी जोड़ सकते हैं और ऑफ़र दे सकते हैं।")
      : tx("A MalikSe administrator must review and approve your identity before you can list properties or make offers. Contact the MalikSe team to arrange verification.", "प्रॉपर्टी जोड़ने या ऑफ़र भेजने से पहले MalikSe एडमिन द्वारा आपकी पहचान जांच मंज़ूर होना ज़रूरी है। कृपया MalikSe टीम से संपर्क करें।")}</Text>
    {!!error && <Text accessibilityRole="alert">{error}</Text>}
    <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={async () => {
      setBusy(true); setError("");
      try { await authService.getMe(); } catch { setError(tx("Could not refresh your verification status", "सत्यापन स्थिति रीफ्रेश नहीं हो सकी")); } finally { setBusy(false); }
    }}><Text>{busy ? tx("Checking…", "जांच रहे हैं…") : tx("Refresh verification status", "सत्यापन स्थिति जांचें")}</Text></TouchableOpacity>
    <TouchableOpacity accessibilityRole="button" onPress={() => router.replace("/dashboard")}><Text>{tx("Back to dashboard", "डैशबोर्ड पर लौटें")}</Text></TouchableOpacity>
  </View>;
}
