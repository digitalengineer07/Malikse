import React from "react";
import { MaterialIcons } from "@/web/icons";
import googlePlayBadge from "../../assets/badges/google-play-badge.svg";
import {
  getAppStoreUrl,
  getPlayStoreUrl,
  IOS_APP_STORE_URL,
  IOS_STATUS,
  type AppPromoPlacement,
} from "../../src/config/appPromo";
import { useAppPromo } from "../../src/hooks/useAppPromo";
import "./AppPromo.css";

interface AppBadgesProps {
  placement: AppPromoPlacement;
  variant?: "dark" | "light";
  fullWidthPlayOnMobile?: boolean;
  showNotifyButton?: boolean;
}

export default function AppBadges({
  placement,
  variant = "dark",
  fullWidthPlayOnMobile = false,
  showNotifyButton = true,
}: AppBadgesProps) {
  const { isIos, openNotifyModal, trackClick } = useAppPromo();
  const playUrl = getPlayStoreUrl(placement);
  const appStoreUrl = getAppStoreUrl(placement);
  const isIosLive = IOS_STATUS === "live" && Boolean(IOS_APP_STORE_URL);

  return (
    <div
      className={`ap-badges ${variant === "dark" ? "is-dark" : "is-light"} ${
        fullWidthPlayOnMobile ? "is-full-mobile" : ""
      }`}
    >
      {/* Never show Play Store CTA to iPhone/iPad visitors */}
      {!isIos && (
        <a
          className="ap-play-link"
          href={playUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Get it on Google Play"
          onClick={() => trackClick(placement, "android")}
        >
          <img
            className="ap-play-badge-img"
            src={googlePlayBadge}
            alt="Get it on Google Play"
            width={156}
            height={46}
          />
        </a>
      )}

      {isIosLive ? (
        <a
          className="ap-ios-live-link"
          href={appStoreUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => trackClick(placement, "ios")}
        >
          <MaterialIcons name="phone-iphone" size={18} color="#14263E" />
          <span>Download for iPhone</span>
        </a>
      ) : (
        <div className={`ap-ios-capsule ${isIos ? "is-ios-primary" : ""}`}>
          <span
            className="ap-ios-pill"
            aria-label="iPhone app, coming soon"
            title="MalikSe for iPhone is in development"
          >
            <MaterialIcons
              name="phone-iphone"
              size={16}
              color={variant === "dark" ? "#FFFFFF" : "#14263E"}
            />
            <span>iPhone app</span>
            <span className="ap-ios-tag">Coming soon</span>
          </span>

          {showNotifyButton && (
            <button
              type="button"
              className={`ap-notify-btn ${isIos ? "ap-notify-btn--primary" : "ap-notify-btn--subtle"}`}
              onClick={() => openNotifyModal(placement)}
            >
              <MaterialIcons
                name="notifications-none"
                size={16}
                color={isIos ? "#14263E" : variant === "dark" ? "#FCC61C" : "#14263E"}
              />
              <span>Notify me</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
