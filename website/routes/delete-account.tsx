import React, { useEffect, useRef, useState } from "react";
import axios from "axios";
import { Link } from "react-router-dom";
import api from "../src/services/authService";
import { useAuthStore } from "../src/store/authStore";
import { clearUserAffinity } from "../src/services/recommendationEngine";
import PrivacyLayout, { privacyContact } from "../components/PrivacyLayout";

type Receipt = { reference: string; receipt: string; status: string };
type Challenge = { challengeId: string; channel: "email" | "mobile"; destination: string; expiresInSeconds?: number; resendAfterSeconds?: number };
const receiptKey = "malikse_deletion_receipt";
export default function DeleteAccount() {
  const user = useAuthStore(state => state.user);
  const identifier = user?.email || user?.mobile || "";
  const hasPassword = user?.hasPassword !== undefined ? user.hasPassword : !user?.isGoogleUser;
  const [verifyMode, setVerifyMode] = useState<"password" | "otp">(hasPassword ? "password" : "otp");
  const activeMode = hasPassword ? verifyMode : "otp";
  const [password, setPassword] = useState("");
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [otpCode, setOtpCode] = useState("");
  const [sendingOtp, setSendingOtp] = useState(false);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [confirmation, setConfirmation] = useState("");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const receiptContext = useRef(0);
  useEffect(() => {
    setVerifyMode(hasPassword ? "password" : "otp");
  }, [hasPassword, user?.id]);
  useEffect(() => {
    if (resendAt <= Date.now()) return;
    setNow(Date.now());
    const id = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= resendAt) clearInterval(id);
    }, 1000);
    return () => clearInterval(id);
  }, [resendAt]);
  useEffect(() => {
    try { sessionStorage.removeItem(receiptKey); } catch {}
    const unsubscribe = useAuthStore.subscribe((next, previous) => {
      if (next.user?.id === previous.user?.id) return;
      receiptContext.current++;
      setReceipt(null);
      setPassword("");
      setChallenge(null);
      setOtpCode("");
      setResendAt(0);
      setSendingOtp(false);
      setConfirmation("");
      setError("");
    });
    return () => { receiptContext.current++; unsubscribe(); };
  }, []);
  async function sendVerificationCode() {
    const session = useAuthStore.getState();
    if (!user || session.user?.id !== user.id || !session.accessToken) {
      setError("Sign in to the account you want to delete.");
      return;
    }
    if (sendingOtp || busy) return;
    setSendingOtp(true); setError("");
    const context = receiptContext.current;
    try {
      const { data } = await axios.post<Challenge>(`${api.defaults.baseURL}/account-deletion/challenge`, {}, {
        timeout: 20_000, headers: { Authorization: "Bearer " + session.accessToken },
      });
      if (receiptContext.current !== context) return;
      setChallenge(data);
      setOtpCode("");
      setNow(Date.now());
      setResendAt(Date.now() + (data.resendAfterSeconds || 60) * 1000);
    } catch (e) {
      if (receiptContext.current === context) {
        if (axios.isAxiosError(e) && e.response?.data?.retryAfterSeconds) {
          setNow(Date.now());
          setResendAt(Date.now() + Number(e.response.data.retryAfterSeconds) * 1000);
        }
        setError(axios.isAxiosError(e) ? e.response?.data?.message || "Could not send a verification code." : "Could not send a verification code.");
      }
    } finally {
      setSendingOtp(false);
    }
  }
  async function request(event: React.FormEvent) {
    event.preventDefault(); if (busy) return;
    const session = useAuthStore.getState();
    if (!user || session.user?.id !== user.id || !session.accessToken) { setError("Sign in to the account you want to delete."); return; }
    setBusy(true); setError("");
    const context = receiptContext.current;
    try {
      // Independent client: incorrect credentials must not trigger session refresh.
      const payload = activeMode === "password"
        ? { identifier, password, confirmation }
        : { identifier, challengeId: challenge?.challengeId || "", code: otpCode.trim(), confirmation };
      const { data } = await axios.post<Receipt>(`${api.defaults.baseURL}/account-deletion`, payload, { timeout: 20_000, headers: { Authorization: "Bearer " + session.accessToken } });
      if (receiptContext.current !== context) return;
      useAuthStore.getState().clearSession();
      setReceipt(data); setPassword(""); setChallenge(null); setOtpCode(""); setResendAt(0); setConfirmation("");
      clearUserAffinity();
      for (const key of ["malikse_user_affinity_v1", "malikse-resume-v1"]) { try { localStorage.removeItem(key); } catch {} }
    } catch (e) {
      if (receiptContext.current === context) setError(axios.isAxiosError(e) ? e.response?.data?.message || "Could not confirm the request. Retry safely with the same details." : "Could not request deletion.");
    }
    finally { setBusy(false); }
  }
  const resendWait = Math.max(0, Math.ceil((resendAt - now) / 1000));
  const otpReady = Boolean(challenge?.challengeId) && /^\d{6}$/.test(otpCode.trim());
  const canSubmit = !busy && confirmation === "DELETE" && Boolean(identifier.trim()) && (activeMode === "password" ? Boolean(password) : otpReady);
  async function refresh() {
    if (!receipt || busy) return; setBusy(true); setError("");
    const context = receiptContext.current;
    try {
      const { data } = await axios.post<Receipt>(`${api.defaults.baseURL}/account-deletion/status`, receipt, { timeout: 15_000 });
      if (receiptContext.current === context) setReceipt(data);
    } catch {
      if (receiptContext.current === context) setError("Could not check status. Keep your receipt and try again shortly.");
    }
    finally { setBusy(false); }
  }
  return (
    <PrivacyLayout
      title="Delete your MalikSe account"
      eyebrow="ACCOUNT & DATA CONTROL"
      lead="Sign in to your MalikSe account to verify ownership and request permanent deletion of your profile, listings, and uploaded files."
      meta="MalikSe powered by AgHomesIndia · Self-Service Account Deletion"
    >
      <div className="deletion-columns"><section className="deletion-card"><h2>What happens next</h2><ol><li><strong>Verify ownership.</strong> Confirm your signed-in account with your password or a 6-digit verification code sent to your verified email or mobile (including Google-signed accounts without a password).</li><li><strong>Access is disabled.</strong> Your listings leave public discovery when the request is accepted.</li><li><strong>Data is cleaned up.</strong> We remove eligible account data and stored files in the background.</li></ol><p>Accepted or token-paid deals must be completed or cancelled by assigned staff before cleanup. Unaccepted offers are cancelled. Limited deal records remain for other participants with your account link removed.</p><p>Read the <Link to="/privacy-policy#deletion">privacy and retention details</Link>. This action cannot be undone. Staff accounts must be handled by an administrator.</p><p>Need help with account deletion? Email <a href={`mailto:${privacyContact}`}>{privacyContact}</a>.</p></section>
      <section className="deletion-card">{receipt ? <div aria-live="polite"><p className="privacy-eyebrow">REQUEST RECEIVED</p><h2>{receipt.status === "completed" ? "Account cleanup complete" : receipt.status === "awaiting_deals" ? "Awaiting deal resolution" : "Deletion in progress"}</h2><p>{receipt.status === "awaiting_deals" ? "Your account is disabled. Assigned staff must close accepted or paid deals before cleanup can finish." : receipt.status === "completed" ? "Eligible data has been removed from the active application. See the privacy policy for retained records and backup limitations." : "Your account is disabled. Cleanup will begin shortly and retry automatically if interrupted."}</p><p>Request reference: <code>{receipt.reference}</code></p><details><summary>Save your private status receipt</summary><p>Keep both values private. This receipt permits status checks for this request.</p><pre className="receipt-json">{JSON.stringify(receipt, null, 2)}</pre></details><button className="privacy-button" disabled={busy} onClick={refresh}>{busy ? "Checking…" : "Check status"}</button></div> : !user ? <div style={{ display: "grid", gap: 12 }}><h2>Sign in required</h2><p>To protect your account from unauthorized deletion, sign in first with your registered mobile number, email, or Google account.</p><Link className="privacy-button" style={{ textAlign: "center", textDecoration: "none" }} to="/login">Sign in to delete your account</Link></div> : <form onSubmit={request}><h2>Confirm your request</h2><p>Signed-in account <strong>{identifier}</strong></p>{activeMode === "password" ? <><label htmlFor="deletion-password">Password</label><input id="deletion-password" required type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /><div style={{ display: "flex", flexWrap: "wrap", gap: 12, margin: "8px 0 14px" }}><Link to="/login">Forgot password? Go to sign in</Link><button type="button" onClick={() => { setError(""); setVerifyMode("otp"); }} style={{ background: "none", border: 0, padding: 0, color: "#14263E", fontWeight: 700, textDecoration: "underline", cursor: "pointer", fontSize: 13.5 }}>Verify with email/SMS code instead</button></div></> : <div style={{ display: "grid", gap: 8, marginBottom: 14 }}><p style={{ margin: 0 }}>{user?.isGoogleUser && !hasPassword ? "Google-signed account: request a 6-digit code to your verified email or mobile to confirm deletion." : "Verify ownership with a 6-digit code sent to your verified email or mobile."}</p><button type="button" className="privacy-button" style={{ background: "#FFF1C0", color: "#14263E" }} disabled={busy || sendingOtp || resendWait > 0} onClick={() => { void sendVerificationCode(); }}>{sendingOtp ? "Sending code…" : challenge ? (resendWait > 0 ? `Resend code in ${resendWait}s` : "Resend verification code") : "Send verification code"}</button>{challenge && <><p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: "#1B5E3F" }}>6-digit code sent to {challenge.destination}</p><label htmlFor="deletion-otp">6-digit verification code</label><input id="deletion-otp" required inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="one-time-code" placeholder="123456" value={otpCode} onChange={e => setOtpCode(e.target.value.replace(/[^0-9]/g, ""))} /></>}{hasPassword && <button type="button" onClick={() => { setError(""); setVerifyMode("password"); }} style={{ justifySelf: "start", background: "none", border: 0, padding: 0, color: "#14263E", fontWeight: 700, textDecoration: "underline", cursor: "pointer", fontSize: 13.5 }}>Use password instead</button>}</div>}<label htmlFor="deletion-confirm">Type DELETE to confirm</label><input id="deletion-confirm" required pattern="DELETE" autoComplete="off" value={confirmation} onChange={e => setConfirmation(e.target.value)} /><button className="privacy-button privacy-danger" disabled={!canSubmit}>{busy ? "Submitting…" : "Request account deletion"}</button><Link className="privacy-cancel" to="/profile">Keep my account</Link></form>}{error && <p className="privacy-error" role="alert">{error}</p>}</section></div>
    </PrivacyLayout>
  );
}
