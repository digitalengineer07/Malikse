import { useRef, useEffect, useId, useState, useCallback } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "@/web/navigation";
import playBadge from "./google-play.png";
import { getPlayStoreUrl, type AppPromoPlacement } from "../../src/config/appPromo";
import { useAppPromo } from "../../src/hooks/useAppPromo";
import { PhoneShowcase } from "./PhoneShowcase";
import {
  consumeHomeShowcasePopup,
  getHomeShowcaseBootSnapshot,
  isHomePathname,
  shouldOpenHomeShowcasePopup,
} from "../../src/utils/homeRefreshBoot";
import "./AppShowcase.css";

export { isHomePathname, shouldOpenHomeShowcasePopup };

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
export function StoreButtons({ placement = "home_section" }: { placement?: AppPromoPlacement }) {
  const { trackClick, openNotifyModal } = useAppPromo();
  return (
    <div className="bt">
      <a
        className="gp"
        href={getPlayStoreUrl(placement)}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => trackClick(placement, "android")}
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
        <button type="button" onClick={() => openNotifyModal(placement)}>
          <svg viewBox="0 0 24 24" style={{ width: "17px", height: "17px" }}>
            <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0" />
          </svg>
          Notify me
        </button>
      </div>
    </div>
  );
}

function ShowcaseCard({
  placement = "home_section",
  isModal = false,
  onClose,
}: {
  placement?: AppPromoPlacement;
  isModal?: boolean;
  onClose?: () => void;
}) {
  const heading = useId();
  const sectionRef = useRef<HTMLElement>(null);
  const { trackView } = useAppPromo();

  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      trackView(placement);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          trackView(placement);
          observer.disconnect();
        }
      },
      { threshold: 0.2 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [trackView, placement]);

  return (
    <div
      className={isModal ? "ms-showcase is-modal" : "ms-showcase"}
      role={isModal ? "dialog" : undefined}
      aria-modal={isModal ? true : undefined}
      aria-labelledby={isModal ? heading : undefined}
    >
      <section ref={sectionRef} className="promo" aria-labelledby={heading}>
        {isModal && onClose && (
          <button
            type="button"
            className="ms-showcase-close"
            aria-label="Close MalikSe app popup"
            onClick={onClose}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        )}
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
            Save listings, chat with the assigned team and get listing updates in
            the MalikSe app.
          </p>
          <FeatureCards />
          <StoreButtons placement={placement} />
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
              MalikSe reviewed listings
            </span>
            <span>
              <svg viewBox="0 0 24 24">
                <polyline points="5 12 10 17 19 7" />
              </svg>
              Map search
            </span>
          </div>
        </div>
        <PhoneShowcase />
      </section>
    </div>
  );
}

export default function AppShowcase() {
  const pathname = usePathname();
  const { notifyModalOpen } = useAppPromo(pathname);
  const [popupOpen, setPopupOpen] = useState<boolean>(() => {
    const boot = getHomeShowcaseBootSnapshot();
    const shouldOpen = shouldOpenHomeShowcasePopup({
      currentPathname: pathname || boot.initialPathname,
      initialPathname: boot.initialPathname,
      navigationType: boot.navigationType,
      hasConsumed: boot.hasConsumed,
      viewportWidth: typeof window !== "undefined" ? window.innerWidth : undefined,
    });
    if (shouldOpen) {
      consumeHomeShowcasePopup();
    }
    return shouldOpen;
  });

  const closePopup = useCallback(() => {
    consumeHomeShowcasePopup();
    setPopupOpen(false);
  }, []);

  useEffect(() => {
    if (!isHomePathname(pathname || "")) {
      setPopupOpen(false);
    }
  }, [pathname]);

  useEffect(() => {
    if (!popupOpen || typeof window === "undefined") return;
    const onResize = () => {
      if (window.innerWidth < 768) {
        setPopupOpen(false);
      }
    };
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [popupOpen]);

  useEffect(() => {
    if (!popupOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !notifyModalOpen) {
        e.preventDefault();
        closePopup();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [popupOpen, notifyModalOpen, closePopup]);

  return (
    <>
      <ShowcaseCard placement="home_section" />
      {popupOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="ms-showcase-backdrop"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) closePopup();
            }}
          >
            <ShowcaseCard placement="modal" isModal onClose={closePopup} />
          </div>,
          document.body,
        )}
    </>
  );
}
