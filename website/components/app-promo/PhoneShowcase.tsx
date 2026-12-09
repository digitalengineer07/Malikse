import { type CSSProperties, useId, useRef } from "react";
import qrImage from "./play-qr.svg";
import {
  BrowseScreen,
  ChatScreen,
  VerifyScreen,
  AlertsScreen,
} from "./AppScreens";
import { useParallax, usePhoneAutoplay } from "./showcaseHooks";

const screens = [BrowseScreen, ChatScreen, VerifyScreen, AlertsScreen];
const labels = [
  <>
    <svg viewBox="0 0 24 24">
      <path d="M3 11l9-8 9 8v10H3z" />
    </svg>
    Browse
  </>,
  <>
    <svg viewBox="0 0 24 24">
      <path d="M21 11.5a8.4 8.4 0 0 1-12.4 7.5L3 21l1.9-5.7A8.5 8.5 0 1 1 21 11.5z" />
    </svg>
    Chat
  </>,
  <>
    <svg viewBox="0 0 24 24">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <polyline points="9 12 11 14 15 10" />
    </svg>
    Verify
  </>,
  <>
    <svg viewBox="0 0 24 24">
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0" />
    </svg>
    Alerts
  </>,
];

export function PhoneShowcase() {
  const uid = useId();
  const wrapper = useRef<HTMLDivElement>(null);
  const tabs = useRef<HTMLDivElement>(null);
  const { index, cycle, select, advance } = usePhoneAutoplay(screens.length);
  useParallax(wrapper);
  return (
    <div
      className="vw"
      ref={wrapper}
      role="group"
      aria-label="MalikSe app preview"
    >
      <div className="stage">
        <div aria-hidden="true">
          <div
            className="par"
            style={{ "--d": "-6", inset: "0" } as CSSProperties}
          >
            <div className="halo"></div>
            <div className="ring r1"></div>
            <div className="ring r2"></div>
            <span className="dot" style={{ left: "92px", top: "150px" }}></span>
            <span
              className="dot"
              style={{
                right: "80px",
                bottom: "190px",
                width: "8px",
                height: "8px",
              }}
            ></span>
          </div>

          <div className="phone">
            <div className="scr">
              <div className="isl"></div>
              <div className="sb">
                <span>9:41</span>
                <span>5G ▮▮▮</span>
              </div>
              {screens.map((Screen, i) => (
                <div key={i} className={i === index ? "sc on" : "sc"}>
                  <Screen />
                </div>
              ))}
              <div className="tb">
                <span className="on">
                  <b>
                    <svg viewBox="0 0 24 24">
                      <path d="M3 11l9-8 9 8v10H3z" />
                    </svg>
                  </b>
                  Home
                </span>
                <span>
                  <svg viewBox="0 0 24 24">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M15 9l-2 5-5 2 2-5z" />
                  </svg>
                  Explore
                </span>
                <span>
                  <svg viewBox="0 0 24 24">
                    <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8z" />
                  </svg>
                  Saved
                </span>
                <span>
                  <svg viewBox="0 0 24 24">
                    <path d="M21 11.5a8.4 8.4 0 0 1-12.4 7.5L3 21l1.9-5.7A8.5 8.5 0 1 1 21 11.5z" />
                  </svg>
                  Chat
                </span>
              </div>
            </div>
          </div>

          <div
            className="par"
            style={
              { "--d": "16", left: "-14px", top: "112px" } as CSSProperties
            }
          >
            <div className="fl">
              <span className="ic">
                <svg viewBox="0 0 24 24">
                  <polyline points="5 12 10 17 19 7" />
                </svg>
              </span>
              <div>
                <b>Advisor verified</b>
                <small>Khata &amp; Jamabandi checked</small>
              </div>
            </div>
          </div>
          <div
            className="par"
            style={{ "--d": "26", right: "-6px", top: "62px" } as CSSProperties}
          >
            <div className="fl y" style={{ animationDelay: "-1.5s" }}>
              <span className="ic">
                <svg viewBox="0 0 24 24">
                  <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0" />
                </svg>
              </span>
              <div>
                <b>
                  New match for you <em className="now">now</em>
                </b>
                <small>3 BHK · Danapur · ₹45 Lakh</small>
              </div>
            </div>
          </div>
          <div
            className="par"
            style={{ "--d": "20", left: "-6px", top: "402px" } as CSSProperties}
          >
            <div className="fl n" style={{ animationDelay: "-3s" }}>
              <span className="ic">
                <svg viewBox="0 0 24 24">
                  <rect x="3" y="4" width="18" height="17" rx="3" />
                  <path d="M3 10h18M8 2v4M16 2v4" />
                </svg>
              </span>
              <div>
                <b>Site visit confirmed</b>
                <small>Tomorrow · 11:00 am</small>
              </div>
            </div>
          </div>
          <div
            className="par"
            style={
              { "--d": "12", right: "-10px", top: "292px" } as CSSProperties
            }
          >
            <div className="fl qrc" style={{ animationDelay: "-2s" }}>
              <span className="a">ANDROID APP</span>
              <img src={qrImage} width="104" height="104" alt="" />
              <b>Scan to download</b>
              <small>Point phone camera</small>
            </div>
          </div>
        </div>
        <div
          className="tabs"
          ref={tabs}
          role="tablist"
          aria-label="App screens"
        >
          {labels.map((label, i) => (
            <button
              type="button"
              role="tab"
              key={i}
              id={uid + i}
              aria-selected={index === i}
              tabIndex={index === i ? 0 : -1}
              onClick={() => select(i)}
              onKeyDown={(e) => {
                const next = (
                  {
                    ArrowLeft: (i + 3) % 4,
                    ArrowRight: (i + 1) % 4,
                    Home: 0,
                    End: 3,
                  } as Record<string, number>
                )[e.key];
                if (next === undefined) return;
                e.preventDefault();
                select(next);
                tabs.current?.querySelectorAll("button")[next].focus();
              }}
            >
              {label}
            </button>
          ))}
          <span className="track" aria-hidden="true">
            <span key={cycle} className="pgb run" onAnimationEnd={advance} />
          </span>
        </div>
      </div>
    </div>
  );
}
