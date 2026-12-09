import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { MaterialIcons } from "@/web/icons";
import { FONT_DISPLAY } from "../constants/typography";
import {
  getWebsiteInsights,
  initialInsights,
  type CorridorInsight,
} from "../src/services/websiteInsights";
import "./BiharCorridors.css";

const categories = [
  ["all", "All corridors", "सभी कॉरिडोर"],
  ["bihta", "Bihta", "बिहटा"],
  ["patna", "Patna core", "पटना शहर"],
  ["ringroad", "Ring road", "रिंग रोड"],
  ["rajgir", "Rajgir / Nalanda", "राजगीर / नालंदा"],
] as const;

const categoryIcons: Record<CorridorInsight["category"], string> = {
  bihta: "flight-takeoff",
  patna: "location-city",
  ringroad: "alt-route",
  rajgir: "account-balance",
};

const categoryLabels: Record<CorridorInsight["category"], { en: string; hi: string }> = {
  bihta: { en: "Bihta", hi: "बिहटा" },
  patna: { en: "Patna core", hi: "पटना शहर" },
  ringroad: { en: "Ring road", hi: "रिंग रोड" },
  rajgir: { en: "Rajgir / Nalanda", hi: "राजगीर / नालंदा" },
};

export default function BiharCorridors({ hindi, compact }: { hindi: boolean; compact: boolean }) {
  const [category, setCategory] = useState<(typeof categories)[number][0]>("all");
  const [corridors, setCorridors] = useState(initialInsights.corridors);
  const copy = (en: string, hi: string) => (hindi ? hi : en);
  const localize = (text: { en: string; hi: string }) => (hindi && text.hi ? text.hi : text.en);
  const filtered = corridors.filter((item) => category === "all" || item.category === category);

  useEffect(() => {
    const controller = new AbortController();
    void getWebsiteInsights(controller.signal)
      .then((content) => setCorridors(content.corridors))
      .catch(() => {});
    return () => controller.abort();
  }, []);

  return (
    <section className="bihar-corridors" aria-labelledby="bihar-corridors-title">
      <div className="bihar-corridors-head">
        <div className="bc-head-copy">
          <div className="bc-head-row">
            <h2 id="bihar-corridors-title" style={{ fontFamily: FONT_DISPLAY }}>
              {copy("Bihar corridors", "बिहार के प्रमुख कॉरिडोर")}
            </h2>
            <span className="bc-count-pill">
              {filtered.length}{" "}
              {filtered.length === 1
                ? copy("corridor", "कॉरिडोर")
                : copy("corridors", "कॉरिडोर")}
            </span>
          </div>
          <p className="bc-head-sub">
            {copy(
              "Key growth pockets across Bihar with direct listing links and official portal checks.",
              "बिहार के प्रमुख विकास क्षेत्र, प्रॉपर्टी लिस्टिंग व आधिकारिक पोर्टल जाँच के साथ।"
            )}
          </p>
        </div>

        <div
          className="bihar-corridor-filters"
          role="group"
          aria-label={copy("Filter corridors", "कॉरिडोर फ़िल्टर")}
        >
          {categories.map(([id, en, hi]) => (
            <button
              type="button"
              key={id}
              aria-pressed={category === id}
              onClick={() => setCategory(id)}
            >
              {copy(en, hi)}
            </button>
          ))}
        </div>
      </div>

      <div className="bihar-corridor-grid">
        {filtered.map((item) => {
          const iconName = categoryIcons[item.category] || "place";
          const catLabel = categoryLabels[item.category]
            ? localize(categoryLabels[item.category])
            : item.category;

          return (
            <article className="bc-card" key={item.id}>
              <div className="bc-card-head">
                <span className="bc-ico" aria-hidden="true">
                  <MaterialIcons name={iconName} size={22} color="currentColor" />
                </span>
                <div className="bc-title-group">
                  <p className="bihar-corridor-location">{localize(item.district)}</p>
                  <h3>{localize(item.name)}</h3>
                </div>
                <span className="bc-cat-pill">{catLabel}</span>
              </div>

              <div className="bc-catalyst">
                <span className="bc-catalyst-ico" aria-hidden="true">
                  <MaterialIcons name="trending-up" size={17} color="#8A6500" />
                </span>
                <p>{localize(item.catalyst)}</p>
              </div>

              {compact ? (
                <details className="bihar-corridor-check">
                  <summary>
                    <MaterialIcons name="fact-check" size={15} color="#8A6500" />
                    <span>{copy("What to check", "क्या जाँचें")}</span>
                  </summary>
                  <p>{localize(item.officialCheckNote)}</p>
                </details>
              ) : (
                <div className="bihar-corridor-check">
                  <div className="bc-check-head">
                    <span className="bc-check-title">
                      <MaterialIcons name="fact-check" size={15} color="#8A6500" />
                      <strong>{copy("What to check", "क्या जाँचें")}</strong>
                    </span>
                    <span className="bc-check-tag">{copy("Official check", "आधिकारिक जाँच")}</span>
                  </div>
                  <p>{localize(item.officialCheckNote)}</p>
                </div>
              )}

              <footer className="bc-footer">
                <Link
                  className="bc-cta-primary"
                  to={
                    item.listingDistrict
                      ? `/search?district=${encodeURIComponent(item.listingDistrict)}`
                      : "/search"
                  }
                >
                  <span>{copy("Explore listings", "प्रॉपर्टी देखें")}</span>
                  <span className="bc-cta-arrow" aria-hidden="true">
                    <MaterialIcons name="arrow-forward" size={14} color="currentColor" />
                  </span>
                </Link>
                <a
                  className="bc-cta-secondary"
                  href="https://bhumijankari.bihar.gov.in/BiharPortal/Home.aspx"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <span>{copy("Official MVR", "आधिकारिक MVR")}</span>
                  <MaterialIcons name="open-in-new" size={14} color="currentColor" />
                </a>
              </footer>
            </article>
          );
        })}
      </div>

      {filtered.length === 0 && (
        <p className="bc-empty">
          {copy("No corridors in this category.", "इस श्रेणी में कोई कॉरिडोर नहीं है।")}
        </p>
      )}
    </section>
  );
}
