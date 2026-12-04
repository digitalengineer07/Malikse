import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, KeyboardAvoidingView, ScrollView, View, Text, TextInput, TouchableOpacity, StyleSheet, Linking, Platform } from "react-native";
import { useFocusEffect, useIsFocused, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { MaterialIcons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as SecureStore from "expo-secure-store";
import { clearUserAffinity } from "../src/services/recommendationEngine";
import axios, { isAxiosError } from "axios";
import api from "../src/services/authService";
import { useAuthStore } from "../src/store/authStore";
import { useResumeStore } from "../src/store/resumeStore";
import AccountArtworkFooter from "../components/AccountArtworkFooter";
import { websiteUrl } from "../src/utils/websiteUrl";
import { useL } from "../src/i18n/localize";

type Receipt = { reference: string; receipt: string; status: string };
type Challenge = { challengeId: string; channel: "email" | "mobile"; destination: string; expiresInSeconds?: number; resendAfterSeconds?: number };
const receiptKey = "malikse_deletion_receipt";
export default function DeleteAccount() {
  const { tx } = useL();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const user = useAuthStore(state => state.user);
  const identifier = user?.email || user?.mobile || "";
  const hasPassword = user?.hasPassword !== undefined ? user.hasPassword : !user?.isGoogleUser;
  const [modeOverride, setModeOverride] = useState<{ userId?: string; mode: "password" | "otp" } | null>(null);
  const activeMode = !hasPassword ? "otp" : modeOverride && modeOverride.userId === user?.id ? modeOverride.mode : "password";
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [otpCode, setOtpCode] = useState("");
  const [sendingOtp, setSendingOtp] = useState(false);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [confirmation, setConfirmation] = useState("");
  const [issuedReceipt, setReceipt] = useState<Receipt | null>(null);
  const receipt = focused && !user ? issuedReceipt : null;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const receiptContext = useRef(0);
  useEffect(() => {
    if (!resendAt) return;
    const id = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= resendAt) {
        clearInterval(id);
        setResendAt(0);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [resendAt]);
  useEffect(() => {
    if (Platform.OS === "web") { try { sessionStorage.removeItem(receiptKey); } catch {} }
    else void SecureStore.deleteItemAsync(receiptKey).catch(() => {});
    return useAuthStore.subscribe((next, previous) => {
      if (next.user?.id === previous.user?.id) return;
      receiptContext.current++;
      setReceipt(null);
      setPassword("");
      setShowPassword(false);
      setChallenge(null);
      setOtpCode("");
      setResendAt(0);
      setSendingOtp(false);
      setConfirmation("");
      setError("");
    });
  }, []);
  useFocusEffect(useCallback(() => () => {
    receiptContext.current++;
    setReceipt(null);
    setPassword("");
    setShowPassword(false);
    setChallenge(null);
    setOtpCode("");
    setResendAt(0);
    setSendingOtp(false);
    setConfirmation("");
  }, []));
  async function sendVerificationCode() {
    const session = useAuthStore.getState();
    if (!user || session.user?.id !== user.id || !session.accessToken) {
      setError(tx("Sign in to the account you want to delete.", "जिस खाते को हटाना है, पहले उसमें साइन इन करें।"));
      return;
    }
    if (sendingOtp || busy) return;
    setSendingOtp(true); setError("");
    const context = receiptContext.current;
    try {
      const { data } = await axios.post<Challenge>(`${api.defaults.baseURL}/account-deletion/challenge`, {}, {
        timeout: 20_000, headers: { Authorization: `Bearer ${session.accessToken}` },
      });
      if (receiptContext.current !== context) return;
      setChallenge(data);
      setOtpCode("");
      setNow(Date.now());
      setResendAt(Date.now() + (data.resendAfterSeconds || 60) * 1000);
    } catch (e) {
      if (receiptContext.current === context) {
        if (isAxiosError(e) && e.response?.data?.retryAfterSeconds) {
          setNow(Date.now());
          setResendAt(Date.now() + Number(e.response.data.retryAfterSeconds) * 1000);
        }
        setError(isAxiosError(e) ? e.response?.data?.message || tx("Could not send a verification code.", "सत्यापन कोड भेजा नहीं जा सका।") : tx("Could not send a verification code.", "सत्यापन कोड भेजा नहीं जा सका।"));
      }
    } finally {
      setSendingOtp(false);
    }
  }
  async function submit() {
    const session = useAuthStore.getState();
    if (!user || session.user?.id !== user.id || !session.accessToken) {
      setError(tx("Sign in to the account you want to delete.", "जिस खाते को हटाना है, पहले उसमें साइन इन करें।"));
      return;
    }
    if (submitting.current) return; submitting.current = true; setBusy(true); setError("");
    const context = receiptContext.current;
    try {
      const payload = activeMode === "password"
        ? { identifier, password, confirmation }
        : { identifier, challengeId: challenge?.challengeId || "", code: otpCode.trim(), confirmation };
      const { data } = await axios.post<Receipt>(`${api.defaults.baseURL}/account-deletion`, payload, {
        timeout: 20_000, headers: { Authorization: `Bearer ${session.accessToken}` },
      });
      if (receiptContext.current !== context) return;
      useAuthStore.getState().clearSession();
      setReceipt(data);
      setPassword("");
      setShowPassword(false);
      setChallenge(null);
      setOtpCode("");
      setResendAt(0);
      setConfirmation("");
      useResumeStore.setState({ tab: "/home", search: { query: "" } });
      await clearUserAffinity();
    } catch (e) {
      if (receiptContext.current === context) setError(isAxiosError(e) ? e.response?.data?.message || tx("Could not confirm the request. Retry with the same details.", "अनुरोध की पुष्टि नहीं हो सकी। इन्हीं विवरणों के साथ फिर कोशिश करें।") : tx("Could not request deletion.", "खाता हटाने का अनुरोध नहीं हो सका।"));
    }
    finally { submitting.current = false; setBusy(false); }
  }
  const resendWait = Math.max(0, Math.ceil((resendAt - now) / 1000));
  const otpReady = Boolean(challenge?.challengeId) && /^\d{6}$/.test(otpCode.trim());
  const canSubmit = !busy && confirmation === "DELETE" && Boolean(identifier.trim()) && (activeMode === "password" ? Boolean(password) : otpReady);
  const heading = receipt?.status === "completed"
    ? tx("Cleanup complete", "खाता हटाने की प्रक्रिया पूरी हुई")
    : receipt?.status === "awaiting_deals"
      ? tx("Awaiting deal resolution", "डील पूरी होने का इंतज़ार")
      : tx("Deletion in progress", "खाता हटाने की प्रक्रिया जारी");
  const keepAccount = () => router.canGoBack() ? router.back() : router.replace(user ? "/profile" : "/home");
  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      {focused && <StatusBar style="light" />}
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
        <View style={[styles.hero, { paddingTop: insets.top + 14 }]}>
          <View pointerEvents="none" style={[styles.sun, { top: insets.top + 2 }]} />
          <View pointerEvents="none" style={styles.ray} />
          <View style={styles.heroInner}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx("Back to MalikSe", "MalikSe होम पर वापस")} disabled={busy}
              style={[styles.back, busy && styles.disabled]} onPress={() => router.replace("/home")}>
              <MaterialIcons name="arrow-back" size={22} color="#fff" />
            </TouchableOpacity>
            <Text accessibilityRole="header" style={styles.title}>{tx("Delete your account", "अपना खाता हटाएं")}</Text>
          </View>
        </View>

        <View style={styles.content}>
          {receipt ? (
            <View style={styles.card}>
              <View style={styles.sectionHeading}>
                <View style={styles.receiptIcon}><MaterialIcons name="receipt-long" size={22} color={navy} /></View>
                <Text accessibilityRole="header" style={styles.heading}>{heading}</Text>
              </View>
              <Text style={styles.body}>
                {receipt.status === "awaiting_deals"
                  ? tx("Your account is disabled. Assigned staff must complete or cancel your accepted or paid deals before cleanup.", "आपका खाता बंद कर दिया गया है। पूरा डेटा हटने से पहले स्टाफ आपकी चल रही या भुगतान वाली डील को पूरा या रद्द करेगा।")
                  : tx("Cleanup retries automatically after interruptions.", "रुकावट आने पर डेटा हटाने की प्रक्रिया अपने आप फिर चलेगी।")}
              </Text>
              <Text style={styles.body}>{tx("Save both codes before leaving this screen. You’ll need them to track your request on the MalikSe website.", "इस स्क्रीन से जाने से पहले दोनों कोड सेव कर लें। MalikSe वेबसाइट पर अपना अनुरोध देखने के लिए इनकी ज़रूरत होगी।")}</Text>
              <View style={styles.receiptDetails}>
                <Text style={styles.label}>{tx("Reference number", "संदर्भ संख्या")}</Text>
                <Text selectable style={styles.receipt}>{receipt.reference}</Text>
                <Text style={styles.label}>{tx("Private receipt", "निजी रसीद कोड")}</Text>
                <Text selectable style={styles.receipt}>{receipt.receipt}</Text>
              </View>
            </View>
          ) : !user ? (
            <View style={styles.card}>
              <Text accessibilityRole="header" style={styles.heading}>{tx("Sign in to delete your account", "खाता हटाने के लिए साइन इन करें")}</Text>
              <TouchableOpacity accessibilityRole="button" style={styles.button}
                onPress={() => router.push({ pathname: "/(auth)/login", params: { returnTo: "/delete-account" } })}>
                <Text style={styles.buttonText}>{tx("Sign in", "साइन इन करें")}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              <View style={[styles.card, styles.warningCard]}>
                <View style={styles.sectionHeading}>
                  <View style={styles.warningIcon}><MaterialIcons name="warning-amber" size={22} color={red} /></View>
                  <Text accessibilityRole="header" style={styles.heading}>{tx("This action is permanent", "यह कदम हमेशा के लिए है")}</Text>
                </View>
                <Text style={styles.body}>{tx("Your account will be disabled and your listings hidden. Cleanup removes your profile, identity files, listings, preferences and associated conversations.", "आपका खाता बंद हो जाएगा और आपकी लिस्टिंग छिप जाएंगी। इसके बाद आपकी प्रोफ़ाइल, पहचान के कागज़, लिस्टिंग, पसंद और बातचीत हटा दी जाएंगी।")}</Text>
                <Text style={styles.body}>{tx("Accepted or paid deals must be closed by assigned staff before cleanup. Other participants can keep limited deal records with your account link and free-text history removed. Staff accounts require administrator-managed removal.", "स्वीकृत या भुगतान हो चुकी डील को पूरा हटाने से पहले स्टाफ द्वारा बंद करना ज़रूरी है। स्टाफ खातों को केवल एडमिन द्वारा हटाया जा सकता है।")}</Text>
                <TouchableOpacity accessibilityRole="link" style={styles.policy} onPress={() => {
                  void Linking.openURL(websiteUrl("/privacy-policy")).catch(() => setError(tx("Could not open the privacy policy.", "प्राइवेसी पॉलिसी खुल नहीं सकी।")));
                }}>
                  <Text style={[styles.link, { flex: 1 }]}>{tx("Read the privacy and retention policy", "प्राइवेसी और डेटा नीति पढ़ें")}</Text>
                  <MaterialIcons name="open-in-new" size={17} color={navy} />
                </TouchableOpacity>
              </View>

              <View style={styles.card}>
                <Text accessibilityRole="header" style={styles.heading}>{tx("Confirm account deletion", "खाता हटाने की पुष्टि करें")}</Text>
                <View style={styles.field}>
                  <Text style={styles.label}>{tx("Signed-in account", "लॉग इन किया हुआ खाता")}</Text>
                  <Text selectable style={styles.body}>{identifier}</Text>
                </View>
                {activeMode === "password" ? (
                  <View style={styles.field}>
                    <Text style={styles.label}>{tx("Password", "पासवर्ड")}</Text>
                    <View style={styles.passwordRow}>
                      <TextInput accessibilityLabel={tx("Password", "पासवर्ड")} autoComplete="current-password" secureTextEntry={!showPassword}
                        autoCapitalize="none" autoCorrect={false} editable={!busy}
                        style={styles.passwordInput} value={password} onChangeText={setPassword} />
                      <TouchableOpacity accessibilityRole="button" accessibilityLabel={showPassword ? tx("Hide password", "पासवर्ड छिपाएं") : tx("Show password", "पासवर्ड दिखाएं")}
                        disabled={busy} onPress={() => setShowPassword(visible => !visible)} style={styles.passwordToggle}>
                        <MaterialIcons name={showPassword ? "visibility-off" : "visibility"} size={22} color={navy} />
                      </TouchableOpacity>
                    </View>
                    <TouchableOpacity accessibilityRole="button" disabled={busy} style={styles.recovery}
                      onPress={() => router.push("/(auth)/forgot-password" as never)}>
                      <Text style={styles.link}>{tx("Forgot password?", "पासवर्ड भूल गए?")}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity accessibilityRole="button" disabled={busy} style={styles.recovery}
                      onPress={() => { setError(""); setModeOverride({ userId: user?.id, mode: "otp" }); }}>
                      <Text style={styles.link}>{tx("Verify with email/SMS code instead", "इसके बजाय ईमेल/SMS कोड से पुष्टि करें")}</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View style={styles.field}>
                    <Text style={styles.label}>{tx("One-time verification code", "एक-बारगी सत्यापन कोड")}</Text>
                    <Text style={styles.body}>
                      {user?.isGoogleUser && !hasPassword
                        ? tx("Google-signed account: request a 6-digit code to your verified email or mobile to confirm deletion.", "Google से बने खाते की पुष्टि के लिए अपने सत्यापित ईमेल या मोबाइल पर 6-अंकीय कोड मंगाएं।")
                        : tx("Request a 6-digit verification code sent to your verified email or mobile.", "अपने सत्यापित ईमेल या मोबाइल पर 6-अंकीय सत्यापन कोड भेजें।")}
                    </Text>
                    <TouchableOpacity
                      accessibilityRole="button"
                      disabled={busy || sendingOtp || resendWait > 0}
                      style={[styles.keep, { paddingHorizontal: 14 }, (busy || sendingOtp || resendWait > 0) && styles.disabled]}
                      onPress={() => { void sendVerificationCode(); }}
                    >
                      {sendingOtp ? <ActivityIndicator color={navy} /> : (
                        <Text style={styles.buttonText}>
                          {challenge
                            ? (resendWait > 0
                              ? tx(`Resend code in ${resendWait}s`, `${resendWait} सेकंड में फिर भेजें`)
                              : tx("Resend verification code", "सत्यापन कोड फिर भेजें"))
                            : tx("Send verification code", "सत्यापन कोड भेजें")}
                        </Text>
                      )}
                    </TouchableOpacity>
                    {challenge && (
                      <>
                        <Text style={styles.challengeNote}>
                          {tx(`Code sent to ${challenge.destination}`, `${challenge.destination} पर कोड भेजा गया`)}
                        </Text>
                        <TextInput
                          accessibilityLabel={tx("6-digit verification code", "6-अंकीय सत्यापन कोड")}
                          keyboardType="number-pad"
                          maxLength={6}
                          editable={!busy}
                          placeholder="123456"
                          placeholderTextColor="rgba(20,38,62,0.35)"
                          style={styles.input}
                          value={otpCode}
                          onChangeText={(text) => setOtpCode(text.replace(/[^0-9]/g, ""))}
                        />
                      </>
                    )}
                    {hasPassword && (
                      <TouchableOpacity accessibilityRole="button" disabled={busy} style={styles.recovery}
                        onPress={() => { setError(""); setModeOverride({ userId: user?.id, mode: "password" }); }}>
                        <Text style={styles.link}>{tx("Use password instead", "पासवर्ड से पुष्टि करें")}</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}
                <View style={styles.field}>
                  <Text style={styles.label}>{tx("Type ", "पुष्टि करने के लिए ")}<Text style={styles.confirmationText}>DELETE</Text>{tx(" to confirm", " लिखें")}</Text>
                  <TextInput accessibilityLabel={tx("Type DELETE to confirm", "पुष्टि के लिए DELETE लिखें")} autoCapitalize="characters" autoCorrect={false}
                    editable={!busy} style={styles.input} value={confirmation} onChangeText={setConfirmation} />
                </View>
                {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
                <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: !canSubmit, busy }} disabled={!canSubmit}
                  style={[styles.button, styles.dangerButton, !canSubmit && styles.disabled]} onPress={submit}>
                  {busy && <ActivityIndicator color="#fff" />}
                  <Text style={[styles.buttonText, styles.dangerText]}>{busy ? tx("Submitting…", "भेज रहे हैं…") : tx("Request account deletion", "खाता हटाने का अनुरोध भेजें")}</Text>
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="button" disabled={busy} style={styles.keep} onPress={keepAccount}>
                  <Text style={styles.buttonText}>{tx("Keep my account", "मेरा खाता बनाए रखें")}</Text>
                </TouchableOpacity>
              </View>
            </>
          )}
        </View>
        <AccountArtworkFooter wavesOnly illustration={receipt && (
          <View aria-hidden pointerEvents="none" style={styles.watermark}>
            <Image source={require("../assets/images/account_deletion_watermark.png")}
              accessible={false} resizeMode="contain" style={styles.watermarkImage} />
          </View>
        )} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const navy = "#14263E";
const cream = "#F7F4EC";
const sun = "#FCC61C";
const red = "#A52D3B";
const border = "rgba(20,38,62,0.14)";

const styles = StyleSheet.create({
  scroll: { flexGrow: 1 },
  watermark: { width: "76%", maxWidth: 300, aspectRatio: 1.5, overflow: "hidden" },
  watermarkImage: { position: "absolute", width: "100%", height: "150%", top: "-25%" },
  screen: { flex: 1, backgroundColor: cream },
  hero: { backgroundColor: navy, borderBottomLeftRadius: 34, borderBottomRightRadius: 34, overflow: "hidden", paddingHorizontal: 20, paddingBottom: 34 },
  heroInner: { width: "100%", maxWidth: 520, alignSelf: "center", gap: 14 },
  sun: { position: "absolute", width: 132, height: 132, borderRadius: 66, right: -88, backgroundColor: sun },
  ray: { position: "absolute", width: 64, height: 170, borderRadius: 32, right: 49, top: 64, backgroundColor: "#1C3556", transform: [{ rotate: "-30deg" }] },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#244268", alignItems: "center", justifyContent: "center" },
  title: { fontFamily: "Fraunces", color: "#fff", fontSize: 30, lineHeight: 38 },
  content: { width: "100%", maxWidth: 560, paddingHorizontal: 20, marginTop: -12, alignSelf: "center", gap: 14 },
  card: { padding: 18, gap: 14, backgroundColor: "#fff", borderRadius: 22, borderWidth: 1, borderColor: border, shadowColor: navy, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.08, shadowRadius: 14, elevation: 2 },
  warningCard: { backgroundColor: "#FFF9F5", borderColor: "rgba(165,45,59,0.16)" },
  sectionHeading: { flexDirection: "row", alignItems: "center", gap: 10 },
  warningIcon: { width: 40, height: 40, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: "#FCE6E6" },
  receiptIcon: { width: 40, height: 40, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: "#FFF1C0" },
  heading: { flexShrink: 1, fontFamily: "Fraunces", color: navy, fontSize: 21, lineHeight: 27 },
  body: { fontFamily: "Manrope", color: "#45566A", fontSize: 14, lineHeight: 21 },
  policy: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 10, borderTopWidth: StyleSheet.hairlineWidth, borderColor: border },
  recovery: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  link: { color: navy, fontFamily: "ManropeBold", fontSize: 13, lineHeight: 19 },
  field: { gap: 6 },
  label: { color: navy, fontFamily: "ManropeBold", fontSize: 13 },
  input: { minHeight: 50, borderWidth: 1, borderColor: border, borderRadius: 16, paddingHorizontal: 13, color: navy, fontFamily: "Manrope", fontSize: 16 },
  passwordRow: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: border, borderRadius: 16 },
  passwordInput: { flex: 1, minWidth: 0, minHeight: 48, paddingHorizontal: 13, color: navy, fontFamily: "Manrope", fontSize: 16 },
  passwordToggle: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  button: { minHeight: 50, borderRadius: 25, paddingHorizontal: 14, paddingVertical: 10, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: sun },
  buttonText: { fontFamily: "ManropeExtraBold", color: navy, textAlign: "center", fontSize: 14 },
  dangerButton: { backgroundColor: red },
  dangerText: { color: "#fff" },
  confirmationText: { color: red },
  keep: { minHeight: 48, borderRadius: 24, borderWidth: 1, borderColor: border, alignItems: "center", justifyContent: "center" },
  disabled: { opacity: 0.55 },
  error: { fontFamily: "ManropeBold", color: red, fontSize: 13, lineHeight: 19 },
  receiptDetails: { backgroundColor: cream, borderRadius: 14, padding: 12, gap: 6 },
  receipt: { fontFamily: "Manrope", fontSize: 12, lineHeight: 18, color: "#45566A" },
  challengeNote: { fontFamily: "ManropeBold", fontSize: 12, lineHeight: 18, color: "#1B5E3F", marginTop: 4 },
});
