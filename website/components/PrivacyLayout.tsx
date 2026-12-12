import React, { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import WebFooter from "./WebFooter";
import AppHeader from "./AppHeader";
import "../web/privacy.css";

const configuredPrivacyContact = (import.meta.env.VITE_PRIVACY_CONTACT_EMAIL || "").trim();
export const privacyContact =
  !configuredPrivacyContact ||
  /\.example$/i.test(configuredPrivacyContact) ||
  /^support@malikse\.in$/i.test(configuredPrivacyContact)
    ? "support@malikse.com"
    : configuredPrivacyContact;
export const placeholderContact = privacyContact.endsWith(".example");

export default function PrivacyLayout({
  title,
  eyebrow,
  lead,
  meta,
  children,
}: {
  title: string;
  eyebrow: string;
  lead?: string;
  meta?: string;
  children: React.ReactNode;
}) {
  const shell = useRef<HTMLDivElement>(null);
  const { pathname, hash } = useLocation();

  useEffect(() => {
    const pageTitle =
      pathname === "/listing-review-terms" ? "Listing Review Terms" :
      pathname === "/privacy-policy"
        ? "Privacy Policy"
        : pathname === "/support"
          ? "Help & Support"
          : pathname === "/terms-and-conditions" || pathname === "/terms"
            ? "Terms & Conditions"
            : "Delete Account";
    document.title = `${pageTitle} | MalikSe`;
    const target = hash ? document.getElementById(hash.slice(1)) : null;
    if (target) target.scrollIntoView({ behavior: "smooth" });
    else shell.current?.scrollTo(0, 0);
  }, [pathname, hash]);

  return (
    <div className="privacy-shell" ref={shell}>
      <AppHeader showBack={false} />

      <section className="privacy-hero">
        <div className="privacy-hero-orb" aria-hidden="true" />
        <div className="privacy-hero-capsule" aria-hidden="true" />
        <div className="privacy-hero-inner">
          <span className="privacy-eyebrow">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <polyline points="9 12 11 14 15 10" />
            </svg>
            {eyebrow}
          </span>
          <h1>{title}</h1>
          {!!lead && <p className="privacy-lead">{lead}</p>}
          {!!meta && <p className="privacy-meta">{meta}</p>}
        </div>
      </section>

      <main className="privacy-main">{children}</main>

      <WebFooter />
    </div>
  );
}
