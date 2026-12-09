import React, { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { MaterialIcons } from "@/web/icons";
import appIcon from "../../assets/images/icon.png";
import googlePlayBadge from "../../assets/badges/google-play-badge.svg";
import {
  getAppStoreUrl,
  getPlayStoreUrl,
  IOS_APP_STORE_URL,
  IOS_STATUS,
} from "../../src/config/appPromo";
import { useAppPromo } from "../../src/hooks/useAppPromo";
import "./AppPromo.css";

export default function AppTopBar() {
  const { pathname } = useLocation();
  const {
    isIos,
    showTopBar,
    dismissTopBar,
    openNotifyModal,
    setTopBarMountedVisible,
    trackView,
    trackClick,
  } = useAppPromo(pathname);

  const isIosLive = IOS_STATUS === "live" && Boolean(IOS_APP_STORE_URL);
  const canRender = showTopBar && (!isIos || !isIosLive || Boolean(IOS_APP_STORE_URL));

  useEffect(() => {
    setTopBarMountedVisible(canRender);
    if (canRender) {
      trackView("topbar");
    }
    return () => setTopBarMountedVisible(false);
  }, [canRender, setTopBarMountedVisible, trackView]);

  if (!canRender) return null;

  return (
    <div className="ap-topbar" role="region" aria-label="App promotion">
      <div className="ap-topbar-inner">
        <div className="ap-topbar-main">
          <span className="ap-topbar-appicon" aria-hidden="true">
            <img src={appIcon} alt="" width={40} height={40} />
          </span>

          {isIos ? (
            isIosLive ? (
              <>
                <span className="ap-topbar-title">MalikSe is now on iPhone</span>
                <a
                  className="ap-topbar-cta"
                  href={getAppStoreUrl("topbar")}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackClick("topbar", "ios")}
                >
                  Download on App Store
                </a>
              </>
            ) : (
              <>
                <span className="ap-topbar-title">MalikSe iPhone app · Coming soon</span>
                <button
                  type="button"
                  className="ap-topbar-cta"
                  onClick={() => openNotifyModal("topbar")}
                >
                  Notify me
                </button>
              </>
            )
          ) : (
            <>
              <span className="ap-topbar-title">MalikSe is now on Android</span>
              <a
                className="ap-topbar-play"
                href={getPlayStoreUrl("topbar")}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Get it on Google Play"
                onClick={() => trackClick("topbar", "android")}
              >
                <img
                  src={googlePlayBadge}
                  alt="Get it on Google Play"
                  className="ap-topbar-play-img"
                  width={142}
                  height={42}
                />
              </a>
            </>
          )}
        </div>

        <button
          type="button"
          className="ap-topbar-close"
          aria-label="Dismiss app promotion"
          onClick={dismissTopBar}
        >
          <span className="ap-topbar-close-circle" aria-hidden="true">
            <MaterialIcons name="close" size={18} color="#14263E" />
          </span>
        </button>
      </div>
    </div>
  );
}
