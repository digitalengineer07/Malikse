import React from "react";
import { Link, useSearchParams } from "react-router-dom";
import { MaterialIcons } from "@/web/icons";
import AppHeader from "../components/AppHeader";
import BiharAreaConverter from "../components/BiharAreaConverter";
import BiharCorridors from "../components/BiharCorridors";
import GovernmentDisclaimerCard from "../components/GovernmentDisclaimerCard";
import LandChecks from "../components/LandChecks";
import WebFooter from "../components/WebFooter";
import { FONT_DISPLAY } from "../constants/typography";
import { t } from "../src/i18n/translations";
import { useLanguageStore } from "../src/store/languageStore";
import "./InsightsNextSteps.css";
import "./insights.css";

type InsightsTab = "rates" | "calculator" | "legal";

export default function InsightsScreen() {
  const { language, toggleLanguage } = useLanguageStore();
  const isHi = language === "hi";
  const [compactCorridors, setCompactCorridors] = React.useState(
    typeof window !== "undefined" ? window.innerWidth < 640 : false
  );

  React.useEffect(() => {
    const onResize = () => setCompactCorridors(window.innerWidth < 640);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get("tab");
  const activeMainTab: InsightsTab =
    tab === "calculator" || tab === "legal" ? tab : "rates";

  const setActiveMainTab = (next: InsightsTab) => {
    const params = new URLSearchParams(searchParams);
    if (next === "rates") params.delete("tab");
    else params.set("tab", next);
    setSearchParams(params, { replace: true, preventScrollReset: true });
  };

  const tabs: {
    id: InsightsTab;
    icon: React.ComponentProps<typeof MaterialIcons>["name"];
    label: string;
    shortLabel: string;
    caption: string;
  }[] = [
    {
      id: "rates",
      icon: "explore",
      label: t(language, "insights_tab_rates") || "Bihar Corridors",
      shortLabel: isHi ? "बिहार कॉरिडोर" : "Bihar Corridors",
      caption: isHi
        ? "प्रमुख विकास क्षेत्र व स्थानीय जाँच"
        : "Growth pockets & local record checks",
    },
    {
      id: "calculator",
      icon: "calculate",
      label: t(language, "insights_tab_calc") || "Area & budget",
      shortLabel: isHi ? "क्षेत्रफल गणक" : "Area Converter",
      caption: isHi
        ? "कट्ठा, धुर, डिसमिल, बीघा व वर्ग फ़ीट"
        : "Kattha, Dhur, Dismil, Bigha & Sq ft",
    },
    {
      id: "legal",
      icon: "verified-user",
      label: t(language, "insights_tab_legal") || "Due Diligence Guide",
      shortLabel: isHi ? "जाँच गाइड" : "Due Diligence",
      caption: isHi
        ? "स्वतंत्र जाँच और आधिकारिक स्रोत"
        : "Independent checks and sources",
    },
  ];

  return (
    <div className="ins-screen">
      <AppHeader showBack={false} />
      <div className="ins-scroll" data-testid="marketplace-page-scroll">
        <div className="ins-shell">
          <header className="ins-hero" aria-labelledby="insights-page-title">
            <div className="ins-wrap ins-hero-grid">
              <div className="ins-hero-copy">
                <span className="ins-eyebrow">
                  {isHi ? "बिहार भूमि संदर्भ" : "Bihar land reference"}
                </span>
                <h1 id="insights-page-title">
                  {t(language, "insights_page_title") || "Land Reference & Tools"}
                </h1>
                <p>
                  {t(language, "insights_page_subtitle") ||
                    "Bihar area unit converter, corridor explorer & official portal guide"}
                </p>
                <div className="ins-hero-actions">
                  <Link className="ins-hero-primary" to="/search?type=land">
                    {t(language, "insights_btn_explore") || "Browse listings"}
                    <MaterialIcons name="arrow-forward" size={17} color="#14263E" />
                  </Link>
                  <button
                    type="button"
                    className="ins-lang-btn"
                    onClick={toggleLanguage}
                    aria-label={isHi ? "Switch language to English" : "भाषा हिंदी में बदलें"}
                  >
                    <MaterialIcons name="translate" size={16} color="#FCC61C" />
                    {isHi ? "English" : "हिंदी"}
                  </button>
                </div>
              </div>

              <div className="ins-hero-stats" aria-label={isHi ? "संदर्भ आंकड़े" : "Reference facts"}>
                <div className="ins-fact">
                  <div className="ins-fact-head">
                    <span className="ins-fact-ico" aria-hidden="true">
                      <MaterialIcons name="place" size={16} color="#FCC61C" />
                    </span>
                    <span className="ins-fact-label">
                      {isHi ? "क्षेत्रफल गणक" : "Area converter"}
                    </span>
                  </div>
                  <div className="ins-fact-value">
                    <strong>7</strong>
                    <span>{isHi ? "इकाइयाँ" : "units"}</span>
                  </div>
                  <span className="ins-fact-note">
                    {isHi ? "स्थानीय माप की जाँच करें" : "Check local measurements"}
                  </span>
                </div>

                <div className="ins-fact">
                  <div className="ins-fact-head">
                    <span className="ins-fact-ico" aria-hidden="true">
                      <MaterialIcons name="straighten" size={16} color="#FCC61C" />
                    </span>
                    <span className="ins-fact-label">
                      {isHi ? "पटना कट्ठा संदर्भ" : "Patna Kattha reference"}
                    </span>
                  </div>
                  <div className="ins-fact-value">
                    <strong>1,361.25</strong>
                    <span>{isHi ? "वर्ग फ़ीट" : "sq ft"}</span>
                  </div>
                  <span className="ins-fact-note">
                    {isHi ? "स्थानीय माप अलग हो सकते हैं" : "Varies locally"}
                  </span>
                </div>
              </div>
            </div>
          </header>

          <main className="ins-main ins-wrap">
            <nav
              className="ins-tabs"
              aria-label={isHi ? "भूमि संदर्भ अनुभाग" : "Land reference sections"}
            >
              {tabs.map((item) => {
                const selected = activeMainTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`ins-tab ${selected ? "is-active" : ""}`}
                    aria-label={item.label}
                    aria-pressed={selected}
                    onClick={() => setActiveMainTab(item.id)}
                  >
                    <span className="ins-tab-ico" aria-hidden="true">
                      <MaterialIcons
                        name={item.icon}
                        size={20}
                        color={selected ? "#14263E" : "#8A6500"}
                      />
                    </span>
                    <span className="ins-tab-copy">
                      <strong className="ins-tab-label-full">{item.label}</strong>
                      <strong className="ins-tab-label-short" aria-hidden="true">
                        {item.shortLabel}
                      </strong>
                      <small>{item.caption}</small>
                    </span>
                  </button>
                );
              })}
            </nav>

            <div className="ins-disclosure">
              <GovernmentDisclaimerCard showEstimatesNote includeReraSource includeSurveySource compact variant="reference" />
            </div>

            <div className="ins-tab-panel">
              {activeMainTab === "rates" && (
                <BiharCorridors hindi={isHi} compact={compactCorridors} />
              )}
              {activeMainTab === "calculator" && (
                <BiharAreaConverter hindi={isHi} />
              )}
              {activeMainTab === "legal" && <LandChecks hindi={isHi} />}
            </div>

            <section className="insights-next" aria-labelledby="insights-next-title">
              <div className="insights-next-feature">
                <h2 id="insights-next-title" style={{ fontFamily: FONT_DISPLAY }}>
                  {isHi ? "बिहार में ज़मीन खोजें" : "Find land across Bihar"}
                </h2>
                <p>
                  {isHi
                    ? "समीक्षित प्लॉट नक्शे पर देखें।"
                    : "Browse reviewed plots on the map."}
                </p>
                <Link className="insights-next-primary" to="/search?type=land">
                  {isHi ? "नक्शा खोलें" : "Open the map"}
                  <MaterialIcons name="arrow-forward" size={18} color="#14263E" />
                </Link>
              </div>
              <div className="insights-next-links">
                <Link to="/listing-review-terms">
                  <span className="insights-next-icon" aria-hidden="true">
                    <MaterialIcons name="fact-check" size={19} color="#8A6500" />
                  </span>
                  <span>
                    <strong>
                      {isHi
                        ? "लिस्टिंग की समीक्षा कैसे होती है"
                        : "How listing review works"}
                    </strong>
                    <small>
                      {isHi
                        ? "जानें कौन जाँच करता है और आगे क्या होता है।"
                        : "See who reviews listings and what happens next."}
                    </small>
                  </span>
                  <span className="insights-next-arrow" aria-hidden="true">
                    <MaterialIcons name="arrow-forward" size={16} color="currentColor" />
                  </span>
                </Link>
                <Link to="/post">
                  <span className="insights-next-icon" aria-hidden="true">
                    <MaterialIcons name="add" size={19} color="#8A6500" />
                  </span>
                  <span>
                    <strong>
                      {isHi ? "अपनी प्रॉपर्टी पोस्ट करें" : "Post your property"}
                    </strong>
                    <small>
                      {isHi
                        ? "स्थान, फ़ोटो और प्रॉपर्टी की जानकारी जोड़ें।"
                        : "Add the location, photos, and property details."}
                    </small>
                  </span>
                  <span className="insights-next-arrow" aria-hidden="true">
                    <MaterialIcons name="arrow-forward" size={16} color="currentColor" />
                  </span>
                </Link>
              </div>
            </section>
          </main>
        </div>
        <WebFooter />
      </div>
    </div>
  );
}
