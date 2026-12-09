import React, { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import appIcon from "../../assets/images/icon.png";
import { getPlayStoreUrl } from "../../src/config/appPromo";
import { useAppPromo } from "../../src/hooks/useAppPromo";
import "./AppPromo.css";

export default function AppInstallSheet() {
  const { pathname } = useLocation();
  const { canShowInstallSheet, dismissSheet, trackView, trackClick } = useAppPromo(pathname);
  const [triggered, setTriggered] = useState(false);

  useEffect(() => {
    if (!canShowInstallSheet || triggered) return;

    const timer = window.setTimeout(() => {
      setTriggered(true);
    }, 8000);

    const onScroll = (event?: Event) => {
      const target = event?.target;
      let ratio = 0;

      if (target instanceof HTMLElement) {
        const scrollable = target.scrollHeight - target.clientHeight;
        if (scrollable > 0) ratio = target.scrollTop / scrollable;
      }

      const docEl = document.documentElement;
      const winScrollable = docEl.scrollHeight - window.innerHeight;
      if (winScrollable > 0) {
        ratio = Math.max(ratio, window.scrollY / winScrollable);
      }

      if (ratio >= 0.4) {
        setTriggered(true);
      }
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("scroll", onScroll, { passive: true, capture: true });

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("scroll", onScroll, true);
    };
  }, [canShowInstallSheet, triggered]);

  const visible = canShowInstallSheet && triggered;

  useEffect(() => {
    if (visible) {
      document.body.classList.add("malikse-app-sheet-open");
      trackView("sticky_mobile");
    } else {
      document.body.classList.remove("malikse-app-sheet-open");
    }
    return () => document.body.classList.remove("malikse-app-sheet-open");
  }, [visible, trackView]);

  if (!visible) return null;

  return (
    <div className="ap-sheet" role="region" aria-label="App promotion">
      <div className="ap-sheet-row">
        <img className="ap-sheet-icon" src={appIcon} alt="MalikSe" width={44} height={44} />
        <div className="ap-sheet-info">
          <strong>MalikSe app on Google Play</strong>
          <span>Faster search, instant alerts</span>
        </div>
      </div>
      <div className="ap-sheet-actions">
        <a
          className="ap-sheet-install"
          href={getPlayStoreUrl("sticky_mobile")}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => {
            trackClick("sticky_mobile", "android");
            dismissSheet();
          }}
        >
          Install
        </a>
        <button type="button" className="ap-sheet-dismiss" onClick={dismissSheet}>
          Not now
        </button>
      </div>
    </div>
  );
}
