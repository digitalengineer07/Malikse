import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import WebFooter from "./WebFooter";
import malikseLogo from "../assets/images/malikse-logo.png";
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
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    setMobileNavOpen(false);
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
      <header className="privacy-header-wrap">
        <div className="privacy-header">
          <div className="privacy-header-bar">
            <Link to="/home" className="privacy-brand" onClick={() => setMobileNavOpen(false)}>
              <span className="privacy-brand-mark" aria-hidden="true">
                <img
                  src={malikseLogo}
                  alt="MalikSe logo"
                  style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                />
              </span>
              <span className="privacy-brand-text">
                <strong>
                  Malik<span>Se</span>
                </strong>
                <small>VERIFIED DIRECT MARKETPLACE · AGHOMESINDIA</small>
              </span>
            </Link>

            <button
              type="button"
              className={`privacy-menu-toggle ${mobileNavOpen ? "is-open" : ""}`}
              aria-label={mobileNavOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileNavOpen}
              onClick={() => setMobileNavOpen((prev) => !prev)}
            >
              {mobileNavOpen ? (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              ) : (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <line x1="3" y1="6" x2="21" y2="6" />
                  <line x1="3" y1="12" x2="21" y2="12" />
                  <line x1="3" y1="18" x2="21" y2="18" />
                </svg>
              )}
            </button>
          </div>

          {mobileNavOpen && (
            <div
              className="privacy-nav-backdrop"
              aria-hidden="true"
              onClick={() => setMobileNavOpen(false)}
            />
          )}

          <nav aria-label="Privacy navigation" className={`privacy-nav ${mobileNavOpen ? "is-open" : ""}`}>
            <Link to="/home" className="privacy-nav-link" onClick={() => setMobileNavOpen(false)}>
              Home
            </Link>
            <Link
              to="/support"
              className={`privacy-nav-link ${pathname === "/support" ? "is-active" : ""}`}
              onClick={() => setMobileNavOpen(false)}
            >
              Support
            </Link>
            <Link
              to="/privacy-policy"
              className={`privacy-nav-link ${pathname === "/privacy-policy" ? "is-active" : ""}`}
              onClick={() => setMobileNavOpen(false)}
            >
              Privacy Policy
            </Link>
            <Link
              to="/terms-and-conditions"
              className={`privacy-nav-link ${pathname === "/terms-and-conditions" || pathname === "/terms" ? "is-active" : ""}`}
              onClick={() => setMobileNavOpen(false)}
            >
              Terms
            </Link>
            <Link
              to="/delete-account"
              className={`privacy-nav-link ${pathname === "/delete-account" ? "is-active" : ""}`}
              onClick={() => setMobileNavOpen(false)}
            >
              Delete Account
            </Link>
            <Link to="/search" className="privacy-nav-cta" onClick={() => setMobileNavOpen(false)}>
              Explore Properties
            </Link>
          </nav>
        </div>
      </header>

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
