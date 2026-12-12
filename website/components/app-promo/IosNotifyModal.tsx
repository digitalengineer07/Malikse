import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import axios from "axios";
import { MaterialIcons } from "@/web/icons";
import api from "../../src/services/authService";
import { useAppPromo } from "../../src/hooks/useAppPromo";
import "./AppPromo.css";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function IosNotifyModal() {
  const { notifyModalOpen, notifySource, closeNotifyModal, trackNotifySubmit } = useAppPromo();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const modalRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!notifyModalOpen) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    setErrorMsg("");
    setSuccessMsg("");

    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 10);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeNotifyModal();
        return;
      }
      if (e.key === "Tab" && modalRef.current) {
        const focusable = Array.from(
          modalRef.current.querySelectorAll<HTMLElement>(
            'button:not(:disabled), input:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", onKeyDown);
      previousFocusRef.current?.focus?.();
    };
  }, [notifyModalOpen, closeNotifyModal]);

  if (!notifyModalOpen || typeof document === "undefined") return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = email.trim().toLowerCase();
    if (!cleaned || !EMAIL_RE.test(cleaned)) {
      setErrorMsg("Please enter a valid email address.");
      inputRef.current?.focus();
      return;
    }

    setBusy(true);
    setErrorMsg("");
    setSuccessMsg("");

    try {
      const response = await api.post("/api/app-waitlist", {
        email: cleaned,
        source: notifySource || "website",
      });
      trackNotifySubmit(notifySource || "website");
      setSuccessMsg(
        response.data?.message ||
          "You're on the list! We'll email you when the iOS app launches."
      );
      setEmail("");
    } catch (err) {
      if (axios.isAxiosError(err)) {
        if (err.response?.status === 429) {
          setErrorMsg("Too many attempts. Please wait a few minutes and try again.");
        } else {
          setErrorMsg(
            err.response?.data?.message || "Could not save your request. Please try again."
          );
        }
      } else {
        setErrorMsg("Could not save your request. Please try again.");
      }
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div
      className="ap-modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) closeNotifyModal();
      }}
    >
      <div
        ref={modalRef}
        className="ap-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ios-notify-title"
      >
        <div className="ap-modal-head">
          <div className="ap-modal-title-row">
            <span className="ap-modal-icon" aria-hidden="true">
              <MaterialIcons name="phone-iphone" size={22} color="#14263E" />
            </span>
            <h2 id="ios-notify-title">Get notified on iOS launch</h2>
          </div>
          <button
            type="button"
            className="ap-modal-close"
            aria-label="Close iOS waitlist dialog"
            onClick={closeNotifyModal}
          >
            <MaterialIcons name="close" size={20} color="#14263E" />
          </button>
        </div>

        <p className="ap-modal-desc">
          Enter your email below and we&apos;ll send a one-time notification as soon as MalikSe arrives on the App Store.
        </p>

        <form className="ap-modal-form" onSubmit={handleSubmit} noValidate>
          <div className="ap-modal-field">
            <label className="ap-modal-label" htmlFor="ios-waitlist-email">
              Email address
            </label>
            <input
              ref={inputRef}
              id="ios-waitlist-email"
              className="ap-modal-input"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (errorMsg) setErrorMsg("");
                if (successMsg) setSuccessMsg("");
              }}
              disabled={busy}
            />
          </div>

          {errorMsg && (
            <p className="ap-modal-status is-err" role="alert">
              {errorMsg}
            </p>
          )}

          {successMsg && (
            <p className="ap-modal-status is-ok" role="status">
              {successMsg}
            </p>
          )}

          <button type="submit" className="ap-modal-submit" disabled={busy}>
            <MaterialIcons name="notifications-active" size={18} color="#14263E" />
            <span>{busy ? "Saving..." : "Notify me"}</span>
          </button>
        </form>
      </div>
    </div>,
    document.body
  );
}
