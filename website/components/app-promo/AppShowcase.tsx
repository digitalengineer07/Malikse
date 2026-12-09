import { useRef, useEffect, useId } from "react";
import playBadge from "./google-play.png";
import { getPlayStoreUrl } from "../../src/config/appPromo";
import { useAppPromo } from "../../src/hooks/useAppPromo";
import { PhoneShowcase } from "./PhoneShowcase";
import "./AppShowcase.css";

export function FeatureCards() {
  return (
    <div className="fs">
      <div className="f">
        <div className="fi">
          <i>
            <svg viewBox="0 0 24 24">
              <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0" />
            </svg>
          </i>
          <h5>ALERTS</h5>
        </div>
        <p>Get price drop alerts</p>
      </div>
      <div className="f">
        <div className="fi">
          <i>
            <svg viewBox="0 0 24 24">
              <path d="M21 11.5a8.4 8.4 0 0 1-12.4 7.5L3 21l1.9-5.7A8.5 8.5 0 1 1 21 11.5z" />
            </svg>
          </i>
          <h5>CHAT</h5>
        </div>
        <p>Plan a site visit</p>
      </div>
      <div className="f">
        <div className="fi">
          <i>
            <svg viewBox="0 0 24 24">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <polyline points="9 12 11 14 15 10" />
            </svg>
          </i>
          <h5>STATUS</h5>
        </div>
        <p>Track verification</p>
      </div>
    </div>
  );
}
export function StoreButtons() {
  const { trackClick, openNotifyModal } = useAppPromo();
  return (
    <div className="bt">
      <a
        className="gp"
        href={getPlayStoreUrl("home_section")}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => trackClick("home_section", "android")}
      >
        <img
          src={playBadge}
          alt="Get it on Google Play"
          width="216"
          height="64"
        />
      </a>
      <div className="ios">
        <svg viewBox="0 0 24 24">
          <rect x="6" y="2" width="12" height="20" rx="3" />
          <path d="M11 18h2" />
        </svg>
        <div className="it">
          <b>iOS app</b>
          <span>Coming soon</span>
        </div>
        <button type="button" onClick={() => openNotifyModal("home_section")}>
          <svg viewBox="0 0 24 24" style={{ width: "17px", height: "17px" }}>
            <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0" />
          </svg>
          Notify me
        </button>
      </div>
    </div>
  );
}
export default function AppShowcase() {
  const heading = useId();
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
      { threshold: 0.2 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [trackView]);

  return (
    <div className="ms-showcase">
      <section ref={sectionRef} className="promo" aria-labelledby={heading}>
        <div>
          <span className="tag">
            <i></i>
            <svg viewBox="0 0 24 24">
              <rect x="6" y="2" width="12" height="20" rx="3" />
              <path d="M11 18h2" />
            </svg>
            MOBILE APP
          </span>
          <h2 className="disp" id={heading}>
            Find verified properties <em>on the go</em>
          </h2>
          <p className="lead">
            Save listings, chat with owners and get verification updates, all in
            the MalikSe app.
          </p>
          <FeatureCards />
          <StoreButtons />
          <div className="tr">
            <span>
              <svg viewBox="0 0 24 24">
                <polyline points="5 12 10 17 19 7" />
              </svg>
              Free to download
            </span>
            <span>
              <svg viewBox="0 0 24 24">
                <polyline points="5 12 10 17 19 7" />
              </svg>
              Verified listings only
            </span>
            <span>
              <svg viewBox="0 0 24 24">
                <polyline points="5 12 10 17 19 7" />
              </svg>
              0% brokerage
            </span>
          </div>
        </div>
        <PhoneShowcase />
      </section>
    </div>
  );
}
