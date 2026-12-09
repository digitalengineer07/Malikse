import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { MaterialIcons } from "@/web/icons";
import { useAuthStore } from "../src/store/authStore";
import { useAppPromo } from "../src/hooks/useAppPromo";
import AppBadges from "./app-promo/AppBadges";
import malikseLogo from "../assets/images/malikse-logo.png";
import "./WebFooter.css";

const categories = [
  ["Flats & Apartments", "flat"], ["Houses & Villas", "house"],
  ["Plots & Land", "land"], ["Commercial & Offices", "shop"],
];

const policies = [
  ["Privacy Policy", "/privacy-policy"],
  ["Terms & Conditions", "/terms-and-conditions"],
  ["Listing Review Terms", "/listing-review-terms"],
  ["Delete account", "/delete-account"],
];

const sources = [
  ["Bihar Land Records", "https://land.bihar.gov.in/landbihar/Default.aspx"],
  ["Registration & MVR", "https://bhumijankari.bihar.gov.in/BiharPortal/Home.aspx"],
  ["Bihar RERA", "https://rera.bihar.gov.in/"],
  ["Survey of India", "https://surveyofindia.gov.in/"],
];

const SCROLL_EDGE_TOLERANCE = 24;

export function resolveScrollArrowDirection(
  top: number,
  max: number,
  previous: "down" | "up" | null
): "down" | "up" | null {
  if (max < SCROLL_EDGE_TOLERANCE) return null;
  if (max - top <= SCROLL_EDGE_TOLERANCE) return "up";
  if (top <= SCROLL_EDGE_TOLERANCE) return "down";
  return previous ?? "down";
}

function findScrollableAncestor(startNode: HTMLElement | null): HTMLElement | null {
  let node = startNode?.parentElement ?? null;
  while (node && node !== document.body && node !== document.documentElement) {
    const overflowY = getComputedStyle(node).overflowY;
    if (/(auto|scroll|overlay)/.test(overflowY) && node.scrollHeight > node.clientHeight + 2) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

export function scrollTargetTo(container: HTMLElement | null, top: number, behavior: ScrollBehavior): void {
  if (!container) {
    window.scrollTo({ top, behavior });
    return;
  }
  // react-native-web ScrollView overrides instance .scrollTo({ x, y }) with a wrapper that ignores { top }.
  // Call native Element.prototype.scrollTo (or .scroll) so DOM { top, behavior } always works.
  if (typeof Element !== "undefined" && typeof Element.prototype.scrollTo === "function") {
    (Element.prototype.scrollTo as (options?: ScrollToOptions) => void).call(container, { top, behavior });
    return;
  }
  if (typeof container.scroll === "function") {
    container.scroll({ top, behavior });
    return;
  }
  container.scrollTop = top;
}

function FooterShortcut({ footer }: { footer: React.RefObject<HTMLElement | null> }) {
  const scroller = useRef<HTMLElement | null>(null);
  const [direction, setDirection] = useState<"down" | "up" | null>(null);

  useEffect(() => {
    const target = footer.current;
    if (!target) return;
    let frame = 0;

    function measure() {
      frame = 0;
      const el = footer.current;
      if (!el || !el.getClientRects().length) {
        setDirection(null);
        return;
      }
      const container = scroller.current && scroller.current.scrollHeight > scroller.current.clientHeight + 2
        ? scroller.current
        : findScrollableAncestor(el);
      scroller.current = container;
      const scrollEl = container ?? (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
      const top = container ? container.scrollTop : (window.scrollY ?? scrollEl.scrollTop);
      const clientHeight = container ? container.clientHeight : window.innerHeight;
      const max = Math.max(0, scrollEl.scrollHeight - clientHeight);
      setDirection((prev) => resolveScrollArrowDirection(top, max, prev));
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(measure);
    }
    function locateScroller() {
      scroller.current = findScrollableAncestor(footer.current);
      schedule();
    }
    const resize = new ResizeObserver(locateScroller);
    for (let node: HTMLElement | null = target; node; node = node.parentElement) resize.observe(node);
    locateScroller();
    document.addEventListener("scroll", schedule, { capture: true, passive: true });
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", locateScroller);
    return () => {
      resize.disconnect();
      document.removeEventListener("scroll", schedule, true);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", locateScroller);
      cancelAnimationFrame(frame);
    };
  }, [footer]);

  const root = document.getElementById("root");
  if (!direction || !root) return null;
  const up = direction === "up";
  const label = up ? "Scroll to top" : "Scroll to bottom";
  function jump(event: React.MouseEvent<HTMLButtonElement>) {
    const el = footer.current;
    if (!el) return;
    const container = scroller.current && scroller.current.scrollHeight > scroller.current.clientHeight + 2
      ? scroller.current
      : findScrollableAncestor(el);
    scroller.current = container;
    const scrollEl = container ?? (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
    const clientHeight = container ? container.clientHeight : window.innerHeight;
    const max = Math.max(0, scrollEl.scrollHeight - clientHeight);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const top = up ? 0 : max;
    scrollTargetTo(container, top, reduced ? "auto" : "smooth");
    if (!reduced) {
      event.currentTarget.animate(
        [{ scale: "1" }, { scale: ".87", offset: .35 }, { scale: "1.06", offset: .75 }, { scale: "1" }],
        { duration: 270, easing: "ease-out" }
      );
    }
  }
  return createPortal(
    <button className="malik-footer-jump" type="button" aria-label={label} title={label} data-direction={direction} onClick={jump}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 4v16m-7-7 7 7 7-7" />
      </svg>
    </button>, root
  );
}

export default function WebFooter() {
  const footer = useRef<HTMLElement>(null);
  const signedIn = useAuthStore(state => state.authState === "AUTHENTICATED");
  const { trackView } = useAppPromo();

  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia?.("(max-width: 767px)").matches) {
      return;
    }
    trackView("footer");
  }, [trackView]);

  const supportLink = (
    <Link to="/support" className="malik-footer-support">
      <MaterialIcons name="support-agent" size={18} color="#14263E" />
      Help &amp; Support
      <span aria-hidden="true">→</span>
    </Link>
  );

  return (
    <footer className="malik-footer" ref={footer}>
      <FooterShortcut footer={footer} />
      <div className="malik-footer-inner">
        <div className="malik-footer-grid">
          <div className="malik-footer-brand">
            <Link to="/home" className="malik-footer-wordmark">
              <img src={malikseLogo} alt="" width="40" height="40" />
              <span>Malik<span>Se</span></span>
            </Link>
            <p>Browse properties across Bihar, save your favourites, and connect with the MalikSe team assigned to a listing.</p>
            <div className="malik-footer-brand-support">{supportLink}</div>
          </div>

          <nav className="malik-footer-explore" aria-label="Explore properties">
            <h2>Explore</h2>
            {categories.map(([label, type]) => <Link key={type} to={`/search?type=${type}`}>{label}</Link>)}
          </nav>

          <nav aria-label="Property tools">
            <h2>Property tools</h2>
            <Link className="malik-footer-post-link" to={signedIn ? "/post" : "/login?returnTo=%2Fpost"}>Post a property</Link>
            <Link className="malik-footer-insights-link" to="/insights">Property insights</Link>
            <Link to="/kyc">Verify your identity</Link>
            <Link to="/saved">Saved properties</Link>
            <Link to="/messages">Property inquiries</Link>
          </nav>

          <nav aria-label="Legal and account">
            <h2>Legal &amp; account</h2>
            {policies.map(([label, path]) => <Link key={path} to={path}>{label}</Link>)}
          </nav>

          <div className="malik-footer-contact">
            <h2>Contact</h2>
            <address className="malik-footer-contact-item">
              <span aria-hidden="true"><MaterialIcons name="place" size={16} color="#fcc61c" /></span>
              <span>4th Floor, Om Ganga Complex<br />Saguna Danapur Station Road<br />Patna, 801503</span>
            </address>
            <a className="malik-footer-contact-item" href="mailto:support@malikse.com">
              <span aria-hidden="true"><MaterialIcons name="email" size={16} color="#fcc61c" /></span>
              <span>support@malikse.com</span>
            </a>
            <p className="malik-footer-contact-item">
              <span aria-hidden="true"><MaterialIcons name="schedule" size={16} color="#fcc61c" /></span>
              <span>Mon–Sat, 9 AM–7 PM IST</span>
            </p>
            <div className="malik-footer-contact-support">{supportLink}</div>
          </div>
        </div>

        <section className="ap-footer-bar" aria-label="Get the MalikSe app">
          <div className="ap-footer-copy">
            <h2>Get the MalikSe app</h2>
            <p>Browse verified listings and receive instant alerts on Android.</p>
          </div>
          <AppBadges placement="footer" variant="dark" />
        </section>

        <section className="malik-footer-disclosure" aria-label="Government disclaimer and official sources">
          <div>
            <h2>Independent marketplace</h2>
            <p>MalikSe, operated by AgHomesIndia, is a private real estate platform and does not represent a government entity. MalikSe has no affiliation with, authorization from, or endorsement by the Government of Bihar or the Government of India.</p>
          </div>
          <nav aria-label="Official government sources">
            <h2>Official government sources</h2>
            <div className="malik-footer-sources">
              {sources.map(([label, url]) => (
                <a key={url} href={url} target="_blank" rel="noopener noreferrer">
                  {label} <span aria-hidden="true">↗</span>
                </a>
              ))}
            </div>
          </nav>
        </section>

        <p className="malik-footer-copyright">© {new Date().getFullYear()} MalikSe, operated by AgHomesIndia. All rights reserved.</p>
      </div>
    </footer>
  );
}
