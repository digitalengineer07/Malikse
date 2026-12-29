import "./AccountAuthCard.css";
import React, { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  useWindowDimensions,
  ScrollView,
  Platform,
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
} from "react-native";
import { Redirect, useRouter, useLocalSearchParams } from "@/web/navigation";
import { MaterialIcons } from "@/web/icons";
import { authService, type RegisterResponse } from "../src/services/authService";
import {
  ensureGoogleIdentityScript,
  getEnvGoogleClientId,
  normalizeGoogleClientId,
} from "../src/services/googleIdentity";
import { useAuthStore } from "../src/store/authStore";
import { useLanguageStore } from "../src/store/languageStore";
import AppHeader from "./AppHeader";
import GovernmentDisclaimerCard from "./GovernmentDisclaimerCard";
import WebFooter from "./WebFooter";
import PasswordStrengthIndicator, { evaluatePasswordStrength } from "./PasswordStrengthIndicator";
import { FONT_BODY, FONT_DISPLAY } from "../constants/typography";

interface AccountAuthScreenProps {
  mode: "login" | "register";
}

function GoogleLogo({ size = 18 }: { size?: number }) {
  if (Platform.OS === "web") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" style={{ display: "block" }}>
        <path
          fill="#4285F4"
          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z"
        />
        <path
          fill="#34A853"
          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.34 24 12 24z"
        />
        <path
          fill="#FBBC05"
          d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.15z"
        />
        <path
          fill="#EA4335"
          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.34 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
        />
      </svg>
    );
  }
  return null;
}

function PropertyShortlistTimeline({ label }: { label: (en: string, hi: string) => string }) {
  return (
    <section className="auth-shortlist" aria-labelledby="auth-shortlist-title">
      <h2 id="auth-shortlist-title">{label("From shortlist to inquiry", "पसंद से पूछताछ तक")}</h2>
      <ol>
        {[
          ["favorite-border", label("Save favourites", "पसंदीदा सहेजें")],
          ["compare-arrows", label("Compare properties", "प्रॉपर्टी की तुलना करें")],
          ["chat-bubble-outline", label("Ask about a listing", "लिस्टिंग के बारे में पूछें")],
        ].map(([icon, title]) => (
          <li key={icon}>
            <span aria-hidden="true"><MaterialIcons name={icon} size={18} color="#FCC61C" /></span>
            {title}
          </li>
        ))}
      </ol>
    </section>
  );
}

export default function AccountAuthScreen({ mode }: AccountAuthScreenProps) {
  const router = useRouter();
  const { returnTo } = useLocalSearchParams();
  const destination = typeof returnTo === "string" && returnTo.startsWith("/") && !returnTo.startsWith("//") ? returnTo : "/home";
  const { width } = useWindowDimensions();
  const isDesktop = width >= 900;

  const [activeTab, setActiveTab] = useState<"login" | "register" | "forgot">(mode);
  const isRegister = activeTab === "register";
  const isForgot = activeTab === "forgot";

  const { user, authState, hydrated } = useAuthStore();
  const { language } = useLanguageStore();
  const label = (en: string, hi: string) => (language === "hi" ? hi : en);

  // Form Fields
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [password, setPassword] = useState("");
  const [registerConfirmPassword, setRegisterConfirmPassword] = useState("");
  const [email, setEmail] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showRegisterConfirmPassword, setShowRegisterConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const submitting = useRef(false);

  // Sign In: Client vs Staff portal (+ smart mobile/email identifier & OTP login mode)
  const [loginPortal, setLoginPortal] = useState<"client" | "staff">("client");
  const [loginIdentifier, setLoginIdentifier] = useState("");
  const [loginOtpMode, setLoginOtpMode] = useState(false);
  const [loginOtpStep, setLoginOtpStep] = useState<"request" | "verify">("request");
  const [loginOtp, setLoginOtp] = useState("");
  const [loginOtpChallenge, setLoginOtpChallenge] = useState<{
    challengeId: string;
    channel: "mobile" | "email";
    destination: string;
    expiresAt: number;
    resendAt: number;
    stubCode?: string;
  } | null>(null);

  // Registration: Client vs Agent role selector + Mobile or Email verification method
  const [registerRole, setRegisterRole] = useState<"user" | "agent">("user");
  const [registerMethod, setRegisterMethod] = useState<"mobile" | "email">("mobile");
  const [registrationStep, setRegistrationStep] = useState<"details" | "otp">("details");
  const [challenge, setChallenge] = useState<{
    challengeId: string;
    channel?: "mobile" | "email";
    expiresAt: number;
    resendAt: number;
    stubCode?: string;
  } | null>(null);
  const [otp, setOtp] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // Forgot Password Flow
  const [forgotStep, setForgotStep] = useState<"request" | "verify">("request");
  const [forgotMethod, setForgotMethod] = useState<"mobile" | "email">("mobile");
  const [forgotMobile, setForgotMobile] = useState("");
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotOtp, setForgotOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [forgotChallenge, setForgotChallenge] = useState<{
    challengeId: string;
    expiresAt: number;
    resendAt: number;
    destination?: string;
    stubCode?: string;
  } | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!successMessage) return;
    const timer = setTimeout(() => setSuccessMessage(""), 6000);
    return () => clearTimeout(timer);
  }, [successMessage]);

  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(""), 8000);
    return () => clearTimeout(timer);
  }, [error]);

  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const open = Boolean(successMessage || error);
    document.body.classList.toggle("malikse-toast-open", open);
    return () => {
      document.body.classList.remove("malikse-toast-open");
    };
  }, [successMessage, error]);

  const expireSecondsLeft = challenge ? Math.max(0, Math.ceil((challenge.expiresAt - now) / 1000)) : 0;
  const resendSecondsLeft = challenge ? Math.max(0, Math.ceil((challenge.resendAt - now) / 1000)) : 0;

  const forgotExpireSecondsLeft = forgotChallenge
    ? Math.max(0, Math.ceil((forgotChallenge.expiresAt - now) / 1000))
    : 0;
  const forgotResendSecondsLeft = forgotChallenge
    ? Math.max(0, Math.ceil((forgotChallenge.resendAt - now) / 1000))
    : 0;
  const loginOtpExpireSecondsLeft = loginOtpChallenge
    ? Math.max(0, Math.ceil((loginOtpChallenge.expiresAt - now) / 1000))
    : 0;
  const loginOtpResendSecondsLeft = loginOtpChallenge
    ? Math.max(0, Math.ceil((loginOtpChallenge.resendAt - now) / 1000))
    : 0;

  const [keepMeSignedIn, setKeepMeSignedIn] = useState(true);
  const [showGoogleSetupModal, setShowGoogleSetupModal] = useState(false);
  const [googleClientId, setGoogleClientId] = useState<string>(() => getEnvGoogleClientId() || "");
  const [googleReady, setGoogleReady] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);
  const credentialHandlerRef = useRef<(response: any) => Promise<void>>(async () => {});

  useEffect(() => {
    credentialHandlerRef.current = async (response: any) => {
      if (!response?.credential) return;
      setError("");
      setLoading(true);
      try {
        await authService.loginWithGoogle(
          response.credential,
          isRegister ? termsAccepted : undefined,
          isRegister ? "register" : "login",
          isRegister ? registerRole : undefined
        );
        router.replace(destination as any);
      } catch (err: any) {
        setError(
          err?.response?.data?.message ||
            err?.message ||
            label("Google sign in failed.", "गूगल साइन इन विफल रहा।")
        );
      } finally {
        setLoading(false);
      }
    };
  });

  useEffect(() => {
    if (Platform.OS !== "web" || googleClientId) return;
    let cancelled = false;
    authService
      .getGoogleConfig()
      .then((cfg) => {
        if (cancelled) return;
        const resolved = normalizeGoogleClientId(cfg?.clientId);
        if (resolved) setGoogleClientId(resolved);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [googleClientId]);

  useEffect(() => {
    if (Platform.OS !== "web" || isForgot) {
      setGoogleReady(false);
      return;
    }
    const cleanId = normalizeGoogleClientId(googleClientId);
    const host = googleBtnRef.current;
    if (!cleanId || !host) {
      setGoogleReady(false);
      return;
    }

    let cancelled = false;
    ensureGoogleIdentityScript()
      .then((accountsId) => {
        if (cancelled || !googleBtnRef.current) return;
        accountsId.initialize({
          client_id: cleanId,
          callback: (response: any) => {
            void credentialHandlerRef.current(response);
          },
          use_fedcm_for_prompt: true,
        });
        const containerWidth = googleBtnRef.current.parentElement?.clientWidth || 320;
        const buttonWidth = Math.max(220, Math.min(360, Math.floor(containerWidth)));
        googleBtnRef.current.innerHTML = "";
        accountsId.renderButton(googleBtnRef.current, {
          type: "standard",
          theme: "outline",
          size: "large",
          text: isRegister ? "signup_with" : "continue_with",
          shape: "pill",
          logo_alignment: "center",
          width: buttonWidth,
        });
        if (googleBtnRef.current.childElementCount > 0) {
          setGoogleReady(true);
        }
      })
      .catch(() => {
        if (!cancelled) setGoogleReady(false);
      });

    return () => {
      cancelled = true;
    };
  }, [googleClientId, isForgot, isRegister, width]);

  const handleGoogleSignIn = async () => {
    setError("");

    // Google OAuth strictly forbids numeric IP origins (127.0.0.1). Normalize to localhost
    if (typeof window !== "undefined" && (window.location.hostname === "127.0.0.1" || window.location.hostname === "0.0.0.0")) {
      window.location.href = window.location.href.replace(`://${window.location.hostname}:`, "://localhost:");
      return;
    }

    setGoogleBusy(true);
    try {
      let resolvedId = normalizeGoogleClientId(googleClientId) || getEnvGoogleClientId();
      if (!resolvedId) {
        const cfg = await authService.getGoogleConfig().catch(() => null);
        resolvedId = normalizeGoogleClientId(cfg?.clientId);
        if (resolvedId) setGoogleClientId(resolvedId);
      }

      if (!resolvedId) {
        setShowGoogleSetupModal(true);
        return;
      }

      const accountsId = await ensureGoogleIdentityScript();
      accountsId.initialize({
        client_id: resolvedId,
        callback: (response: any) => {
          void credentialHandlerRef.current(response);
        },
        use_fedcm_for_prompt: true,
      });

      if (googleBtnRef.current) {
        const containerWidth = googleBtnRef.current.parentElement?.clientWidth || 320;
        const buttonWidth = Math.max(220, Math.min(360, Math.floor(containerWidth)));
        googleBtnRef.current.innerHTML = "";
        accountsId.renderButton(googleBtnRef.current, {
          type: "standard",
          theme: "outline",
          size: "large",
          text: isRegister ? "signup_with" : "continue_with",
          shape: "pill",
          logo_alignment: "center",
          width: buttonWidth,
        });
        if (googleBtnRef.current.childElementCount > 0) {
          setGoogleReady(true);
        }
      }

      accountsId.prompt((moment: any) => {
        if (moment?.isNotDisplayed?.() || moment?.isSkippedMoment?.()) {
          setError(
            label(
              "Use the 'Continue with Google' button below to pick your Google account.",
              "अपना Google खाता चुनने के लिए नीचे 'Continue with Google' बटन दबाएं।"
            )
          );
        }
      });
    } catch (e: any) {
      setError(
        e?.message ||
          label(
            "Google Sign-In could not load in this browser. Allow accounts.google.com or disable ad-blockers and refresh.",
            "ब्राउज़र में Google साइन-इन लोड नहीं हो सका। accounts.google.com को अनुमति दें और पेज रीफ़्रेश करें।"
          )
      );
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleTabSwitch = (tab: "login" | "register" | "forgot") => {
    setActiveTab(tab);
    setError("");
    setSuccessMessage("");
    setShowPassword(false);
    setShowRegisterConfirmPassword(false);
    setRegisterConfirmPassword("");
    setShowNewPassword(false);
    setShowConfirmPassword(false);
    setRegistrationStep("details");
    setChallenge(null);
    setTermsAccepted(false);
    setOtp("");
    setLoginOtpMode(false);
    setLoginOtpStep("request");
    setLoginOtp("");
    setLoginOtpChallenge(null);

    if (tab === "register" && loginIdentifier.includes("@") && !email.trim()) {
      setEmail(loginIdentifier.trim());
      setRegisterMethod("email");
    } else if (tab === "login" && registerMethod === "email" && email.trim() && !loginIdentifier.trim()) {
      setLoginIdentifier(email.trim());
    }

    if (tab !== "forgot") {
      setForgotStep("request");
      setForgotChallenge(null);
      setForgotOtp("");
      setNewPassword("");
      setConfirmPassword("");
    }
  };

  const handleResendOtp = async () => {
    if (loading || resendSecondsLeft > 0) return;
    setError("");
    setLoading(true);
    try {
      const cleanMobile = mobile.trim().replace(/\D/g, "");
      const cleanEmail = email.trim().toLowerCase();
      if (!challenge) return;
      const res = await authService.resendRegistration(challenge.challengeId);
      const currentTime = Date.now();
      setChallenge({
        challengeId: res.challengeId,
        channel: res.channel || registerMethod,
        expiresAt: currentTime + (res.expiresInSeconds || 120) * 1000,
        resendAt: currentTime + (res.resendAfterSeconds || 60) * 1000,
        stubCode: res.stubCode,
      });
    } catch (cause: any) {
      setError(
        cause?.response?.data?.message ||
          label("Unable to resend OTP. Please try again.", "OTP फिर से नहीं भेजा जा सका। कृपया पुनः प्रयास करें।")
      );
    } finally {
      setLoading(false);
    }
  };

  const handleResendForgotOtp = async () => {
    if (loading || forgotResendSecondsLeft > 0 || !forgotChallenge) return;
    setError("");
    setLoading(true);
    try {
      const res = await authService.resendPasswordReset(forgotChallenge.challengeId);
      const currentTime = Date.now();
      setForgotChallenge({
        challengeId: res.challengeId,
        expiresAt: currentTime + (res.expiresInSeconds || 120) * 1000,
        resendAt: currentTime + (res.resendAfterSeconds || 60) * 1000,
        destination: res.destination || forgotChallenge.destination,
        stubCode: res.stubCode,
      });
      setSuccessMessage(
        label(
          "A new verification OTP has been sent.",
          "एक नया सत्यापन OTP भेज दिया गया है।"
        )
      );
    } catch (cause: any) {
      setError(
        cause?.response?.data?.message ||
          label("Unable to resend OTP. Please try again.", "OTP फिर से नहीं भेजा जा सका। कृपया पुनः प्रयास करें।")
      );
    } finally {
      setLoading(false);
    }
  };

  const handleResendLoginOtp = async () => {
    if (loading || loginOtpResendSecondsLeft > 0 || !loginOtpChallenge) return;
    setError("");
    setLoading(true);
    try {
      const res = await authService.resendLoginOtp(loginOtpChallenge.challengeId);
      const currentTime = Date.now();
      setLoginOtpChallenge({
        challengeId: res.challengeId,
        channel: res.channel || loginOtpChallenge.channel,
        destination: res.destination || loginOtpChallenge.destination,
        expiresAt: currentTime + (res.expiresInSeconds || 120) * 1000,
        resendAt: currentTime + (res.resendAfterSeconds || 60) * 1000,
        stubCode: res.stubCode,
      });
      setSuccessMessage(
        label(
          `A new sign-in OTP has been sent to ${res.destination || loginOtpChallenge.destination}.`,
          `एक नया साइन इन OTP ${res.destination || loginOtpChallenge.destination} पर भेजा गया है।`
        )
      );
    } catch (cause: any) {
      setError(
        cause?.response?.data?.message ||
          label("Unable to resend OTP. Please try again.", "OTP फिर से नहीं भेजा जा सका। कृपया पुनः प्रयास करें।")
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async () => {
    if (submitting.current) return;
    setError("");
    setSuccessMessage("");

    if (isForgot) {
      if (forgotStep === "request") {
        let identifier = "";
        if (forgotMethod === "mobile") {
          const cleanMobile = forgotMobile.trim().replace(/\D/g, "");
          if (!/^[0-9]{10}$/.test(cleanMobile)) {
            setError(
              label(
                "Please enter a valid 10-digit registered mobile number.",
                "कृपया सही 10 अंकों का पंजीकृत मोबाइल नंबर दर्ज करें।"
              )
            );
            return;
          }
          identifier = cleanMobile;
        } else {
          if (!forgotEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(forgotEmail.trim())) {
            setError(
              label(
                "Please enter a valid registered email address.",
                "कृपया सही पंजीकृत ईमेल पता दर्ज करें।"
              )
            );
            return;
          }
          identifier = forgotEmail.trim().toLowerCase();
        }

        submitting.current = true;
        setLoading(true);
        try {
          const res = await authService.requestPasswordReset(identifier);
          const currentTime = Date.now();
          setForgotChallenge({
            challengeId: res.challengeId,
            expiresAt: currentTime + (res.expiresInSeconds || 120) * 1000,
            resendAt: currentTime + (res.resendAfterSeconds || 60) * 1000,
            destination: res.destination,
            stubCode: res.stubCode,
          });
          setForgotStep("verify");
          setSuccessMessage(
            label(
              `Verification code sent to ${res.destination || "your mobile/email"}.`,
              `सत्यापन कोड ${res.destination || "आपके मोबाइल/ईमेल"} पर भेजा गया है।`
            )
          );
        } catch (cause: any) {
          setError(
            cause?.response?.data?.message ||
              label(
                "Unable to send password reset code. Please check your credentials.",
                "पासवर्ड रीसेट कोड नहीं भेजा जा सका। कृपया अपना विवरण जांचें।"
              )
          );
        } finally {
          submitting.current = false;
          setLoading(false);
        }
        return;
      }

      // forgotStep === "verify"
      const cleanForgotOtp = forgotOtp.replace(/\D/g, "").slice(0, 6);
      if (cleanForgotOtp.length !== 6) {
        setError(
          label(
            "Please enter the 6-digit OTP sent to your registered mobile/email.",
            "कृपया अपने पंजीकृत मोबाइल/ईमेल पर भेजा गया 6 अंकों का OTP दर्ज करें।"
          )
        );
        return;
      }

      if (newPassword.length < 6) {
        setError(
          label(
            "New password must be at least 6 characters long.",
            "नया पासवर्ड कम से कम 6 अक्षरों का होना चाहिए।"
          )
        );
        return;
      }

      const resetStrength = evaluatePasswordStrength(newPassword, {
        mobile: forgotMobile || forgotChallenge?.destination,
        email: forgotEmail,
      });
      if (resetStrength.isTrivial) {
        setError(
          resetStrength.warningEn
            ? label(resetStrength.warningEn, resetStrength.warningHi || "")
            : label("Password is too simple. Avoid common words or phone numbers.", "पासवर्ड बहुत सरल है। सामान्य शब्दों या फ़ोन नंबर से बचें।")
        );
        return;
      }

      if (newPassword !== confirmPassword) {
        setError(
          label(
            "Passwords do not match. Please re-enter.",
            "पासवर्ड मेल नहीं खाते। कृपया पुनः दर्ज करें।"
          )
        );
        return;
      }

      if (!forgotChallenge) {
        setError(
          label(
            "Password reset session expired. Please request a new code.",
            "पासवर्ड रीसेट सत्र समाप्त हो गया। कृपया नया कोड मांगें।"
          )
        );
        setForgotStep("request");
        return;
      }

      submitting.current = true;
      setLoading(true);

      try {
        await authService.resetPassword(forgotChallenge.challengeId, cleanForgotOtp, newPassword);
        setSuccessMessage(
          label(
            "Password reset successfully! Signing you in...",
            "पासवर्ड सफलतापूर्वक रीसेट हो गया! साइन इन किया जा रहा है..."
          )
        );
        setTimeout(() => {
          router.replace(destination as any);
        }, 1200);
      } catch (cause: any) {
        const serverMsg =
          cause?.response?.data?.message ||
          cause?.response?.data?.error ||
          (typeof cause?.response?.data === "string" ? cause.response.data : "") ||
          cause?.message;
        setError(
          serverMsg ||
            label(
              "Password reset failed. Please check the OTP and try again.",
              "पासवर्ड रीसेट विफल रहा। कृपया OTP जांचें और पुनः प्रयास करें।"
            )
        );
      } finally {
        submitting.current = false;
        setLoading(false);
      }
      return;
    }

    if (isRegister) {
      if (registrationStep === "details") {
        if (name.trim().length < 2) {
          setError(
            label(
              "Please enter your full name (at least 2 characters).",
              "कृपया अपना पूरा नाम दर्ज करें (कम से कम 2 अक्षर)।"
            )
          );
          return;
        }

        const cleanMobile = mobile.trim().replace(/\D/g, "");
        const cleanEmail = email.trim().toLowerCase();

        if (registerMethod === "mobile") {
          if (!/^[0-9]{10}$/.test(cleanMobile)) {
            setError(
              label(
                "Please enter a valid 10-digit mobile number.",
                "कृपया सही 10 अंकों का मोबाइल नंबर दर्ज करें।"
              )
            );
            return;
          }

          if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            setError(
              label(
                "Please enter a valid email address or leave it blank.",
                "कृपया सही ईमेल पता दर्ज करें या इसे खाली छोड़ दें।"
              )
            );
            return;
          }
        } else {
          // registerMethod === "email"
          if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            setError(
              label(
                "Please enter a valid email address.",
                "कृपया सही ईमेल पता दर्ज करें।"
              )
            );
            return;
          }

          if (cleanMobile && !/^[0-9]{10}$/.test(cleanMobile)) {
            setError(
              label(
                "Please enter a valid 10-digit mobile number or leave it blank.",
                "कृपया सही 10 अंकों का मोबाइल नंबर दर्ज करें या इसे खाली छोड़ दें।"
              )
            );
            return;
          }
        }

        if (password.length < 6) {
          setError(
            label(
              "Password must be at least 6 characters long.",
              "पासवर्ड कम से कम 6 अक्षरों का होना चाहिए।"
            )
          );
          return;
        }

        if (registerConfirmPassword !== password) {
          setError(
            label(
              "Passwords do not match. Please enter the exact same password in both fields.",
              "पासवर्ड मेल नहीं खाते। कृपया दोनों जगह बिल्कुल एक जैसा पासवर्ड दर्ज करें।"
            )
          );
          return;
        }

        const regStrength = evaluatePasswordStrength(password, { name, mobile: cleanMobile, email: cleanEmail });
        if (regStrength.isTrivial) {
          setError(
            regStrength.warningEn
              ? label(regStrength.warningEn, regStrength.warningHi || "")
              : label("Password is too simple. Avoid common words or phone numbers.", "पासवर्ड बहुत सरल है। सामान्य शब्दों या फ़ोन नंबर से बचें।")
          );
          return;
        }

        if (!termsAccepted) {
          setError(
            label(
              "Please accept MalikSe's Terms & Conditions and Privacy Policy to continue.",
              "आगे बढ़ने के लिए कृपया नियम एवं शर्तें और प्राइवेसी पॉलिसी स्वीकार करें।"
            )
          );
          return;
        }

        submitting.current = true;
        setLoading(true);

        try {
          const res = await authService.register({
            name: name.trim(),
            mobile: cleanMobile || undefined,
            email: cleanEmail || undefined,
            password,
            method: registerMethod,
            role: registerRole,
            termsAccepted,
          });
          if (res.testOnly || !res.challengeId) {
            setError(
              res.message ||
                label(
                  "Unable to initiate verification challenge. Please check server settings.",
                  "सत्यापन सत्र शुरू नहीं किया जा सका। कृपया सर्वर सेटिंग्स जांचें।"
                )
            );
            return;
          }
          const currentTime = Date.now();
          setChallenge({
            challengeId: res.challengeId,
            channel: res.channel || registerMethod,
            expiresAt: currentTime + (res.expiresInSeconds || 120) * 1000,
            resendAt: currentTime + (res.resendAfterSeconds || 60) * 1000,
            stubCode: res.stubCode,
          });
          setRegistrationStep("otp");
        } catch (cause: any) {
          const serverMsg = cause?.response?.data?.message;
          setError(
            serverMsg ||
              label(
                "Unable to send verification code. Please check your credentials.",
                "सत्यापन कोड नहीं भेजा जा सका। कृपया विवरण जांचें।"
              )
          );
        } finally {
          submitting.current = false;
          setLoading(false);
        }
        return;
      }

      // Registration Step: OTP
      const cleanOtp = otp.replace(/\D/g, "").slice(0, 6);
      if (cleanOtp.length !== 6) {
        setError(
          label(
            registerMethod === "email"
              ? "Please enter the 6-digit OTP sent to your email."
              : "Please enter the 6-digit OTP sent to your mobile.",
            registerMethod === "email"
              ? "कृपया अपने ईमेल पर भेजा गया 6 अंकों का OTP दर्ज करें।"
              : "कृपया अपने मोबाइल पर भेजा गया 6 अंकों का OTP दर्ज करें।"
          )
        );
        return;
      }

      if (!challenge) {
        setError(
          label(
            "Verification session expired. Please request a new code.",
            "सत्यापन सत्र समाप्त हो गया। कृपया नया कोड मांगें।"
          )
        );
        setRegistrationStep("details");
        return;
      }

      submitting.current = true;
      setLoading(true);

      try {
        const cleanMobile = mobile.trim().replace(/\D/g, "").slice(0, 10);
        const cleanEmail = email.trim().toLowerCase();
        const channel = challenge.channel || registerMethod;
        const identifier = (channel === "email" && cleanEmail) ? cleanEmail : cleanMobile;
        await authService.verifyRegistration(identifier, challenge.challengeId, cleanOtp);
        router.replace(destination as any);
      } catch (cause: any) {
        const serverMsg =
          cause?.response?.data?.message ||
          cause?.response?.data?.error ||
          (typeof cause?.response?.data === "string" ? cause.response.data : "") ||
          cause?.message;
        setError(
          serverMsg ||
            label(
              "Incorrect OTP or verification failed. Please try again.",
              "गलत OTP या सत्यापन विफल रहा। कृपया पुनः प्रयास करें।"
            )
        );
      } finally {
        submitting.current = false;
        setLoading(false);
      }
      return;
    }

    // Sign In (Login) Flow — single smart identifier (10-digit mobile OR email) + strict portal
    const rawLogin = loginIdentifier.trim();
    const cleanLoginMobile = rawLogin.replace(/\D/g, "");
    const isLoginEmail = rawLogin.includes("@") && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawLogin.toLowerCase());
    const isLoginMobile = !rawLogin.includes("@") && /^[0-9]{10}$/.test(cleanLoginMobile);
    if (!isLoginEmail && !isLoginMobile) {
      setError(
        label(
          "Please enter a valid 10-digit mobile number or email address.",
          "कृपया सही 10 अंकों का मोबाइल नंबर या ईमेल पता दर्ज करें।"
        )
      );
      return;
    }
    const identifier = isLoginEmail ? rawLogin.toLowerCase() : cleanLoginMobile;

    // Sign In with OTP (registered & verified accounts only)
    if (loginOtpMode) {
      if (loginOtpStep === "request") {
        submitting.current = true;
        setLoading(true);
        try {
          const res = await authService.requestLoginOtp(identifier, loginPortal);
          const currentTime = Date.now();
          setLoginOtpChallenge({
            challengeId: res.challengeId,
            channel: res.channel || (isLoginEmail ? "email" : "mobile"),
            destination: res.destination || identifier,
            expiresAt: currentTime + (res.expiresInSeconds || 120) * 1000,
            resendAt: currentTime + (res.resendAfterSeconds || 60) * 1000,
            stubCode: res.stubCode,
          });
          setLoginOtp("");
          setLoginOtpStep("verify");
          setSuccessMessage(
            label(
              `Sign-in OTP sent to ${res.destination || identifier}.`,
              `साइन इन OTP ${res.destination || identifier} पर भेजा गया है।`
            )
          );
        } catch (cause: any) {
          setError(
            cause?.response?.data?.message ||
              label(
                "Unable to send sign-in OTP. Please check your details or use your password.",
                "साइन इन OTP नहीं भेजा जा सका। कृपया अपना विवरण जांचें या पासवर्ड से साइन इन करें।"
              )
          );
        } finally {
          submitting.current = false;
          setLoading(false);
        }
        return;
      }

      // loginOtpStep === "verify"
      const cleanLoginOtp = loginOtp.replace(/\D/g, "").slice(0, 6);
      if (!loginOtpChallenge || cleanLoginOtp.length !== 6) {
        setError(
          label(
            "Please enter the 6-digit OTP sent to your registered mobile/email.",
            "कृपया अपने पंजीकृत मोबाइल/ईमेल पर भेजा गया 6 अंकों का OTP दर्ज करें।"
          )
        );
        return;
      }
      submitting.current = true;
      setLoading(true);
      try {
        await authService.verifyLoginOtp(loginOtpChallenge.challengeId, cleanLoginOtp, loginPortal);
        router.replace(destination as any);
      } catch (cause: any) {
        setError(
          cause?.response?.data?.message ||
            label(
              "Incorrect OTP or verification failed. Please try again.",
              "गलत OTP या सत्यापन विफल रहा। कृपया पुनः प्रयास करें।"
            )
        );
      } finally {
        submitting.current = false;
        setLoading(false);
      }
      return;
    }

    if (password.length < 6) {
      setError(
        label(
          "Password must be at least 6 characters long.",
          "पासवर्ड कम से कम 6 अक्षरों का होना चाहिए।"
        )
      );
      return;
    }

    submitting.current = true;
    setLoading(true);

    try {
      await authService.login(identifier, password, loginPortal);
      router.replace(destination as any);
    } catch (cause: any) {
      const serverMsg = cause?.response?.data?.message;
      setError(
        serverMsg ||
          label(
            "Invalid credentials. Please check your details and password.",
            "अमान्य विवरण। कृपया अपना मोबाइल/ईमेल और पासवर्ड जांचें।"
          )
      );
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  if (!hydrated) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#14263E" />
      </View>
    );
  }

  if (authState === "AUTHENTICATED" && user) {
    return <Redirect href={destination as any} />;
  }

  return (
    <View style={styles.screen}>
      {/* Universal Website Header matching Home and Explore */}
      <AppHeader showBack={false} />

      <KeyboardAvoidingView
        style={styles.keyboardScreen}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          testID="marketplace-page-scroll"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={true}
        >
          {/* Home-matched Deep Navy Hero Band with Sun Gold & Capsule Accents */}
          <View style={styles.heroBand}>
            <View style={styles.heroSunOrb} pointerEvents="none" />
            <View style={styles.heroCapsule} pointerEvents="none" />
            {!isDesktop && (
              <View style={styles.mobileHeroCopy}>
                <View style={styles.mobileHeroPill}>
                  <MaterialIcons name="verified-user" size={13} color="#FCC61C" />
                  <Text style={styles.mobileHeroPillText}>
                    {isForgot
                      ? label("SECURE ACCOUNT RECOVERY", "सुरक्षित खाता पुनर्प्राप्ति")
                      : label("PRIVATE PROPERTY MARKETPLACE", "निजी प्रॉपर्टी बाज़ार")}
                  </Text>
                </View>
                <Text style={styles.mobileHeroTitle}>
                  {isForgot
                    ? label("Restore your access.", "अपना खाता पुनः प्राप्त करें।")
                    : isRegister
                    ? label("Join MalikSe direct.", "MalikSe से सीधे जुड़ें।")
                    : label("Welcome back home.", "वापस स्वागत है।")}
                </Text>
              </View>
            )}
          </View>

          {/* Main Website Container floating over Navy Hero Band */}
          <View
            style={[
              styles.content,
              isDesktop ? styles.contentDesktopOverlap : [styles.contentMobileOverlap, styles.contentMobile],
            ]}
          >
            {/* Main Dual-Pane Auth Card */}
            <View style={[styles.authCardWrapper, !isDesktop && { marginBottom: 14 }]}>
              <View style={[styles.authCard, isDesktop ? styles.authCardDesktop : styles.authCardMobile]}>
                {/* Left Showcase & Trust Pane (Desktop Only) */}
                {isDesktop && (
                  <View style={styles.leftPane}>
                    <View style={styles.leftPaneOverlay} />
                    <View style={styles.leftPaneSunOrb} pointerEvents="none" />
                    <View style={styles.leftPaneCapsule} pointerEvents="none" />

                    {isForgot ? (
                      /* ========================================================================= */
                      /* 1. FORGOT PASSWORD LEFT PANE (Home Hero Navy + Sun Gold Aesthetic)        */
                      /* ========================================================================= */
                      <View style={styles.leftPaneContent}>
                        <View>
                          <View style={styles.leftBadge}>
                            <View style={styles.livePulseDot} />
                            <MaterialIcons name="security" size={13} color="#FCC61C" />
                            <Text style={styles.leftBadgeText}>
                              {label("ACCOUNT RECOVERY · SECURE ACCESS", "खाता पुनर्प्राप्ति · सुरक्षित पहुंच")}
                            </Text>
                          </View>

                          <Text style={styles.leftHeading}>
                            {label("Restore your\n", "अपना खाता\n")}
                            <Text style={styles.leftHeadingAccent}>
                              {label("account access.", "सुरक्षित पुनः प्राप्त करें।")}
                            </Text>
                          </Text>

                          <Text style={styles.leftSubtext}>
                            {label(
                              "We'll verify your registered mobile number or email and send a one-time security code to reset your password safely.",
                              "हम आपके पंजीकृत मोबाइल या ईमेल का सत्यापन करेंगे और पासवर्ड सुरक्षित बदलने के लिए एक बार का कोड भेजेंगे।"
                            )}
                          </Text>

                          {/* Quick Recovery Checkpoints Card */}
                          <View style={styles.loginMetricsCard}>
                            <View style={styles.recoveryMetricItem}>
                              <MaterialIcons name="verified-user" size={20} color="#FCC61C" />
                              <View style={styles.loginMetricTextBox}>
                                <Text style={styles.recoveryMetricValue}>
                                  {label("Encrypted OTP", "सुरक्षित OTP")}
                                </Text>
                                <Text style={styles.loginMetricLabel}>
                                  {label("Sent to device", "पंजीकृत फोन/ईमेल पर")}
                                </Text>
                              </View>
                            </View>

                            <View style={styles.loginMetricDivider} />

                            <View style={styles.recoveryMetricItem}>
                              <MaterialIcons name="lock-reset" size={20} color="#FCC61C" />
                              <View style={styles.loginMetricTextBox}>
                                <Text style={styles.recoveryMetricValue}>
                                  {label("Instant Reset", "तुरंत पासवर्ड बदलाव")}
                                </Text>
                                <Text style={styles.loginMetricLabel}>
                                  {label("No wait times", "बिना प्रतीक्षा के")}
                                </Text>
                              </View>
                            </View>
                          </View>

                          {/* 2 Focused Highlights */}
                          <View style={styles.pillarsList}>
                            <View style={styles.pillarCard}>
                              <View style={styles.pillarIconBox}>
                                <MaterialIcons name="shield" size={18} color="#14263E" />
                              </View>
                              <View style={styles.pillarTextBox}>
                                <Text style={styles.pillarTitle}>
                                  {label("Identity Protection", "पहचान सुरक्षा")}
                                </Text>
                                <Text style={styles.pillarDesc}>
                                  {label("Your saved listings, offers and documents stay secure", "आपकी संपत्तियां व दस्तावेज़ पूरी तरह सुरक्षित रहते हैं")}
                                </Text>
                              </View>
                            </View>

                            <View style={styles.pillarCard}>
                              <View style={styles.pillarIconBox}>
                                <MaterialIcons name="headset-mic" size={18} color="#14263E" />
                              </View>
                              <View style={styles.pillarTextBox}>
                                <Text style={styles.pillarTitle}>
                                  {label("Need Help?", "सहायता चाहिए?")}
                                </Text>
                                <Text style={styles.pillarDesc}>
                                  {label("Contact support@malikse.com for manual recovery assistance", "मैन्युअल सहायता हेतु support@malikse.com पर संपर्क करें")}
                                </Text>
                              </View>
                            </View>
                          </View>
                        </View>

                        <View style={styles.leftTrustFooter}>
                          <View style={styles.compactTrustRow}>
                            <MaterialIcons name="verified" size={16} color="#FCC61C" />
                            <Text style={styles.compactTrustText}>
                              {label("Bihar Verified Property Platform · Encrypted HTTPS", "बिहार सत्यापित प्रॉपर्टी प्लेटफ़ॉर्म · सुरक्षित HTTPS")}
                            </Text>
                          </View>
                        </View>
                      </View>
                    ) : !isRegister ? (
                      /* ========================================================================= */
                      /* 2. LOGIN PAGE LEFT PANE (Home Hero Navy + Sun Gold Aesthetic)             */
                      /* ========================================================================= */
                      <View style={styles.leftPaneContent}>
                        <View>
                          {/* Live Returning Member Beacon */}
                          <View style={styles.leftBadge}>
                            <View style={styles.livePulseDot} />
                            <MaterialIcons name="verified-user" size={13} color="#FCC61C" />
                            <Text style={styles.leftBadgeText}>
                              {label("SECURE MEMBER ACCESS · BIHAR", "सुरक्षित सदस्य पोर्टल · बिहार")}
                            </Text>
                          </View>

                          {/* Welcome Back Headline */}
                          <Text style={styles.leftHeading}>
                            {label("Welcome back to\n", "अपने सत्यापित पोर्टल पर\n")}
                            <Text style={styles.leftHeadingAccent}>
                              {label("your verified spaces.", "वापस स्वागत है।")}
                            </Text>
                          </Text>

                          <Text style={styles.leftSubtext}>
                            {label(
                              "See your saved plots, track listing updates and chat with your assigned advisor.",
                              "अपने सहेजे गए प्लॉट देखें, लिस्टिंग के अपडेट पाएँ और अपने नियुक्त सलाहकार से बात करें।"
                            )}
                          </Text>

                          {/* Compact Member Metrics Snapshot Card */}
                          <View style={styles.loginMetricsCard}>
                            <View style={styles.loginMetricItem}>
                              <Text style={styles.loginMetricValue}>2</Text>
                              <Text style={styles.loginMetricLabel}>
                                {label("Languages", "भाषाएँ")}
                              </Text>
                            </View>

                            <View style={styles.loginMetricDivider} />

                            <View style={styles.loginMetricItem}>
                              <Text style={styles.loginMetricValue}>38/38</Text>
                              <Text style={styles.loginMetricLabel}>
                                {label("Districts Covered", "जिले सम्मिलित")}
                              </Text>
                            </View>

                            <View style={styles.loginMetricDivider} />

                            <View style={styles.loginMetricItem}>
                              <Text style={styles.loginMetricValue}>Reviewed</Text>
                              <Text style={styles.loginMetricLabel}>
                                {label("Platform Listings", "समीक्षित लिस्टिंग")}
                              </Text>
                            </View>
                          </View>

                          {/* 2 Focused Benefit Cards matching Why MalikSe grid */}
                          <View style={styles.pillarsList}>
                            <View style={styles.pillarCard}>
                              <View style={styles.pillarIconBox}>
                                <MaterialIcons name="account-balance" size={18} color="#14263E" />
                              </View>
                              <View style={styles.pillarTextBox}>
                                <Text style={styles.pillarTitle}>
                                  {label("Document Review Reports", "दस्तावेज़ जांच रिपोर्ट")}
                                </Text>
                                <Text style={styles.pillarDesc}>
                                  {label("Review owner-submitted Khatiyan & LPC records", "मालिक द्वारा जमा खतियान व एलपीसी दस्तावेज़ देखें")}
                                </Text>
                              </View>
                            </View>

                            <View style={styles.pillarCard}>
                              <View style={styles.pillarIconBox}>
                                <MaterialIcons name="handshake" size={18} color="#14263E" />
                              </View>
                              <View style={styles.pillarTextBox}>
                                <Text style={styles.pillarTitle}>
                                  {label("Assigned Property Team", "नियुक्त संपत्ति टीम")}
                                </Text>
                                <Text style={styles.pillarDesc}>
                                  {label("Continue your conversation with the assigned team", "नियुक्त टीम से बातचीत जारी रखें")}
                                </Text>
                              </View>
                            </View>
                          </View>
                        </View>

                        <PropertyShortlistTimeline label={label} />

                        {/* Bottom Security Assurance Strip */}
                        <View style={styles.leftTrustFooter}>
                          <View style={styles.compactTrustRow}>
                            <MaterialIcons name="lock" size={15} color="#FCC61C" />
                            <Text style={styles.compactTrustText}>
                              {label(
                                "Encrypted HTTPS session · Private member access",
                                "सुरक्षित HTTPS सत्र · निजी सदस्य पहुंच"
                              )}
                            </Text>
                          </View>
                        </View>
                      </View>
                    ) : (
                      /* ========================================================================= */
                      /* 3. CREATE ACCOUNT LEFT PANE (Home Hero Navy + Sun Gold Aesthetic)         */
                      /* ========================================================================= */
                      <View style={styles.leftPaneContent}>
                        <View>
                          {/* Live Trust Beacon */}
                          <View style={styles.leftBadge}>
                            <View style={styles.livePulseDot} />
                            <MaterialIcons name="verified-user" size={13} color="#FCC61C" />
                            <Text style={styles.leftBadgeText}>
                              {label("DIRECT OWNER PLATFORM · FREE BROWSING", "सीधे मालिक से सौदा · मुफ़्त ब्राउज़िंग")}
                            </Text>
                          </View>

                          {/* Dynamic Headline */}
                          <Text style={styles.leftHeading}>
                            {label("Find a home.\nPlan a visit.\n", "घर खोजें।\nविज़िट तय करें।\n")}
                            <Text style={styles.leftHeadingAccent}>
                              {label("Start your journey.", "सफर शुरू करें।")}
                            </Text>
                          </Text>

                          <Text style={styles.leftSubtext}>
                            {label(
                              "Browse owner listings across Bihar and ask the assigned MalikSe team about a property.",
                              "बिहार में मालिकों की लिस्टिंग देखें और प्रॉपर्टी के बारे में नियुक्त MalikSe टीम से पूछें।"
                            )}
                          </Text>

                          {/* Interactive Live Verification Demarcation Card */}
                          <View style={styles.liveAuditCard}>
                            <View style={styles.auditCardHeader}>
                              <View style={styles.auditPropertyInfo}>
                                <MaterialIcons name="place" size={15} color="#FCC61C" />
                                <Text style={styles.auditPropertyTitle}>
                                  {label("Danapur - Khagaul, Patna", "दानापुर - खगौल, पटना")}
                                </Text>
                              </View>
                              <View style={styles.auditStatusBadge}>
                                <MaterialIcons name="check-circle" size={12} color="#0B8A3E" />
                                <Text style={styles.auditStatusText}>
                                  {label("Sample review", "समीक्षा का उदाहरण")}
                                </Text>
                              </View>
                            </View>

                            <View style={styles.auditChecksList}>
                              <View style={styles.auditCheckRow}>
                                <View style={styles.auditCheckIconWrap}>
                                  <MaterialIcons name="done" size={12} color="#6EE7B7" />
                                </View>
                                <Text style={styles.auditCheckText}>
                                  {label("Staff may review documents supplied by the seller", "टीम विक्रेता के दिए दस्तावेज़ों की समीक्षा कर सकती है")}
                                </Text>
                              </View>

                              <View style={styles.auditCheckRow}>
                                <View style={styles.auditCheckIconWrap}>
                                  <MaterialIcons name="done" size={12} color="#6EE7B7" />
                                </View>
                                <Text style={styles.auditCheckText}>
                                  {label("Map pins show approximate locations only", "मैप पिन केवल अनुमानित स्थान दिखाते हैं")}
                                </Text>
                              </View>

                              <View style={styles.auditCheckRow}>
                                <View style={styles.auditCheckIconWrap}>
                                  <MaterialIcons name="done" size={12} color="#6EE7B7" />
                                </View>
                                <Text style={styles.auditCheckText}>
                                  {label("Offers go to the assigned MalikSe team", "ऑफ़र नियुक्त MalikSe टीम को भेजे जाते हैं")}
                                </Text>
                              </View>
                            </View>

                            <View style={styles.auditFooterPills}>
                              <View style={styles.auditPill}>
                                <Text style={styles.auditPillText}>Site visits</Text>
                              </View>
                              <View style={styles.auditPill}>
                                <Text style={styles.auditPillText}>38 Districts</Text>
                              </View>
                              <View style={styles.auditPill}>
                                <Text style={styles.auditPillText}>Direct Deals</Text>
                              </View>
                            </View>
                          </View>

                          {/* 3 Pillar Highlights as Glass Micro-Cards */}
                          <View style={styles.pillarsList}>
                            <View style={styles.pillarCard}>
                              <View style={styles.pillarIconBox}>
                                <MaterialIcons name="account-balance" size={18} color="#14263E" />
                              </View>
                              <View style={styles.pillarTextBox}>
                                <Text style={styles.pillarTitle}>
                                  {label("Document Screening", "दस्तावेज़ जांच")}
                                </Text>
                                <Text style={styles.pillarDesc}>
                                  {label("Submitted Jamabandi, Khatiyan & LPC review", "जमाबंदी, खतियान व एलपीसी दस्तावेज़ों की समीक्षा")}
                                </Text>
                              </View>
                            </View>

                            <View style={styles.pillarCard}>
                              <View style={styles.pillarIconBox}>
                                <MaterialIcons name="gps-fixed" size={18} color="#14263E" />
                              </View>
                              <View style={styles.pillarTextBox}>
                                <Text style={styles.pillarTitle}>
                                  {label("GPS Boundary Demarcation", "जीपीएस सीमांकन")}
                                </Text>
                                <Text style={styles.pillarDesc}>
                                  {label("Physical coordinates with surveyor pegs", "अमीन द्वारा मौके पर पैमाइश व सैटेलाइट मैपिंग")}
                                </Text>
                              </View>
                            </View>

                            <View style={styles.pillarCard}>
                              <View style={styles.pillarIconBox}>
                                <MaterialIcons name="handshake" size={18} color="#14263E" />
                              </View>
                              <View style={styles.pillarTextBox}>
                                <Text style={styles.pillarTitle}>
                                  {label("Send a private offer", "निजी ऑफ़र भेजें")}
                                </Text>
                                <Text style={styles.pillarDesc}>
                                  {label("Connect with your assigned property team", "नियुक्त संपत्ति टीमों से संपर्क करें")}
                                </Text>
                              </View>
                            </View>
                          </View>
                        </View>

                        <PropertyShortlistTimeline label={label} />

                        {/* Bottom Social Proof & Trust Strip */}
                        <View style={styles.leftTrustFooter}>
                          <View style={styles.socialProofRow}>
                            <View style={styles.avatarStack}>
                              <View style={[styles.avatarBubble, { backgroundColor: "#FCC61C" }]}>
                                <Text style={[styles.avatarBubbleText, { color: "#14263E" }]}>P</Text>
                              </View>
                              <View style={[styles.avatarBubble, { backgroundColor: "#0B8A3E", marginLeft: -8 }]}>
                                <Text style={styles.avatarBubbleText}>V</Text>
                              </View>
                              <View style={[styles.avatarBubble, { backgroundColor: "#1C3556", marginLeft: -8 }]}>
                                <Text style={styles.avatarBubbleText}>A</Text>
                              </View>
                            </View>
                            <View style={styles.socialProofTextBox}>
                              <Text style={styles.socialProofTitle}>
                                {label("Built for Bihar Property Seekers", "बिहार में प्रॉपर्टी खोजने वालों के लिए")}
                              </Text>
                              <Text style={styles.socialProofSub}>
                                {label("Staff-reviewed listings · Site visits", "टीम द्वारा समीक्षित लिस्टिंग · साइट विज़िट")}
                              </Text>
                            </View>
                          </View>
                        </View>
                      </View>
                    )}
                  </View>
                )}

                {/* Right Form Pane */}
                <View
                  nativeID="malikse-auth-form"
                  style={[styles.rightPane, isDesktop ? styles.rightPaneDesktop : styles.rightPaneMobile]}
                >
                  <View pointerEvents="none" accessible={false} style={styles.formAccentTop} />
                  <View pointerEvents="none" accessible={false} style={styles.formAccentBottom} />
                  {/* Segmented Tab Pill Selector OR Forgot Password Header */}
                  {isForgot ? (
                    <View style={styles.forgotHeaderRow}>
                      <TouchableOpacity
                        style={styles.backToSignInBtn}
                        accessibilityRole="button"
                        accessibilityState={{ selected: !isRegister }}
                        onPress={() => handleTabSwitch("login")}
                        activeOpacity={0.75}
                      >
                        <MaterialIcons name="arrow-back" size={16} color="#14263E" />
                        <Text style={styles.backToSignInBtnText}>
                          {label("Back to Sign In", "साइन इन पर वापस जाएं")}
                        </Text>
                      </TouchableOpacity>
                      <View style={styles.forgotBadge}>
                        <MaterialIcons name="lock-reset" size={14} color="#14263E" />
                        <Text style={styles.forgotBadgeText}>
                          {label("Password Recovery", "पासवर्ड रिकवरी")}
                        </Text>
                      </View>
                    </View>
                  ) : (
                    <View style={styles.tabSelector}>
                      <TouchableOpacity
                        style={[styles.tabButton, !isRegister && styles.tabButtonActive]}
                        onPress={() => handleTabSwitch("login")}
                        activeOpacity={0.8}
                      >
                        <Text style={[styles.tabButtonText, !isRegister && styles.tabButtonTextActive]}>
                          {label("Sign In", "साइन इन")}
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[styles.tabButton, isRegister && styles.tabButtonActive]}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isRegister }}
                        onPress={() => handleTabSwitch("register")}
                        activeOpacity={0.8}
                      >
                        <Text style={[styles.tabButtonText, isRegister && styles.tabButtonTextActive]}>
                          {label("Create Account", "नया खाता बनाएं")}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  {/* Form Heading */}
                  <View style={styles.formHeader}>
                    <Text style={styles.formTitle}>
                      {isForgot
                        ? forgotStep === "verify"
                          ? label("Reset Your Password", "नया पासवर्ड बनाएं")
                          : label("Forgot Password?", "पासवर्ड भूल गए?")
                        : isRegister
                        ? registrationStep === "otp"
                          ? registerMethod === "email"
                            ? label("Verify Your Email Address", "ईमेल पता सत्यापित करें")
                            : label("Verify Your Mobile Number", "मोबाइल नंबर सत्यापित करें")
                          : label("Create your account", "अपना खाता बनाएं")
                        : label("Welcome back", "वापस स्वागत है")}
                    </Text>
                    <Text style={styles.formSubtitle}>
                      {isForgot
                        ? forgotStep === "verify"
                          ? label(
                              forgotChallenge?.destination
                                ? `Enter the 6-digit OTP sent to ${forgotChallenge.destination} and choose your new password.`
                                : "Enter the 6-digit OTP and choose your new password.",
                              forgotChallenge?.destination
                                ? `${forgotChallenge.destination} पर भेजा गया 6 अंकों का OTP और नया पासवर्ड दर्ज करें।`
                                : "6 अंकों का OTP और नया पासवर्ड दर्ज करें।"
                            )
                          : label(
                              "Enter your registered mobile number or email. We'll send an OTP to securely reset your password.",
                              "अपना पंजीकृत मोबाइल नंबर या ईमेल दर्ज करें। पासवर्ड सुरक्षित रूप से बदलने के लिए हम एक OTP भेजेंगे।"
                            )
                        : isRegister
                        ? registrationStep === "otp"
                          ? registerMethod === "email"
                            ? label(
                                `We've sent a 6-digit verification code to ${email.trim()}`,
                                `हमने ${email.trim()} पर 6 अंकों का सत्यापन कोड भेजा है`
                              )
                            : label(
                                `We've sent a 6-digit verification code to +91 ${mobile.trim()}`,
                                `हमने +91 ${mobile.trim()} पर 6 अंकों का सत्यापन कोड भेजा है`
                              )
                          : label(
                              "Join Bihar's verified property platform in 60 seconds.",
                              "बिहार के सबसे भरोसेमंद रियल एस्टेट पोर्टल से जुड़ें।"
                            )
                        : label(
                            "Sign in with your mobile number or registered email.",
                            "अपने 10 अंकों के मोबाइल नंबर या पंजीकृत ईमेल से साइन इन करें।"
                          )}
                    </Text>
                  </View>

                  {/* Input Fields */}
                  <View style={styles.fieldsContainer}>
                    {/* FORGOT PASSWORD FLOW */}
                    {isForgot ? (
                      forgotStep === "request" ? (
                        <>
                          {/* METHOD SWITCHER (Mobile vs Email for password reset) */}
                          <View style={styles.methodToggleRow}>
                            <TouchableOpacity
                              style={[styles.methodPill, forgotMethod === "mobile" && styles.methodPillActive]}
                              accessibilityRole="button"
                              accessibilityState={{ selected: forgotMethod === "mobile" }}
                              onPress={() => {
                                setForgotMethod("mobile");
                                setError("");
                              }}
                              activeOpacity={0.8}
                            >
                              <MaterialIcons
                                name="phone-iphone"
                                size={14}
                                color={forgotMethod === "mobile" ? "#14263E" : "rgba(20, 38, 62, 0.55)"}
                              />
                              <Text style={[styles.methodPillText, forgotMethod === "mobile" && styles.methodPillTextActive]}>
                                {label("Mobile Number", "मोबाइल नंबर")}
                              </Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                              style={[styles.methodPill, forgotMethod === "email" && styles.methodPillActive]}
                              accessibilityRole="button"
                              accessibilityState={{ selected: forgotMethod === "email" }}
                              onPress={() => {
                                setForgotMethod("email");
                                setError("");
                              }}
                              activeOpacity={0.8}
                            >
                              <MaterialIcons
                                name="mail-outline"
                                size={14}
                                color={forgotMethod === "email" ? "#14263E" : "rgba(20, 38, 62, 0.55)"}
                              />
                              <Text style={[styles.methodPillText, forgotMethod === "email" && styles.methodPillTextActive]}>
                                {label("Email Address", "ईमेल पता")}
                              </Text>
                            </TouchableOpacity>
                          </View>

                          {/* Input Field: Mobile */}
                          {forgotMethod === "mobile" && (
                            <View style={styles.fieldGroup}>
                              <Text style={styles.fieldLabel}>
                                {label("Registered Mobile Number", "पंजीकृत मोबाइल नंबर")}{" "}
                                <Text style={styles.requiredStar}>*</Text>
                              </Text>
                              <View style={styles.inputWrap}>
                                <View style={styles.countryCodeBadge}>
                                  <Text style={styles.countryCodeText}>+91</Text>
                                </View>
                                <TextInput
                                  style={[styles.textInput, styles.phoneInput]}
                                  value={forgotMobile}
                                  onChangeText={(t) => setForgotMobile(t.replace(/\D/g, "").slice(0, 10))}
                                  editable={!loading}
                                  placeholder={label("10-digit mobile number", "10 अंकों का मोबाइल नंबर")}
                                  placeholderTextColor="#65748A"
                                  keyboardType="phone-pad"
                                  maxLength={10}
                                  autoComplete="tel"
                                  autoFocus
                                  onSubmitEditing={handleSubmit}
                                  returnKeyType="go"
                                />
                              </View>
                            </View>
                          )}

                          {/* Input Field: Email */}
                          {forgotMethod === "email" && (
                            <View style={styles.fieldGroup}>
                              <Text style={styles.fieldLabel}>
                                {label("Registered Email Address", "पंजीकृत ईमेल पता")}{" "}
                                <Text style={styles.requiredStar}>*</Text>
                              </Text>
                              <View style={styles.inputWrap}>
                                <MaterialIcons name="mail-outline" size={20} color="rgba(20, 38, 62, 0.55)" style={styles.inputIcon} />
                                <TextInput
                                  style={styles.textInput}
                                  value={forgotEmail}
                                  onChangeText={setForgotEmail}
                                  editable={!loading}
                                  placeholder={label("e.g. name@example.com", "उदा. name@example.com")}
                                  placeholderTextColor="#65748A"
                                  keyboardType="email-address"
                                  autoCapitalize="none"
                                  autoCorrect={false}
                                  autoComplete="email"
                                  autoFocus
                                  onSubmitEditing={handleSubmit}
                                  returnKeyType="go"
                                />
                              </View>
                            </View>
                          )}
                        </>
                      ) : (
                        /* forgotStep === "verify" */
                        <View style={styles.otpStepContainer}>
                          {/* 6-digit OTP (Masked with dots, eye toggle) */}
                          <View style={styles.fieldGroup}>
                            <Text style={styles.fieldLabel}>
                              {label("6-Digit Verification Code (OTP)", "6 अंकों का सत्यापन कोड (OTP)")}{" "}
                              <Text style={styles.requiredStar}>*</Text>
                            </Text>
                            <View style={styles.inputWrap}>
                              <MaterialIcons name="vpn-key" size={20} color="rgba(20, 38, 62, 0.55)" style={styles.inputIcon} />
                              <TextInput
                                style={[styles.textInput, styles.otpTextInput]}
                                value={forgotOtp}
                                onChangeText={(t) => setForgotOtp(t.replace(/\D/g, "").slice(0, 6))}
                                editable={!loading && forgotExpireSecondsLeft > 0}
                                placeholder="0 0 0 0 0 0"
                                placeholderTextColor="#65748A"
                                keyboardType="number-pad"
                                maxLength={6}
                                autoFocus
                                onSubmitEditing={handleSubmit}
                                returnKeyType="next"
                              />
                            </View>

                            <View style={styles.otpMetaRow}>
                              <Text style={styles.otpTimerText}>
                                {forgotExpireSecondsLeft > 0
                                  ? label(
                                      `Code expires in ${forgotExpireSecondsLeft}s`,
                                      `सत्यापन कोड ${forgotExpireSecondsLeft}s में समाप्त होगा`
                                    )
                                  : label("Code expired. Please request a new code.", "कोड समाप्त हो गया। नया कोड मांगें।")}
                              </Text>

                              <TouchableOpacity
                                onPress={handleResendForgotOtp}
                                disabled={loading || forgotResendSecondsLeft > 0}
                                activeOpacity={0.7}
                              >
                                <Text
                                  style={[
                                    styles.resendLink,
                                    (loading || forgotResendSecondsLeft > 0) && styles.resendLinkDisabled,
                                  ]}
                                >
                                  {forgotResendSecondsLeft > 0
                                    ? label(`Resend in ${forgotResendSecondsLeft}s`, `पुनः भेजें: ${forgotResendSecondsLeft}s`)
                                    : label("Resend OTP", "OTP पुनः भेजें")}
                                </Text>
                              </TouchableOpacity>
                            </View>
                          </View>

                          {/* New Password */}
                          <View style={styles.fieldGroup}>
                            <Text style={styles.fieldLabel}>
                              {label("New Password", "नया पासवर्ड")} <Text style={styles.requiredStar}>*</Text>
                            </Text>
                            <View style={styles.inputWrap}>
                              <MaterialIcons name="lock-outline" size={20} color="rgba(20, 38, 62, 0.55)" style={styles.inputIcon} />
                              <TextInput
                                style={[styles.textInput, { paddingRight: 48 }]}
                                value={newPassword}
                                onChangeText={setNewPassword}
                                editable={!loading}
                                secureTextEntry={!showNewPassword}
                                placeholder={label("Minimum 6 characters", "कम से कम 6 अक्षर")}
                                placeholderTextColor="#65748A"
                                autoCapitalize="none"
                                autoCorrect={false}
                              />
                              <TouchableOpacity
                                style={styles.eyeBtn}
                                onPress={() => setShowNewPassword(!showNewPassword)}
                                activeOpacity={0.7}
                              >
                                <MaterialIcons
                                  name={showNewPassword ? "visibility-off" : "visibility"}
                                  size={20}
                                  color="rgba(20, 38, 62, 0.55)"
                                />
                              </TouchableOpacity>
                            </View>
                            <PasswordStrengthIndicator
                              password={newPassword}
                              context={{
                                mobile: forgotMobile || forgotChallenge?.destination,
                                email: forgotEmail,
                              }}
                            />
                          </View>

                          {/* Confirm New Password */}
                          <View style={styles.fieldGroup}>
                            <Text style={styles.fieldLabel}>
                              {label("Confirm New Password", "नए पासवर्ड की पुष्टि करें")}{" "}
                              <Text style={styles.requiredStar}>*</Text>
                            </Text>
                            <View style={styles.inputWrap}>
                              <MaterialIcons name="lock-outline" size={20} color="rgba(20, 38, 62, 0.55)" style={styles.inputIcon} />
                              <TextInput
                                style={[styles.textInput, { paddingRight: 48 }]}
                                value={confirmPassword}
                                onChangeText={setConfirmPassword}
                                editable={!loading}
                                secureTextEntry={!showConfirmPassword}
                                placeholder={label("Re-enter new password", "नया पासवर्ड पुनः दर्ज करें")}
                                placeholderTextColor="#65748A"
                                autoCapitalize="none"
                                autoCorrect={false}
                                onSubmitEditing={handleSubmit}
                                returnKeyType="go"
                              />
                              <TouchableOpacity
                                style={styles.eyeBtn}
                                onPress={() => setShowConfirmPassword(!showConfirmPassword)}
                                activeOpacity={0.7}
                              >
                                <MaterialIcons
                                  name={showConfirmPassword ? "visibility-off" : "visibility"}
                                  size={20}
                                  color="rgba(20, 38, 62, 0.55)"
                                />
                              </TouchableOpacity>
                            </View>
                          </View>

                          {/* Change number or email button */}
                          <TouchableOpacity
                            style={styles.changeDetailsBtn}
                            onPress={() => {
                              setForgotStep("request");
                              setError("");
                            }}
                            disabled={loading}
                            activeOpacity={0.75}
                          >
                            <MaterialIcons name="arrow-back" size={14} color="#14263E" />
                            <Text style={styles.changeDetailsText}>
                              {label("Change mobile number or email", "मोबाइल नंबर या ईमेल बदलें")}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      )
                    ) : /* SIGN IN STEP 2: OTP VERIFICATION */
                    !isForgot && !isRegister && loginOtpMode && loginOtpStep === "verify" ? (
                      <View style={styles.otpStepContainer}>
                        <View style={styles.fieldGroup}>
                          <Text style={styles.fieldLabel}>
                            {label("6-Digit Sign-In OTP", "6 अंकों का साइन इन OTP")}{" "}
                            <Text style={styles.requiredStar}>*</Text>
                          </Text>
                          <View style={styles.inputWrap}>
                            <MaterialIcons name="vpn-key" size={20} color="rgba(20, 38, 62, 0.55)" style={styles.inputIcon} />
                            <TextInput
                              style={[styles.textInput, styles.otpTextInput]}
                              value={loginOtp}
                              onChangeText={(t) => setLoginOtp(t.replace(/\D/g, "").slice(0, 6))}
                              editable={!loading && loginOtpExpireSecondsLeft > 0}
                              placeholder="0 0 0 0 0 0"
                              placeholderTextColor="#65748A"
                              keyboardType="number-pad"
                              maxLength={6}
                              autoFocus
                              onSubmitEditing={handleSubmit}
                              onKeyPress={(e) => {
                                if (e.nativeEvent.key === "Enter" && !loading) {
                                  (e as any).preventDefault?.();
                                  void handleSubmit();
                                }
                              }}
                              returnKeyType="go"
                            />
                          </View>

                          <View style={styles.otpMetaRow}>
                            <Text style={styles.otpTimerText}>
                              {loginOtpExpireSecondsLeft > 0
                                ? label(
                                    `Code expires in ${loginOtpExpireSecondsLeft}s`,
                                    `सत्यापन कोड ${loginOtpExpireSecondsLeft}s में समाप्त होगा`
                                  )
                                : label("Code expired. Please request a new code.", "कोड समाप्त हो गया। नया कोड मांगें।")}
                            </Text>

                            <TouchableOpacity
                              onPress={handleResendLoginOtp}
                              disabled={loading || loginOtpResendSecondsLeft > 0}
                              activeOpacity={0.7}
                            >
                              <Text
                                style={[
                                  styles.resendLink,
                                  (loading || loginOtpResendSecondsLeft > 0) && styles.resendLinkDisabled,
                                ]}
                              >
                                {loginOtpResendSecondsLeft > 0
                                  ? label(`Resend in ${loginOtpResendSecondsLeft}s`, `पुनः भेजें: ${loginOtpResendSecondsLeft}s`)
                                  : label("Resend OTP", "OTP पुनः भेजें")}
                              </Text>
                            </TouchableOpacity>
                          </View>
                        </View>

                        <TouchableOpacity
                          style={styles.changeDetailsBtn}
                          onPress={() => {
                            setLoginOtpStep("request");
                            setLoginOtp("");
                            setLoginOtpChallenge(null);
                            setError("");
                            setSuccessMessage("");
                          }}
                          disabled={loading}
                          activeOpacity={0.75}
                        >
                          <MaterialIcons name="arrow-back" size={14} color="#14263E" />
                          <Text style={styles.changeDetailsText}>
                            {loginIdentifier.includes("@")
                              ? label("Change email address", "ईमेल पता बदलें")
                              : label("Change mobile number", "मोबाइल नंबर बदलें")}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    ) : /* REGISTRATION STEP 2: OTP VERIFICATION */
                    isRegister && registrationStep === "otp" ? (
                      <View style={styles.otpStepContainer}>
                        <View style={styles.fieldGroup}>
                          <Text style={styles.fieldLabel}>
                            {label("6-Digit Verification Code (OTP)", "6 अंकों का सत्यापन कोड (OTP)")}{" "}
                            <Text style={styles.requiredStar}>*</Text>
                          </Text>
                          <View style={styles.inputWrap}>
                            <MaterialIcons name="vpn-key" size={20} color="rgba(20, 38, 62, 0.55)" style={styles.inputIcon} />
                            <TextInput
                              style={[styles.textInput, styles.otpTextInput]}
                              value={otp}
                              onChangeText={(t) => setOtp(t.replace(/\D/g, "").slice(0, 6))}
                              editable={!loading && expireSecondsLeft > 0}
                              placeholder="0 0 0 0 0 0"
                              placeholderTextColor="#65748A"
                              keyboardType="number-pad"
                              maxLength={6}
                              autoFocus
                              onSubmitEditing={handleSubmit}
                              onKeyPress={(e) => {
                                if (e.nativeEvent.key === "Enter" && !loading) {
                                  (e as any).preventDefault?.();
                                  void handleSubmit();
                                }
                              }}
                              returnKeyType="go"
                            />
                          </View>

                          <View style={styles.otpMetaRow}>
                            <Text style={styles.otpTimerText}>
                              {expireSecondsLeft > 0
                                ? label(
                                    `Code expires in ${expireSecondsLeft}s`,
                                    `सत्यापन कोड ${expireSecondsLeft}s में समाप्त होगा`
                                  )
                                : label("Code expired. Please request a new code.", "कोड समाप्त हो गया। नया कोड मांगें।")}
                            </Text>

                            <TouchableOpacity
                              onPress={handleResendOtp}
                              disabled={loading || resendSecondsLeft > 0}
                              activeOpacity={0.7}
                            >
                              <Text
                                style={[
                                  styles.resendLink,
                                  (loading || resendSecondsLeft > 0) && styles.resendLinkDisabled,
                                ]}
                              >
                                {resendSecondsLeft > 0
                                  ? label(`Resend in ${resendSecondsLeft}s`, `पुनः भेजें: ${resendSecondsLeft}s`)
                                  : label("Resend OTP", "OTP पुनः भेजें")}
                              </Text>
                            </TouchableOpacity>
                          </View>
                        </View>

                        <TouchableOpacity
                          style={styles.changeDetailsBtn}
                          onPress={() => {
                            setRegistrationStep("details");
                            setError("");
                          }}
                          disabled={loading}
                          activeOpacity={0.75}
                        >
                          <MaterialIcons name="arrow-back" size={14} color="#14263E" />
                          <Text style={styles.changeDetailsText}>
                            {registerMethod === "email"
                              ? label("Change email address or details", "ईमेल पता या विवरण बदलें")
                              : label("Change mobile number or details", "मोबाइल नंबर या विवरण बदलें")}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <>
                        {/* Top Toggle: Mobile / Email on Create Account; Client / Staff on Sign In */}
                        {isRegister ? (
                          <View style={styles.methodToggleRow}>
                            <TouchableOpacity
                              style={[styles.methodPill, registerMethod === "mobile" && styles.methodPillActive]}
                              accessibilityRole="button"
                              accessibilityState={{ selected: registerMethod === "mobile" }}
                              onPress={() => {
                                setRegisterMethod("mobile");
                                setError("");
                              }}
                              activeOpacity={0.8}
                            >
                              <MaterialIcons
                                name="smartphone"
                                size={15}
                                color={registerMethod === "mobile" ? "#14263E" : "rgba(20, 38, 62, 0.55)"}
                              />
                              <Text style={[styles.methodPillText, registerMethod === "mobile" && styles.methodPillTextActive]}>
                                {label("Mobile Number", "मोबाइल नंबर")}
                              </Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                              style={[styles.methodPill, registerMethod === "email" && styles.methodPillActive]}
                              accessibilityRole="button"
                              accessibilityState={{ selected: registerMethod === "email" }}
                              onPress={() => {
                                setRegisterMethod("email");
                                setError("");
                              }}
                              activeOpacity={0.8}
                            >
                              <MaterialIcons
                                name="mail-outline"
                                size={15}
                                color={registerMethod === "email" ? "#14263E" : "rgba(20, 38, 62, 0.55)"}
                              />
                              <Text style={[styles.methodPillText, registerMethod === "email" && styles.methodPillTextActive]}>
                                {label("Email Address", "ईमेल पता")}
                              </Text>
                            </TouchableOpacity>
                          </View>
                        ) : (
                          <View style={{ gap: 6, marginBottom: 4 }}>
                            <View style={styles.methodToggleRow}>
                              <TouchableOpacity
                                style={[styles.methodPill, loginPortal === "client" && styles.methodPillActive]}
                                accessibilityRole="button"
                                accessibilityState={{ selected: loginPortal === "client" }}
                                onPress={() => {
                                  setLoginPortal("client");
                                  setError("");
                                }}
                                activeOpacity={0.8}
                              >
                                <MaterialIcons
                                  name="person-outline"
                                  size={14}
                                  color={loginPortal === "client" ? "#14263E" : "rgba(20, 38, 62, 0.55)"}
                                />
                                <Text style={[styles.methodPillText, loginPortal === "client" && styles.methodPillTextActive]}>
                                  {label("Client", "क्लाइंट")}
                                </Text>
                              </TouchableOpacity>

                              <TouchableOpacity
                                style={[styles.methodPill, loginPortal === "staff" && styles.methodPillActive]}
                                accessibilityRole="button"
                                accessibilityState={{ selected: loginPortal === "staff" }}
                                onPress={() => {
                                  setLoginPortal("staff");
                                  setError("");
                                }}
                                activeOpacity={0.8}
                              >
                                <MaterialIcons
                                  name="admin-panel-settings"
                                  size={14}
                                  color={loginPortal === "staff" ? "#14263E" : "rgba(20, 38, 62, 0.55)"}
                                />
                                <Text style={[styles.methodPillText, loginPortal === "staff" && styles.methodPillTextActive]}>
                                  {label("Staff", "स्टाफ़")}
                                </Text>
                              </TouchableOpacity>
                            </View>
                            {loginPortal === "staff" && (
                              <Text style={{ fontSize: 11.5, color: "rgba(20, 38, 62, 0.62)", textAlign: "center" }}>
                                {label(
                                  "For Agents, Advisors, Verifiers, Admin & MalikSe official account",
                                  "एजेंट, एडवाइज़र, वेरिफ़ायर, एडमिन और MalikSe आधिकारिक खाते के लिए"
                                )}
                              </Text>
                            )}
                          </View>
                        )}

                        {/* Full Name (Register Only) */}
                        {isRegister && (
                          <View style={styles.fieldGroup}>
                            <Text style={styles.fieldLabel}>
                              {label("Full Name", "पूरा नाम")} <Text style={styles.requiredStar}>*</Text>
                            </Text>
                            <View style={styles.inputWrap}>
                              <MaterialIcons name="person-outline" size={20} color="rgba(20, 38, 62, 0.55)" style={styles.inputIcon} />
                              <TextInput
                                style={styles.textInput}
                                value={name}
                                onChangeText={setName}
                                editable={!loading}
                                placeholder={label("e.g. Ramesh Kumar", "उदा. रमेश कुमार")}
                                placeholderTextColor="#65748A"
                                autoCapitalize="words"
                                autoComplete="name"
                              />
                            </View>
                          </View>
                        )}

                        {/* When Registering by Email: Email Address is Primary / Required */}
                        {isRegister && registerMethod === "email" && (
                          <View style={styles.fieldGroup}>
                            <Text style={styles.fieldLabel}>
                              {label("Email Address", "ईमेल पता")} <Text style={styles.requiredStar}>*</Text>
                            </Text>
                            <View style={styles.inputWrap}>
                              <MaterialIcons name="mail-outline" size={20} color="rgba(20, 38, 62, 0.55)" style={styles.inputIcon} />
                              <TextInput
                                style={styles.textInput}
                                value={email}
                                onChangeText={setEmail}
                                editable={!loading}
                                placeholder={label("e.g. name@example.com", "उदा. name@example.com")}
                                placeholderTextColor="#65748A"
                                keyboardType="email-address"
                                autoCapitalize="none"
                                autoCorrect={false}
                                autoComplete="email"
                                returnKeyType="go"
                                onSubmitEditing={handleSubmit}
                              />
                            </View>
                          </View>
                        )}

                        {/* Mobile Number + Account Role Dropdown side by side (Register only) */}
                        {isRegister && (
                          <View style={{ gap: 5 }}>
                            <View style={styles.formPairRow}>
                              <View style={[styles.fieldGroup, { flex: 1.35, minWidth: 185 }]}>
                                <Text style={styles.fieldLabel} numberOfLines={1}>
                                  {registerMethod === "email"
                                    ? label("Mobile (Optional)", "मोबाइल (वैकल्पिक)")
                                    : label("Mobile Number", "मोबाइल नंबर")}{" "}
                                  {registerMethod === "mobile" && <Text style={styles.requiredStar}>*</Text>}
                                </Text>
                                <View style={styles.inputWrap}>
                                  <View style={styles.countryCodeBadge}>
                                    <Text style={styles.countryCodeText}>+91</Text>
                                  </View>
                                  <TextInput
                                    style={[styles.textInput, styles.phoneInput]}
                                    value={mobile}
                                    onChangeText={(t) => setMobile(t.replace(/\D/g, "").slice(0, 10))}
                                    editable={!loading}
                                    placeholder={label("10-digit number", "10 अंकों का नंबर")}
                                    placeholderTextColor="#65748A"
                                    keyboardType="phone-pad"
                                    maxLength={10}
                                    autoComplete="tel"
                                    returnKeyType="next"
                                  />
                                </View>
                              </View>

                              <View style={[styles.fieldGroup, { flex: 0.9, minWidth: 142 }]}>
                                <Text style={styles.fieldLabel} numberOfLines={1}>
                                  {label("Account Role", "खाता प्रकार")} <Text style={styles.requiredStar}>*</Text>
                                </Text>
                                <View style={styles.inputWrap}>
                                  <MaterialIcons
                                    name={registerRole === "agent" ? "badge" : "person-outline"}
                                    size={18}
                                    color="rgba(20, 38, 62, 0.55)"
                                    style={styles.selectIcon}
                                  />
                                  <select
                                    aria-label={label("Account Role", "खाता प्रकार")}
                                    disabled={loading}
                                    value={registerRole}
                                    onChange={(e) => {
                                      setRegisterRole(e.target.value === "agent" ? "agent" : "user");
                                      setError("");
                                    }}
                                    style={{
                                      flex: 1,
                                      minWidth: 0,
                                      height: 46,
                                      border: "none",
                                      outline: "none",
                                      backgroundColor: "transparent",
                                      paddingLeft: 6,
                                      paddingRight: 28,
                                      fontSize: 13.5,
                                      fontWeight: 700,
                                      color: "#14263E",
                                      fontFamily: "inherit",
                                      appearance: "none",
                                      WebkitAppearance: "none",
                                      cursor: loading ? "not-allowed" : "pointer",
                                    }}
                                  >
                                    <option value="user">{label("Client", "क्लाइंट")}</option>
                                    <option value="agent">{label("Staff (Agent)", "स्टाफ़ (एजेंट)")}</option>
                                  </select>
                                  <View style={styles.selectChevron} pointerEvents="none">
                                    <MaterialIcons name="expand-more" size={18} color="#14263E" />
                                  </View>
                                </View>
                              </View>
                            </View>
                            <Text style={styles.roleHintText}>
                              {registerRole === "agent"
                                ? label(
                                    "Agents publish directly after verifier KYC · Admin creates Advisors, Verifiers & MalikSe.",
                                    "एजेंट वेरिफ़ायर KYC के बाद सीधे प्रकाशित करते हैं · अन्य स्टाफ़ खाते एडमिन बनाता है।"
                                  )
                                : label(
                                    "Buyers & owners · Advisors, Verifiers & MalikSe accounts are created by Admin.",
                                    "खरीदार और मालिक · अन्य स्टाफ़ खाते एडमिन बनाता है।"
                                  )}
                            </Text>
                          </View>
                        )}

                        {/* Smart Mobile or Email Identifier (Sign In — restored) */}
                        {!isRegister && (
                          <View style={styles.fieldGroup}>
                            <Text style={styles.fieldLabel}>
                              {label("Mobile Number or Email", "मोबाइल नंबर या ईमेल")} <Text style={styles.requiredStar}>*</Text>
                            </Text>
                            <View style={styles.inputWrap}>
                              <MaterialIcons
                                name={loginIdentifier.includes("@") ? "mail-outline" : "person-outline"}
                                size={20}
                                color="rgba(20, 38, 62, 0.55)"
                                style={styles.inputIcon}
                              />
                              <TextInput
                                style={styles.textInput}
                                value={loginIdentifier}
                                onChangeText={setLoginIdentifier}
                                editable={!loading}
                                placeholder={label("10-digit mobile or name@example.com", "10 अंकों का मोबाइल या ईमेल")}
                                placeholderTextColor="#65748A"
                                keyboardType="email-address"
                                autoCapitalize="none"
                                autoCorrect={false}
                                autoComplete="username"
                                returnKeyType="go"
                                onSubmitEditing={handleSubmit}
                                onKeyPress={(e) => {
                                  if (e.nativeEvent.key === "Enter" && !loading) {
                                    (e as any).preventDefault?.();
                                    void handleSubmit();
                                  }
                                }}
                              />
                            </View>
                          </View>
                        )}

                        {/* Password & Confirm Password (side by side on Create Account) */}
                        {(isRegister || !loginOtpMode) && (
                        <View style={{ gap: 6 }}>
                          <View style={isRegister ? styles.formPairRow : undefined}>
                            <View style={[styles.fieldGroup, isRegister && { flex: 1, minWidth: 165 }]}>
                              <View style={styles.labelWithAction}>
                                <Text style={styles.fieldLabel}>
                                  {label("Password", "पासवर्ड")} <Text style={styles.requiredStar}>*</Text>
                                </Text>
                                {!isRegister && (
                                  <TouchableOpacity
                                    onPress={() => {
                                      const rawId = loginIdentifier.trim();
                                      if (rawId.includes("@")) {
                                        setForgotEmail(rawId);
                                        setForgotMethod("email");
                                      } else if (rawId) {
                                        setForgotMobile(rawId.replace(/\D/g, "").slice(0, 10));
                                        setForgotMethod("mobile");
                                      }
                                      handleTabSwitch("forgot");
                                    }}
                                  >
                                    <Text style={styles.forgotLink}>
                                      {label("Forgot password?", "पासवर्ड भूल गए?")}
                                    </Text>
                                  </TouchableOpacity>
                                )}
                              </View>
                              <View style={styles.inputWrap}>
                                <MaterialIcons name="lock-outline" size={19} color="rgba(20, 38, 62, 0.55)" style={styles.inputIcon} />
                                <TextInput
                                  style={[styles.textInput, { paddingRight: 42 }]}
                                  value={password}
                                  onChangeText={setPassword}
                                  editable={!loading}
                                  secureTextEntry={!showPassword}
                                  placeholder={
                                    isRegister
                                      ? label("Min 6 chars", "कम से कम 6 अक्षर")
                                      : label("Enter your password", "अपना पासवर्ड दर्ज करें")
                                  }
                                  placeholderTextColor="#65748A"
                                  autoCapitalize="none"
                                  autoCorrect={false}
                                  onSubmitEditing={isRegister ? undefined : handleSubmit}
                                  onKeyPress={(e) => {
                                    if (!isRegister && e.nativeEvent.key === "Enter" && !loading) {
                                      (e as any).preventDefault?.();
                                      void handleSubmit();
                                    }
                                  }}
                                  returnKeyType={isRegister ? "next" : "go"}
                                />
                                <TouchableOpacity
                                  style={styles.eyeBtn}
                                  onPress={() => setShowPassword(!showPassword)}
                                  activeOpacity={0.7}
                                  accessibilityLabel={showPassword ? label("Hide password", "पासवर्ड छिपाएं") : label("Show password", "पासवर्ड दिखाएं")}
                                >
                                  <MaterialIcons
                                    name={showPassword ? "visibility-off" : "visibility"}
                                    size={19}
                                    color="rgba(20, 38, 62, 0.55)"
                                  />
                                </TouchableOpacity>
                              </View>
                            </View>

                            {isRegister && (
                              <View style={[styles.fieldGroup, { flex: 1, minWidth: 165 }]}>
                                <Text style={styles.fieldLabel} numberOfLines={1}>
                                  {label("Confirm Password", "पासवर्ड पुष्टि")} <Text style={styles.requiredStar}>*</Text>
                                </Text>
                                <View
                                  style={[
                                    styles.inputWrap,
                                    registerConfirmPassword.length > 0 && {
                                      borderColor:
                                        registerConfirmPassword === password ? "#1C7C4D" : "#DC2626",
                                    },
                                  ]}
                                >
                                  <MaterialIcons
                                    name="lock-outline"
                                    size={19}
                                    color="rgba(20, 38, 62, 0.55)"
                                    style={styles.inputIcon}
                                  />
                                  <TextInput
                                    style={[styles.textInput, { paddingRight: 42 }]}
                                    value={registerConfirmPassword}
                                    onChangeText={setRegisterConfirmPassword}
                                    editable={!loading}
                                    secureTextEntry={!showRegisterConfirmPassword}
                                    placeholder={label("Re-enter password", "दोबारा दर्ज करें")}
                                    placeholderTextColor="#65748A"
                                    autoCapitalize="none"
                                    autoCorrect={false}
                                    autoComplete="new-password"
                                    onSubmitEditing={handleSubmit}
                                    onKeyPress={(e) => {
                                      if (e.nativeEvent.key === "Enter" && !loading) {
                                        (e as any).preventDefault?.();
                                        void handleSubmit();
                                      }
                                    }}
                                    returnKeyType="go"
                                  />
                                  <TouchableOpacity
                                    style={styles.eyeBtn}
                                    onPress={() => setShowRegisterConfirmPassword((v) => !v)}
                                    activeOpacity={0.7}
                                    accessibilityLabel={showRegisterConfirmPassword ? label("Hide confirm password", "पुष्टि पासवर्ड छिपाएं") : label("Show confirm password", "पुष्टि पासवर्ड दिखाएं")}
                                  >
                                    <MaterialIcons
                                      name={showRegisterConfirmPassword ? "visibility-off" : "visibility"}
                                      size={19}
                                      color="rgba(20, 38, 62, 0.55)"
                                    />
                                  </TouchableOpacity>
                                </View>
                              </View>
                            )}
                          </View>

                          {isRegister && registerConfirmPassword.length > 0 && (
                            <Text
                              accessibilityLiveRegion="polite"
                              style={{
                                fontFamily: font,
                                fontSize: 11.5,
                                fontWeight: "700",
                                color: registerConfirmPassword === password ? "#1C7C4D" : "#DC2626",
                              }}
                            >
                              {registerConfirmPassword === password
                                ? label("✓ Passwords match", "✓ दोनों पासवर्ड एक समान हैं")
                                : label("Passwords do not match yet", "दोनों पासवर्ड अभी मेल नहीं खाते")}
                            </Text>
                          )}

                          {isRegister && (
                            <PasswordStrengthIndicator
                              password={password}
                              context={{ name, mobile, email }}
                            />
                          )}
                        </View>
                        )}

                        {/* When Registering by Mobile: Email Address is OPTIONAL */}
                        {isRegister && registerMethod === "mobile" && (
                          <View style={styles.fieldGroup}>
                            <Text style={styles.fieldLabel}>
                              {label("Email Address (Optional)", "ईमेल पता (वैकल्पिक)")}
                            </Text>
                            <View style={styles.inputWrap}>
                              <MaterialIcons name="mail-outline" size={20} color="rgba(20, 38, 62, 0.55)" style={styles.inputIcon} />
                              <TextInput
                                style={styles.textInput}
                                value={email}
                                onChangeText={setEmail}
                                editable={!loading}
                                placeholder="name@example.com"
                                placeholderTextColor="#65748A"
                                keyboardType="email-address"
                                autoCapitalize="none"
                                autoCorrect={false}
                                autoComplete="email"
                                returnKeyType="go"
                                onSubmitEditing={handleSubmit}
                              />
                            </View>
                          </View>
                        )}
                      </>
                    )}
                  </View>

                  {/* Keep me signed in & Sign in with OTP instead */}
                  {!isForgot && !isRegister && (
                    <View style={styles.loginExtraRow}>
                      <TouchableOpacity
                        style={styles.keepSignedInWrap}
                        onPress={() => setKeepMeSignedIn(!keepMeSignedIn)}
                        activeOpacity={0.8}
                      >
                        <View style={[styles.checkboxBox, keepMeSignedIn && styles.checkboxBoxActive]}>
                          {keepMeSignedIn && <MaterialIcons name="check" size={12} color="#FCC61C" />}
                        </View>
                        <Text style={styles.keepSignedInText}>
                          {label("Keep me signed in", "मुझे साइन इन रखें")}
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={() => {
                          const next = !loginOtpMode;
                          setLoginOtpMode(next);
                          setLoginOtpStep("request");
                          setLoginOtp("");
                          setLoginOtpChallenge(null);
                          setError("");
                          setSuccessMessage("");
                        }}
                        activeOpacity={0.8}
                      >
                        <Text style={styles.otpInsteadLink}>
                          {loginOtpMode
                            ? label("Sign in with password instead", "पासवर्ड से साइन इन करें")
                            : label("Sign in with OTP instead", "OTP से साइन इन करें")}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  {/* Terms & Conditions Acceptance (Create Account — above Continue button) */}
                  {isRegister && (
                    <TouchableOpacity
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: termsAccepted }}
                      disabled={loading || registrationStep === "otp"}
                      onPress={() => setTermsAccepted((v) => !v)}
                      style={[
                        styles.termsConsentRow,
                        (loading || registrationStep === "otp") && { opacity: 0.7 },
                      ]}
                      activeOpacity={0.8}
                    >
                      <View
                        style={[
                          styles.checkboxBox,
                          termsAccepted && styles.checkboxBoxActive,
                          styles.termsCheckboxBox,
                        ]}
                      >
                        {termsAccepted && <MaterialIcons name="check" size={12} color="#FCC61C" />}
                      </View>
                      <Text style={styles.termsConsentText}>
                        {label("I accept MalikSe's ", "मैं MalikSe की ")}
                        <Text
                          accessibilityRole="link"
                          style={styles.legalNoticeLink}
                          onPress={(e: any) => {
                            e?.stopPropagation?.();
                            router.push("/terms-and-conditions" as any);
                          }}
                        >
                          {label("Terms & Conditions", "नियम एवं शर्तें")}
                        </Text>
                        {label(" and ", " और ")}
                        <Text
                          accessibilityRole="link"
                          style={styles.legalNoticeLink}
                          onPress={(e: any) => {
                            e?.stopPropagation?.();
                            router.push("/privacy-policy" as any);
                          }}
                        >
                          {label("Privacy Policy", "प्राइवेसी पॉलिसी")}
                        </Text>
                        {label(".", " स्वीकार करता/करती हूँ।")}
                      </Text>
                    </TouchableOpacity>
                  )}

                  {/* Submit Button (Home Sun Gold Primary CTA) */}
                  <TouchableOpacity
                    style={[
                      styles.submitBtn,
                      (loading ||
                        (!isForgot && !isRegister && loginOtpMode && loginOtpStep === "verify" && loginOtpExpireSecondsLeft === 0) ||
                        (isRegister && registrationStep === "details" && (!registerConfirmPassword || registerConfirmPassword !== password)) ||
                        (isRegister && registrationStep === "otp" && expireSecondsLeft === 0) ||
                        (isForgot && forgotStep === "verify" && forgotExpireSecondsLeft === 0)) &&
                        styles.submitBtnDisabled,
                    ]}
                    onPress={handleSubmit}
                    disabled={
                      loading ||
                      (!isForgot && !isRegister && loginOtpMode && loginOtpStep === "verify" && loginOtpExpireSecondsLeft === 0) ||
                      (isRegister && registrationStep === "details" && (!registerConfirmPassword || registerConfirmPassword !== password)) ||
                      (isRegister && registrationStep === "otp" && expireSecondsLeft === 0) ||
                      (isForgot && forgotStep === "verify" && forgotExpireSecondsLeft === 0)
                    }
                    activeOpacity={0.88}
                  >
                    {loading ? (
                      <ActivityIndicator color="#14263E" size="small" />
                    ) : (
                      <>
                        <Text style={styles.submitBtnText}>
                          {isForgot
                            ? forgotStep === "verify"
                              ? label("Reset Password & Sign In", "पासवर्ड रीसेट करें और साइन इन करें")
                              : label("Send Reset Code", "रीसेट कोड भेजें")
                            : isRegister
                            ? registrationStep === "otp"
                              ? label("Verify & Complete Registration", "सत्यापित करें और खाता बनाएं")
                              : label("Continue & Send OTP", "आगे बढ़ें और OTP भेजें")
                            : loginOtpMode
                            ? loginOtpStep === "verify"
                              ? label("Verify OTP & Sign In", "OTP सत्यापित करें और साइन इन करें")
                              : label("Send Sign-In OTP", "साइन इन OTP भेजें")
                            : label("Sign In to MalikSe", "MalikSe में साइन इन करें")}
                        </Text>
                        <MaterialIcons name="arrow-forward" size={18} color="#14263E" />
                      </>
                    )}
                  </TouchableOpacity>

                  {!isRegister && (
                    <View style={styles.legalNoticeRow}>
                      <Text style={styles.legalNoticeText}>
                        {label("Review our ", "हमारी ")}
                        <Text
                          accessibilityRole="link"
                          style={styles.legalNoticeLink}
                          onPress={() => router.push("/terms-and-conditions" as any)}
                        >
                          {label("Terms & Conditions", "नियम एवं शर्तें")}
                        </Text>
                        {label(" and ", " और ")}
                        <Text
                          accessibilityRole="link"
                          style={styles.legalNoticeLink}
                          onPress={() => router.push("/privacy-policy" as any)}
                        >
                          {label("Privacy Policy", "प्राइवेसी पॉलिसी")}
                        </Text>
                        {label(".", " पढ़ें।")}
                      </Text>
                    </View>
                  )}

                  {/* OR FAST CONNECT Divider and Social Buttons */}
                  {!isForgot && (
                    <>
                      <View style={styles.fastConnectDivider}>
                        <View style={styles.fastConnectLine} />
                        <Text style={styles.fastConnectText}>
                          {label("Or continue with", "या इससे जारी रखें")}
                        </Text>
                        <View style={styles.fastConnectLine} />
                      </View>

                      <View style={styles.fastConnectRow}>
                        {Platform.OS === "web" && (
                          <div
                            ref={googleBtnRef}
                            style={{
                              width: "100%",
                              display: googleReady ? "flex" : "none",
                              justifyContent: "center",
                              alignItems: "center",
                              minHeight: 44,
                            }}
                          />
                        )}
                        {!googleReady && (
                          <TouchableOpacity
                            style={styles.googleBtn}
                            onPress={handleGoogleSignIn}
                            disabled={googleBusy}
                            activeOpacity={0.85}
                          >
                            {googleBusy ? (
                              <ActivityIndicator size="small" color="#14263E" />
                            ) : (
                              <GoogleLogo size={18} />
                            )}
                            <Text style={styles.googleBtnText}>
                              {googleBusy ? label("Loading Google…", "लोड हो रहा है…") : label("Continue with Google", "Google से जारी रखें")}
                            </Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    </>
                  )}

                  {/* Switch Tab Link */}
                  <View style={styles.switchRow}>
                    <Text style={styles.switchPromptText}>
                      {isForgot
                        ? label("Remembered your password?", "पासवर्ड याद आ गया?")
                        : isRegister
                        ? label("Already have an account?", "पहले से खाता है?")
                        : label("New to MalikSe?", "MalikSe पर नए हैं?")}
                    </Text>
                    <TouchableOpacity
                      onPress={() => handleTabSwitch(isForgot ? "login" : isRegister ? "login" : "register")}
                      activeOpacity={0.75}
                    >
                      <Text style={styles.switchActionText}>
                        {isForgot
                          ? label("Sign in here", "यहाँ साइन इन करें")
                          : isRegister
                          ? label("Sign in here", "यहाँ साइन इन करें")
                          : label("Create an account", "खाता बनाएं")}
                      </Text>
                    </TouchableOpacity>
                    {!isForgot && !isRegister && (
                      <Text style={styles.switchSecondaryText}>
                        · {label("Advisor support", "सलाहकार की सहायता")}
                      </Text>
                    )}
                  </View>

                  {/* Security Footnote */}
                  <View style={[styles.securityFootnote, !isDesktop && styles.securityFootnoteMobile]}>
                    <MaterialIcons name="verified-user" size={15} color="#0B8A3E" />
                    <Text style={[styles.securityText, !isDesktop && { flexShrink: 1, fontSize: 11.5 }]}>
                      {label(
                        "Staff-reviewed listings · Direct Owner Transparency",
                        "टीम द्वारा समीक्षित संपत्तियां · प्रत्यक्ष मालिक पारदर्शिता"
                      )}
                    </Text>
                  </View>
                </View>
              </View>
            </View>

            {/* Under-Card Trust Assurance Cards (3-Col Ribbon on Desktop, 3 Elevated Cards on Mobile) */}
            <View style={[styles.authTrustBar, isDesktop ? styles.authTrustBarDesktop : styles.authTrustBarMobile]}>
              <View style={[styles.authTrustItem, isDesktop ? styles.authTrustItemDesktop : styles.authTrustItemMobile]}>
                <View style={styles.authTrustIconWrap}>
                  <MaterialIcons name="gavel" size={19} color="#14263E" />
                </View>
                <View style={styles.authTrustTextBox}>
                    <Text style={styles.authTrustTitle}>
                      {label("Submitted Document Review", "दस्तावेज़ समीक्षा")}
                    </Text>
                    <Text style={styles.authTrustSub}>
                      {label("Owner-submitted Jamabandi, Khatiyan & LPC checks", "मालिक द्वारा जमा जमाबंदी, खतियान व एलपीसी जांच")}
                    </Text>
                </View>
              </View>

              {isDesktop && <View style={styles.authTrustDivider} />}

              <View style={[styles.authTrustItem, isDesktop ? styles.authTrustItemDesktop : styles.authTrustItemMobile]}>
                <View style={[styles.authTrustIconWrap, !isDesktop && { backgroundColor: "#ECFDF5" }]}>
                  <MaterialIcons name="gps-fixed" size={19} color={!isDesktop ? "#0B8A3E" : "#14263E"} />
                </View>
                <View style={styles.authTrustTextBox}>
                  <Text style={styles.authTrustTitle}>
                    {label("Physical GPS Demarcation", "मौके पर जीपीएस पैमाइश")}
                  </Text>
                  <Text style={styles.authTrustSub}>
                    {label("Property location and boundary information", "संपत्ति के स्थान और सीमा की जानकारी")}
                  </Text>
                </View>
              </View>

              {isDesktop && <View style={styles.authTrustDivider} />}

              <View style={[styles.authTrustItem, isDesktop ? styles.authTrustItemDesktop : styles.authTrustItemMobile]}>
                <View style={[styles.authTrustIconWrap, !isDesktop && { backgroundColor: "#EFF6FF" }]}>
                  <MaterialIcons name="handshake" size={19} color={!isDesktop ? "#0A45B5" : "#14263E"} />
                </View>
                <View style={styles.authTrustTextBox}>
                  <Text style={styles.authTrustTitle}>
                    {label("Assigned Property Team", "नियुक्त संपत्ति टीम")}
                  </Text>
                  <Text style={styles.authTrustSub}>
                    {label("Questions and offers handled by your assigned team", "आपकी नियुक्त टीम सवालों और प्रस्तावों में मदद करती है")}
                  </Text>
                </View>
              </View>
            </View>

            <View style={styles.authDisclaimerWrap}>
              <GovernmentDisclaimerCard variant="showcase" includeSurveySource includeReraSource />
            </View>
          </View>

          {/* Google Setup Guide & Demo Modal */}
          <Modal
            visible={showGoogleSetupModal}
            transparent
            animationType="fade"
            onRequestClose={() => setShowGoogleSetupModal(false)}
          >
            <View style={styles.modalOverlay}>
              <View style={styles.modalContent}>
                <View style={styles.modalHeader}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                    <GoogleLogo size={22} />
                    <Text style={styles.modalTitle}>Google Sign-In Activation</Text>
                  </View>
                  <TouchableOpacity onPress={() => setShowGoogleSetupModal(false)}>
                    <MaterialIcons name="close" size={20} color="rgba(20, 38, 62, 0.55)" />
                  </TouchableOpacity>
                </View>

                <View style={{ gap: 12, paddingVertical: 6 }}>
                  <Text style={{ fontSize: 13.5, color: "#334155", lineHeight: 20 }}>
                    Google Sign-In is completely integrated into MalikSe. To make it active with live Google accounts, follow these 4 steps in Google Cloud Console:
                  </Text>

                  <View style={styles.setupStepBox}>
                    <Text style={styles.setupStepTitle}>1. Google Cloud Console</Text>
                    <Text style={styles.setupStepText}>Go to console.cloud.google.com and select or create your project.</Text>
                  </View>

                  <View style={styles.setupStepBox}>
                    <Text style={styles.setupStepTitle}>2. OAuth Consent Screen</Text>
                    <Text style={styles.setupStepText}>Set User Type to "External", add App name "MalikSe" & your email.</Text>
                  </View>

                  <View style={styles.setupStepBox}>
                    <Text style={styles.setupStepTitle}>3. Create Web OAuth Client ID</Text>
                    <Text style={styles.setupStepText}>
                      Authorized JavaScript Origins: http://localhost:8082, http://localhost, https://malikse.com
                    </Text>
                  </View>

                  <View style={styles.setupStepBox}>
                    <Text style={styles.setupStepTitle}>4. Add to .env & Rebuild</Text>
                    <Text style={styles.setupStepText}>
                      Add VITE_GOOGLE_CLIENT_ID=your-client-id in website/.env and GOOGLE_SIGN_IN_CLIENT_ID (or GOOGLE_CLIENT_ID) in server/.env, then restart backend and run npm run build in website/.
                    </Text>
                  </View>

                  <View style={{ flexDirection: "row", gap: 10, marginTop: 8 }}>
                    <TouchableOpacity
                      style={styles.closeModalBtn}
                      onPress={() => setShowGoogleSetupModal(false)}
                      activeOpacity={0.85}
                    >
                      <Text style={styles.closeModalBtnText}>Close</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            </View>
          </Modal>

          {/* Full Global Website Footer */}
          <WebFooter />
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Bottom-Right Floating Toast Alerts (portaled to body above floating controls) */}
      {(!!successMessage || !!error) && (() => {
        const toastNode = (
          <View
            style={styles.toastStack}
            pointerEvents="box-none"
          >
            {!!successMessage && (
              <View
                style={styles.toastCard}
                accessibilityRole="text"
                aria-live="polite"
              >
                <View style={[styles.toastIconBadge, styles.toastIconSuccess]}>
                  <MaterialIcons name="check-circle" size={18} color="#4ADE80" />
                </View>
                <View style={styles.toastBody}>
                  <Text style={styles.toastTitleSuccess}>
                    {label("Success", "सफल")}
                  </Text>
                  <Text style={styles.toastMessage}>{successMessage}</Text>
                </View>
                <TouchableOpacity
                  onPress={() => setSuccessMessage("")}
                  accessibilityRole="button"
                  accessibilityLabel={label("Dismiss message", "संदेश बंद करें")}
                  style={styles.toastCloseBtn}
                  activeOpacity={0.75}
                >
                  <MaterialIcons name="close" size={15} color="#CBD5E1" />
                </TouchableOpacity>
              </View>
            )}

            {!!error && (
              <View
                style={styles.toastCard}
                accessibilityRole="alert"
                aria-live="assertive"
              >
                <View style={[styles.toastIconBadge, styles.toastIconError]}>
                  <MaterialIcons name="info-outline" size={18} color="#FCC61C" />
                </View>
                <View style={styles.toastBody}>
                  <Text style={styles.toastTitleError}>
                    {label("Notice", "सूचना")}
                  </Text>
                  <Text style={styles.toastMessage}>{error}</Text>
                </View>
                <TouchableOpacity
                  onPress={() => setError("")}
                  accessibilityRole="button"
                  accessibilityLabel={label("Dismiss alert", "चेतावनी बंद करें")}
                  style={styles.toastCloseBtn}
                  activeOpacity={0.75}
                >
                  <MaterialIcons name="close" size={15} color="#CBD5E1" />
                </TouchableOpacity>
              </View>
            )}
          </View>
        );
        return Platform.OS === "web" && typeof document !== "undefined"
          ? createPortal(toastNode, document.body)
          : toastNode;
      })()}
    </View>
  );
}

const font = FONT_BODY;
const fontDisplay = FONT_DISPLAY;

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#F7F4EC",
  },
  loadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F7F4EC",
  },
  keyboardScreen: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 0,
    flexGrow: 1,
  },

  /* Home-matched Deep Navy Hero Band with Sun Gold & Rotated Capsule Accents */
  heroBand: {
    backgroundColor: "#14263E",
    position: "relative",
    overflow: "hidden",
    minHeight: 112,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 74,
  },
  heroSunOrb: {
    position: "absolute",
    right: -84,
    top: -120,
    width: 280,
    height: 280,
    borderRadius: 140,
    backgroundColor: "#FCC61C",
  },
  heroCapsule: {
    position: "absolute",
    right: 140,
    top: -30,
    width: 100,
    height: 260,
    borderRadius: 50,
    backgroundColor: "#1C3556",
    transform: [{ rotate: "-30deg" }],
  },
  mobileHeroCopy: {
    position: "relative",
    zIndex: 2,
    maxWidth: 540,
    alignSelf: "center",
    width: "100%",
    gap: 8,
  },
  mobileHeroPill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255, 255, 255, 0.10)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.16)",
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
  },
  mobileHeroPillText: {
    fontFamily: font,
    fontSize: 10.5,
    fontWeight: "800",
    letterSpacing: 0.9,
    color: "#FCC61C",
  },
  mobileHeroTitle: {
    fontFamily: fontDisplay,
    fontSize: 27,
    fontWeight: "600",
    lineHeight: 32,
    letterSpacing: -0.5,
    color: "#FFFFFF",
  },

  /* Matching Content Grid to Modern Home Page (maxWidth: 1180) */
  content: {
    width: "100%",
    maxWidth: 1180,
    alignSelf: "center",
    paddingHorizontal: 20,
    paddingBottom: 12,
    position: "relative",
    zIndex: 10,
  },
  contentMobile: {
    paddingHorizontal: 14,
    paddingBottom: 0,
  },
  contentDesktopOverlap: {
    marginTop: -66,
  },
  contentMobileOverlap: {
    marginTop: -54,
  },

  /* Main Dual-Pane Auth Card */
  authCardWrapper: {
    width: "100%",
    alignItems: "center",
    marginBottom: 20,
  },
  authCard: {
    width: "100%",
    maxWidth: 1060,
    backgroundColor: "#FFFFFF",
    borderRadius: 32,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.08)",
    ...Platform.select({
      web: {
        boxShadow: "0 1px 0 rgba(20, 38, 62, 0.05), 0 24px 56px -24px rgba(12, 26, 44, 0.36)",
      },
      default: {
        shadowColor: "#14263E",
        shadowOffset: { width: 0, height: 12 },
        shadowOpacity: 0.14,
        shadowRadius: 24,
        elevation: 8,
      },
    }),
  },

  authCardDesktop: { flexDirection: "row", backgroundColor: "#14263E" },
  authCardMobile: { flexDirection: "column", borderRadius: 22 },

  /* Left Showcase Pane (Home Navy + Sun Gold Aesthetic, Desktop Only) */
  leftPane: {
    width: "46%",
    position: "relative",
    overflow: "hidden",
    backgroundColor: "#14263E",
  },
  leftPaneOverlay: {
    ...StyleSheet.absoluteFill as any,
    backgroundColor: "#14263E",
  },
  leftPaneSunOrb: {
    position: "absolute",
    right: -110,
    bottom: -110,
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: "#FCC61C",
    opacity: 0.14,
  },
  leftPaneCapsule: {
    position: "absolute",
    left: -50,
    top: -70,
    width: 140,
    height: 300,
    borderRadius: 70,
    backgroundColor: "#1C3556",
    transform: [{ rotate: "28deg" }],
  },
  leftPaneContent: {
    position: "relative",
    zIndex: 2,
    padding: 34,
    flex: 1,
    justifyContent: "space-between",
    gap: 18,
  },
  leftBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    alignSelf: "flex-start",
    backgroundColor: "rgba(255, 255, 255, 0.10)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.16)",
    paddingHorizontal: 12,
    paddingVertical: 5.5,
    borderRadius: 999,
    marginBottom: 16,
  },
  livePulseDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#34D399",
    ...Platform.select({
      web: {
        boxShadow: "0 0 8px #34D399",
      },
    }),
  },
  leftBadgeText: {
    fontFamily: font,
    fontSize: 10.5,
    fontWeight: "800",
    color: "#FCC61C",
    letterSpacing: 0.9,
  },
  leftHeading: {
    fontFamily: fontDisplay,
    fontSize: 30,
    fontWeight: "600",
    color: "#FFFFFF",
    lineHeight: 36,
    letterSpacing: -0.65,
    marginBottom: 10,
  },
  leftHeadingAccent: {
    color: "#FCC61C",
  },
  leftSubtext: {
    fontFamily: font,
    fontSize: 14,
    fontWeight: "500",
    color: "rgba(255, 255, 255, 0.74)",
    lineHeight: 22,
    marginBottom: 18,
  },

  /* Live Verification Audit Card (Frosted Glass over Deep Navy) */
  liveAuditCard: {
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.15)",
    borderRadius: 18,
    padding: 15,
    marginBottom: 14,
    ...Platform.select({
      web: {
        backdropFilter: "blur(14px)",
        boxShadow: "0 14px 30px -12px rgba(12, 26, 44, 0.45)",
      },
    }),
  },
  auditCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
    paddingBottom: 9,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.12)",
  },
  auditPropertyInfo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  auditPropertyTitle: {
    fontFamily: font,
    fontSize: 13,
    fontWeight: "800",
    color: "#FFFFFF",
    letterSpacing: -0.2,
  },
  auditStatusBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(255, 255, 255, 0.96)",
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 999,
  },
  auditStatusText: {
    fontFamily: font,
    fontSize: 11,
    fontWeight: "800",
    color: "#0B8A3E",
  },
  auditChecksList: {
    gap: 7,
    marginBottom: 10,
  },
  auditCheckRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  auditCheckIconWrap: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: "rgba(11, 138, 62, 0.25)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(110, 231, 183, 0.35)",
  },
  auditCheckText: {
    fontFamily: font,
    flex: 1,
    fontSize: 12,
    color: "rgba(255, 255, 255, 0.86)",
    lineHeight: 17,
    fontWeight: "500",
  },
  auditFooterPills: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingTop: 9,
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.12)",
  },
  auditPill: {
    backgroundColor: "#FFF1C0",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  auditPillText: {
    fontFamily: font,
    fontSize: 11,
    fontWeight: "800",
    color: "#14263E",
  },

  /* Login Compact Metrics Card (Home Floating Stats Ribbon Look on Navy) */
  loginMetricsCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.15)",
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 10,
    marginBottom: 16,
    ...Platform.select({
      web: {
        backdropFilter: "blur(12px)",
        boxShadow: "0 10px 24px -10px rgba(12, 26, 44, 0.4)",
      },
    }),
  },
  loginMetricItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  loginMetricValue: {
    fontFamily: font,
    fontSize: 20,
    fontWeight: "800",
    color: "#FCC61C",
    letterSpacing: -0.5,
    marginBottom: 2,
  },
  loginMetricLabel: {
    fontFamily: font,
    fontSize: 11.5,
    color: "rgba(255, 255, 255, 0.72)",
    fontWeight: "600",
    textAlign: "center",
  },
  loginMetricDivider: {
    width: 1,
    height: 28,
    backgroundColor: "rgba(255, 255, 255, 0.14)",
  },
  recoveryMetricItem: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 6,
  },
  recoveryMetricValue: {
    fontFamily: font,
    fontSize: 13.5,
    fontWeight: "800",
    color: "#FFFFFF",
    marginBottom: 1,
  },
  loginMetricTextBox: {
    marginLeft: 8,
  },
  compactTrustRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  compactTrustText: {
    fontFamily: font,
    fontSize: 12,
    color: "#FFFFFF",
    fontWeight: "700",
    letterSpacing: 0.15,
  },

  /* Pillars List (Home Why MalikSe Glass Cards + Sun Gold Icon Squares) */
  pillarsList: {
    gap: 9,
    marginBottom: 6,
  },
  pillarCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "rgba(255, 255, 255, 0.07)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.14)",
    borderRadius: 14,
    padding: 11,
    ...Platform.select({
      web: {
        backdropFilter: "blur(8px)",
      },
    }),
  },
  pillarIconBox: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: "#FCC61C",
    alignItems: "center",
    justifyContent: "center",
  },
  pillarTextBox: {
    flex: 1,
  },
  pillarTitle: {
    fontFamily: font,
    fontSize: 13.5,
    fontWeight: "800",
    color: "#FFFFFF",
    marginBottom: 1,
  },
  pillarDesc: {
    fontFamily: font,
    fontSize: 12,
    fontWeight: "500",
    color: "rgba(255, 255, 255, 0.68)",
    lineHeight: 17,
  },

  /* Left Trust Footer & Social Proof */
  leftTrustFooter: {
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.15)",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: 4,
  },
  socialProofRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  avatarStack: {
    flexDirection: "row",
    alignItems: "center",
  },
  avatarBubble: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: "#14263E",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarBubbleText: {
    fontFamily: font,
    fontSize: 11,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  socialProofTextBox: {
    flex: 1,
  },
  socialProofTitle: {
    fontFamily: font,
    fontSize: 12.5,
    fontWeight: "800",
    color: "#FFFFFF",
    marginBottom: 1,
  },
  socialProofSub: {
    fontFamily: font,
    fontSize: 11,
    color: "rgba(255, 255, 255, 0.68)",
    fontWeight: "500",
  },

  /* Right Form Pane (White Home Search-Console Surface) */
  rightPane: {
    position: "relative",
    overflow: "hidden",
    justifyContent: "center",
    backgroundColor: "#FFFEFB",
  },
  rightPaneDesktop: {
    width: "54%",
    paddingHorizontal: 36,
    paddingVertical: 32,
    borderTopLeftRadius: 32,
    borderBottomLeftRadius: 32,
  },
  rightPaneMobile: { width: "100%", paddingHorizontal: 17, paddingVertical: 22 },
  formAccentTop: {
    position: "absolute",
    top: -89,
    right: -74,
    width: 198,
    height: 168,
    borderRadius: 999,
    borderWidth: 20,
    borderColor: "rgba(252, 198, 28, 0.12)",
    transform: [{ rotate: "-22deg" }],
  },
  formAccentBottom: {
    position: "absolute",
    bottom: -118,
    left: -72,
    width: 220,
    height: 160,
    borderRadius: 999,
    backgroundColor: "rgba(252, 198, 28, 0.08)",
    transform: [{ rotate: "-18deg" }],
  },
  tabSelector: {
    flexDirection: "row",
    backgroundColor: "#F0EEE7",
    borderRadius: 999,
    padding: 4,
    marginBottom: 18,
    gap: 4,
  },
  tabButton: {
    flex: 1,
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 7,
    paddingVertical: 7,
    alignItems: "center",
    borderRadius: 999,
  },
  tabButtonActive: {
    backgroundColor: "#14263E",
    ...Platform.select({
      web: {
        boxShadow: "0 8px 16px -8px rgba(20, 38, 62, 0.55)",
      },
      default: {
        elevation: 2,
      },
    }),
  },
  tabButtonText: {
    fontFamily: font,
    fontSize: 13.5,
    textAlign: "center",
    fontWeight: "700",
    color: "#526174",
  },
  tabButtonTextActive: {
    fontFamily: font,
    color: "#FCC61C",
    fontWeight: "800",
  },

  /* Forgot Password Navigation Header */
  forgotHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 18,
  },
  backToSignInBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 7,
    paddingHorizontal: 11,
    borderRadius: 999,
    backgroundColor: "#F7F4EC",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.08)",
  },
  backToSignInBtnText: {
    fontFamily: font,
    fontSize: 12,
    fontWeight: "800",
    color: "#14263E",
  },
  forgotBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#FFF1C0",
    paddingVertical: 5,
    paddingHorizontal: 11,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(232, 174, 0, 0.35)",
  },
  forgotBadgeText: {
    fontFamily: font,
    fontSize: 11,
    fontWeight: "800",
    color: "#14263E",
  },

  /* Form Header */
  formHeader: {
    marginBottom: 20,
  },
  formTitle: {
    fontFamily: fontDisplay,
    fontSize: 32,
    lineHeight: 38,
    fontWeight: "600",
    color: "#14263E",
    letterSpacing: -0.5,
    marginBottom: 4,
  },
  formSubtitle: {
    fontFamily: font,
    fontSize: 13.5,
    fontWeight: "500",
    color: "#526174",
    lineHeight: 20,
  },

  /* Bottom-Right Floating Toast Alerts (MalikSe Navy Pill Card) */
  toastStack: {
    position: (Platform.OS === "web" ? "fixed" : "absolute") as any,
    right: 20,
    bottom: 20,
    zIndex: 2000,
    gap: 10,
    maxWidth: 380,
    width: "90%",
    alignItems: "flex-end",
  },
  toastCard: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#14263E",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.14)",
    paddingVertical: 13,
    paddingHorizontal: 15,
    shadowColor: "#091322",
    shadowOpacity: 0.28,
    shadowRadius: 26,
    shadowOffset: { width: 0, height: 12 },
    elevation: 12,
  },
  toastIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  toastIconSuccess: {
    backgroundColor: "rgba(74, 222, 128, 0.16)",
  },
  toastIconError: {
    backgroundColor: "rgba(252, 198, 28, 0.16)",
  },
  toastBody: {
    flex: 1,
    gap: 2,
    minWidth: 0,
  },
  toastTitleSuccess: {
    fontFamily: font,
    fontSize: 11.5,
    fontWeight: "800",
    color: "#86EFAC",
    letterSpacing: 0.3,
  },
  toastTitleError: {
    fontFamily: font,
    fontSize: 11.5,
    fontWeight: "800",
    color: "#FCC61C",
    letterSpacing: 0.3,
  },
  toastMessage: {
    fontFamily: font,
    fontSize: 13,
    lineHeight: 18.5,
    color: "rgba(248, 250, 252, 0.94)",
    fontWeight: "500",
  },
  toastCloseBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255, 255, 255, 0.10)",
    flexShrink: 0,
  },

  /* Fields */
  fieldsContainer: {
    gap: 14,
    marginBottom: 20,
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    fontFamily: font,
    fontSize: 12.5,
    fontWeight: "800",
    color: "#14263E",
    letterSpacing: 0.1,
  },
  requiredStar: {
    color: "#DC2626",
  },
  labelWithAction: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  forgotLink: {
    fontFamily: font,
    fontSize: 12,
    fontWeight: "700",
    color: "#14263E",
    textDecorationLine: "underline",
  },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#D6DEE8",
    borderRadius: 13,
    backgroundColor: "#FFFFFF",
    minHeight: 48,
    position: "relative",
    overflow: "hidden",
  },
  inputIcon: {
    paddingLeft: 14,
    paddingRight: 6,
  },
  countryCodeBadge: {
    backgroundColor: "#F7F4EC",
    paddingHorizontal: 13,
    paddingVertical: 12.5,
    borderRightWidth: 1,
    borderRightColor: "rgba(20, 38, 62, 0.12)",
  },
  countryCodeText: {
    fontFamily: font,
    fontSize: 13.5,
    fontWeight: "800",
    color: "#14263E",
  },
  textInput: {
    fontFamily: font,
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
    fontWeight: "600",
    color: "#14263E",
  },
  phoneInput: {
    paddingLeft: 12,
  },
  eyeBtn: {
    position: "absolute",
    right: 12,
    padding: 6,
  },
  selectChevron: {
    position: "absolute",
    right: 8,
    top: 0,
    bottom: 0,
    justifyContent: "center",
    alignItems: "center",
  },
  selectIcon: {
    paddingLeft: 10,
    paddingRight: 2,
  },
  formPairRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    alignItems: "flex-start",
  },
  roleHintText: {
    fontFamily: font,
    fontSize: 11,
    lineHeight: 15,
    color: "rgba(20, 38, 62, 0.58)",
    marginTop: 1,
  },

  /* Method Toggle Row (Mobile vs Email) */
  methodToggleRow: {
    flexDirection: "row",
    backgroundColor: "#F7F4EC",
    borderRadius: 999,
    padding: 3.5,
    marginBottom: 4,
    gap: 4,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.06)",
  },
  methodPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    minHeight: 40,
    paddingVertical: 6,
    paddingHorizontal: 6,
    borderRadius: 999,
    gap: 6,
  },
  methodPillActive: {
    backgroundColor: "#FFF2C4",
    borderWidth: 1,
    borderColor: "#E8CE83",
    ...Platform.select({
      web: {
        boxShadow: "0 2px 8px rgba(20, 38, 62, 0.08)",
      },
      default: {
        elevation: 2,
      },
    }),
  },
  methodPillText: {
    fontFamily: font,
    fontSize: 12.5,
    fontWeight: "600",
    color: "#526174",
  },
  methodPillTextActive: {
    fontFamily: font,
    color: "#14263E",
    fontWeight: "800",
  },

  /* OTP Step Styles */
  otpStepContainer: {
    gap: 14,
  },
  stubNoticeBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FFF1C0",
    borderWidth: 1,
    borderColor: "rgba(232, 174, 0, 0.35)",
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  stubNoticeText: {
    fontFamily: font,
    flex: 1,
    fontSize: 12,
    color: "#14263E",
    fontWeight: "700",
  },
  otpTextInput: {
    letterSpacing: 10,
    fontSize: 22,
    fontWeight: "800",
    textAlign: "center",
  },
  otpMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 6,
  },
  otpTimerText: {
    fontFamily: font,
    fontSize: 12,
    color: "rgba(20, 38, 62, 0.6)",
  },
  resendLink: {
    fontFamily: font,
    fontSize: 12,
    fontWeight: "800",
    color: "#14263E",
    textDecorationLine: "underline",
  },
  resendLinkDisabled: {
    color: "rgba(20, 38, 62, 0.38)",
    textDecorationLine: "none",
  },
  changeDetailsBtn: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    paddingVertical: 6,
    marginTop: -4,
  },
  changeDetailsText: {
    fontFamily: font,
    fontSize: 12,
    fontWeight: "700",
    color: "#14263E",
    textDecorationLine: "underline",
  },

  /* Submit Button (Home Page .btn-sun Sun Gold Pill CTA) */
  submitBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#FCC61C",
    borderRadius: 999,
    minHeight: 52,
    paddingVertical: 13,
    paddingHorizontal: 22,
    marginTop: 4,
    marginBottom: 8,
    ...Platform.select({
      web: {
        boxShadow: "0 14px 24px -12px rgba(232, 174, 0, 0.9), inset 0 1px 0 rgba(255, 255, 255, 0.5)",
        cursor: "pointer",
      },
      default: {
        elevation: 3,
      },
    }),
  },
  submitBtnDisabled: {
    opacity: 0.65,
  },
  submitBtnText: {
    fontFamily: font,
    fontSize: 15,
    fontWeight: "800",
    color: "#14263E",
  },

  /* Keep Signed In & OTP link */
  loginExtraRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
    marginTop: 2,
    flexWrap: "wrap",
    gap: 8,
  },
  keepSignedInWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  checkboxBox: {
    width: 18,
    height: 18,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: "rgba(20, 38, 62, 0.25)",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxBoxActive: {
    backgroundColor: "#14263E",
    borderColor: "#14263E",
  },
  keepSignedInText: {
    fontFamily: font,
    fontSize: 12.5,
    color: "#14263E",
    fontWeight: "600",
  },
  otpInsteadLink: {
    fontFamily: font,
    fontSize: 12.5,
    color: "#14263E",
    fontWeight: "800",
  },

  /* Fast Connect Divider */
  fastConnectDivider: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 18,
    marginBottom: 14,
  },
  fastConnectLine: {
    flex: 1,
    height: 1,
    backgroundColor: "rgba(20, 38, 62, 0.1)",
  },
  fastConnectText: {
    fontFamily: font,
    fontSize: 10.5,
    fontWeight: "800",
    color: "#526174",
    letterSpacing: 0.1,
  },

  /* Fast Connect Buttons */
  fastConnectRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 18,
  },
  googleBtn: {
    flex: 1,
    height: 46,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.12)",
    backgroundColor: "#FFFFFF",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    ...Platform.select({
      web: {
        cursor: "pointer",
        boxShadow: "0 1px 0 rgba(20, 38, 62, 0.04)",
      },
    }),
  },
  googleBtnText: {
    fontFamily: font,
    fontSize: 13.5,
    fontWeight: "700",
    color: "#14263E",
  },

  /* Switch Row */
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginBottom: 16,
    flexWrap: "wrap",
  },
  switchPromptText: {
    fontFamily: font,
    fontSize: 13,
    color: "rgba(20, 38, 62, 0.62)",
    fontWeight: "500",
  },
  switchActionText: {
    fontFamily: font,
    fontSize: 13,
    fontWeight: "800",
    color: "#14263E",
    textDecorationLine: "underline",
  },
  switchSecondaryText: {
    fontFamily: font,
    fontSize: 12.5,
    color: "rgba(20, 38, 62, 0.48)",
    fontWeight: "600",
  },

  /* Terms Acceptance Row (Create Account) */
  termsConsentRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    marginTop: 6,
    marginBottom: 14,
    paddingHorizontal: 2,
    width: "100%",
    ...Platform.select({
      web: {
        cursor: "pointer",
      },
    }),
  },
  termsCheckboxBox: {
    flexShrink: 0,
    marginTop: 0,
  },
  termsConsentText: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    fontFamily: font,
    fontSize: 12.5,
    lineHeight: 18,
    color: "rgba(20, 38, 62, 0.72)",
    textAlign: "left",
  },

  /* Legal Notice Row */
  legalNoticeRow: {
    marginTop: 12,
    marginBottom: 4,
    paddingHorizontal: 6,
  },
  legalNoticeText: {
    fontFamily: font,
    fontSize: 12,
    lineHeight: 18,
    color: "rgba(20, 38, 62, 0.68)",
    textAlign: "center",
  },
  legalNoticeLink: {
    fontFamily: font,
    fontWeight: "700",
    color: "#14263E",
    textDecorationLine: "underline",
  },

  /* Security Footnote */
  securityFootnote: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#F7F4EC",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.08)",
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 16,
    marginTop: 4,
  },
  securityFootnoteMobile: {
    borderRadius: 14,
    paddingVertical: 9,
    paddingHorizontal: 12,
    width: "100%",
  },
  securityText: {
    fontFamily: font,
    fontSize: 12,
    color: "#14263E",
    fontWeight: "700",
  },

  /* Google Setup Guidance Modal */
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(12, 26, 44, 0.62)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  modalContent: {
    backgroundColor: "#FFFFFF",
    borderRadius: 22,
    padding: 24,
    width: "100%",
    maxWidth: 520,
    gap: 12,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.08)",
    ...Platform.select({
      web: {
        boxShadow: "0 24px 48px -18px rgba(12, 26, 44, 0.36)",
      },
    }),
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(20, 38, 62, 0.08)",
    paddingBottom: 12,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "600",
    color: "#14263E",
    fontFamily: fontDisplay,
  },
  setupStepBox: {
    backgroundColor: "#FAF8F2",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.08)",
    borderRadius: 12,
    padding: 11,
    gap: 2,
  },
  setupStepTitle: {
    fontSize: 12.5,
    fontWeight: "800",
    color: "#14263E",
    fontFamily: font,
  },
  setupStepText: {
    fontSize: 12,
    color: "rgba(20, 38, 62, 0.68)",
    fontFamily: font,
    lineHeight: 16,
  },
  closeModalBtn: {
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 999,
    backgroundColor: "#14263E",
    alignItems: "center",
    justifyContent: "center",
    ...Platform.select({
      web: { cursor: "pointer" },
    }),
  },
  closeModalBtnText: {
    fontSize: 12.5,
    fontWeight: "800",
    color: "#FCC61C",
    fontFamily: font,
  },

  /* Under-Card Trust Assurance Cards */
  authTrustBar: {
    width: "100%",
    maxWidth: 1060,
    alignSelf: "center",
    marginBottom: 0,
  },
  authTrustBarDesktop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.06)",
    paddingVertical: 18,
    paddingHorizontal: 24,
    flexWrap: "wrap",
    gap: 16,
    ...Platform.select({
      web: {
        boxShadow: "0 1px 0 rgba(20, 38, 62, 0.04), 0 16px 34px -18px rgba(20, 38, 62, 0.24)",
      },
      default: {
        shadowColor: "#14263E",
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.06,
        shadowRadius: 14,
        elevation: 3,
      },
    }),
  },
  authTrustBarMobile: {
    flexDirection: "column",
    alignItems: "stretch",
    gap: 10,
  },
  authTrustItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  authTrustItemDesktop: {
    flex: 1,
    minWidth: 220,
  },
  authTrustItemMobile: {
    width: "100%",
    minWidth: 0,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.08)",
    paddingHorizontal: 14,
    paddingVertical: 13,
    ...Platform.select({
      web: {
        boxShadow: "0 1px 0 rgba(20, 38, 62, 0.04), 0 10px 24px -14px rgba(20, 38, 62, 0.24)",
      },
      default: {
        elevation: 2,
      },
    }),
  },
  authTrustIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: "#FFF1C0",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  authTrustTextBox: {
    flex: 1,
    minWidth: 0,
  },
  authTrustTitle: {
    fontFamily: font,
    fontSize: 13.5,
    fontWeight: "800",
    color: "#14263E",
    marginBottom: 2,
  },
  authTrustSub: {
    fontFamily: font,
    fontSize: 12,
    fontWeight: "500",
    color: "rgba(20, 38, 62, 0.58)",
    lineHeight: 16.5,
  },
  authTrustDivider: {
    width: 1,
    height: 36,
    backgroundColor: "rgba(20, 38, 62, 0.08)",
  },
  authDisclaimerWrap: {
    width: "100%",
    maxWidth: 1060,
    alignSelf: "center",
    marginTop: 16,
  },
});
