import React, { useRef, useState } from "react";
import { View, Text, TextInput, TouchableOpacity } from "react-native";
import api from "../src/services/authService";
import { useAuthStore } from "../src/store/authStore";
import { useL } from "../src/i18n/localize";
export default function EmailChangeForm({ email }: { email: string }) {
  const { tx } = useL();
  const [password, setPassword] = useState("");
  const [challenge, setChallenge] = useState("");
  const [oldCode, setOldCode] = useState("");
  const [newCode, setNewCode] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  async function run(verify: boolean) {
    if (working.current) return;
    working.current = true; setBusy(true); setMessage("");
    try {
      if (verify) {
        const { data } = await api.post("/users/contact-change/verify", { challenge, oldCode, newCode });
        useAuthStore.getState().setUser(data); setChallenge(""); setOldCode(""); setNewCode(""); setPassword(""); setMessage(tx("Email verified and updated.", "ईमेल सत्यापित होकर अपडेट हो गया है।"));
      } else {
        const { data } = await api.post("/users/contact-change", { email, password });
        setChallenge(data.challenge); setPassword(""); setMessage(data.message);
      }
    } catch (e: any) { setMessage(e.response?.data?.message || tx("Verification unavailable. Retry or contact support.", "सत्यापन अभी उपलब्ध नहीं है। फिर कोशिश करें या सहायता से संपर्क करें।")); }
    finally { working.current = false; setBusy(false); }
  }
  const input = { borderWidth: 1, borderColor: "#b9c8d2", borderRadius: 8, padding: 12, color: "#172d3d" };
  return <View style={{ gap: 10 }}>
    <Text>{tx("Changing email requires your current password and codes from both your existing verified contact and the new email. If you cannot receive a code, contact support. Saving your name does not change your email.", "ईमेल बदलने के लिए आपका मौजूदा पासवर्ड और पुराने तथा नए दोनों ईमेल/नंबर पर आए कोड जरूरी हैं। कोड न मिलने पर सहायता टीम से संपर्क करें। केवल नाम सेव करने से ईमेल नहीं बदलता।")}</Text>
    <TextInput accessibilityLabel={tx("Current password for email change", "ईमेल बदलने के लिए मौजूदा पासवर्ड")} placeholder={tx("Current password", "मौजूदा पासवर्ड")} secureTextEntry value={password} onChangeText={setPassword} style={input} />
    <TouchableOpacity accessibilityRole="button" disabled={busy || !password || !email.trim()} onPress={() => void run(false)}><Text style={{ color: "#075e54", padding: 8 }}>{tx("Send verification codes", "सत्यापन कोड भेजें")}</Text></TouchableOpacity>
    {!!challenge && <>
      <TextInput accessibilityLabel={tx("Existing contact code", "मौजूदा संपर्क पर आया कोड")} placeholder={tx("Code from existing contact", "मौजूदा संपर्क का कोड")} keyboardType="number-pad" maxLength={6} value={oldCode} onChangeText={setOldCode} style={input} />
      <TextInput accessibilityLabel={tx("New email code", "नए ईमेल पर आया कोड")} placeholder={tx("Code from new email", "नए ईमेल का कोड")} keyboardType="number-pad" maxLength={6} value={newCode} onChangeText={setNewCode} style={input} />
      <TouchableOpacity accessibilityRole="button" disabled={busy || oldCode.length !== 6 || newCode.length !== 6} onPress={() => void run(true)}><Text style={{ color: "#075e54", padding: 8 }}>{tx("Verify and change email", "सत्यापित करें और ईमेल बदलें")}</Text></TouchableOpacity>
    </>}
    {!!message && <Text accessibilityRole="alert">{message}</Text>}
  </View>;
}
