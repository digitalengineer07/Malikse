import React, { useEffect, useRef } from "react";
import { MaterialIcons } from "@/web/icons";
import appPromoShowcase from "../../assets/images/app-promo-showcase.jpg";
import { useAppPromo } from "../../src/hooks/useAppPromo";
import AppBadges from "./AppBadges";
import AppQrCard from "./AppQrCard";
import "./AppPromo.css";

const BENEFITS = [
  {
    kicker: "Alerts",
    label: "Instant alerts for saved properties",
  },
  {
    kicker: "Direct chat",
    label: "Chat with owners and advisors",
  },
  {
    kicker: "Live status",
    label: "Track your listing verification",
  },
];

export default function AppPromoSection() {
  const sectionRef = useRef<HTMLElement>(null);
  const { trackView } = useAppPromo();

  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      trackView("home_section");
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          trackView("home_section");
          observer.disconnect();
        }
      },
      { threshold: 0.2 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [trackView]);

  return (
    <div className="ap-section-wrap">
      <section
        ref={sectionRef}
        className="ap-section"
        aria-labelledby="app-promo-heading"
      >
        <div className="ap-section-copy">
          <span className="ap-eyebrow">
            <span className="ap-eyebrow-dot" aria-hidden="true" />
            <MaterialIcons name="smartphone" size={14} color="#FCC61C" />
            MOBILE APP
          </span>

          <h2 id="app-promo-heading">
            Find verified properties <em>on the go</em>
          </h2>

          <p className="ap-section-sub">
            Save listings, chat with owners and get verification updates, all in the MalikSe app.
          </p>

          <ul className="ap-benefits">
            {BENEFITS.map((item) => (
              <li key={item.label}>
                <div className="ap-benefit-head">
                  <span className="ap-benefit-tick" aria-hidden="true">
                    <MaterialIcons name="check" size={14} color="#86EFAC" />
                  </span>
                  <span className="ap-benefit-kicker">{item.kicker}</span>
                </div>
                <span className="ap-benefit-text">{item.label}</span>
              </li>
            ))}
          </ul>

          <div className="ap-section-actions">
            <AppBadges placement="home_section" variant="dark" fullWidthPlayOnMobile />
          </div>
        </div>

        <div className="ap-section-stage">
          <div className="ap-showcase-frame">
            <img
              className="ap-showcase-img"
              src={appPromoShowcase}
              alt="MalikSe Android mobile app preview showing verified Patna properties and QR code to download"
              width={1200}
              height={896}
              loading="lazy"
              decoding="async"
            />
            <AppQrCard variant="overlay" />
          </div>
        </div>
      </section>
    </div>
  );
}
