import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FONT_DISPLAY } from "../constants/typography";
import { getWebsiteInsights, initialInsights } from "../src/services/websiteInsights";
import "./BiharCorridors.css";

const categories = [
  ["all", "All corridors", "सभी कॉरिडोर"],
  ["bihta", "Bihta", "बिहटा"],
  ["patna", "Patna core", "पटना शहर"],
  ["ringroad", "Ring road", "रिंग रोड"],
  ["rajgir", "Rajgir / Nalanda", "राजगीर / नालंदा"],
] as const;

export default function BiharCorridors({ hindi, compact }: { hindi: boolean; compact: boolean }) {
  const [category, setCategory] = useState<(typeof categories)[number][0]>("all");
  const [corridors, setCorridors] = useState(initialInsights.corridors);
  const copy = (en: string, hi: string) => hindi ? hi : en;
  const localize = (text: { en: string; hi: string }) => hindi && text.hi ? text.hi : text.en;
  const filtered = corridors.filter((item) => category === "all" || item.category === category);
  useEffect(() => {
    const controller = new AbortController();
    void getWebsiteInsights(controller.signal).then((content) => setCorridors(content.corridors)).catch(() => {});
    return () => controller.abort();
  }, []);

  return (
    <section className="bihar-corridors">
      <h2 style={{ fontFamily: FONT_DISPLAY }}>{copy("Bihar corridors", "बिहार के प्रमुख कॉरिडोर")}</h2>
      <div className="bihar-corridor-filters" role="group" aria-label={copy("Filter corridors", "कॉरिडोर फ़िल्टर")}>
        {categories.map(([id, en, hi]) => (
          <button type="button" key={id} aria-pressed={category === id} onClick={() => setCategory(id)}>{copy(en, hi)}</button>
        ))}
      </div>
      <div className="bihar-corridor-grid">
        {filtered.map((item) => (
          <article key={item.id}>
            <p className="bihar-corridor-location">{localize(item.district)}</p>
            <h3>{localize(item.name)}</h3>
            <p>{localize(item.catalyst)}</p>
            {compact ? (
              <details className="bihar-corridor-check">
                <summary>{copy("What to check", "क्या जाँचें")}</summary>
                <p>{localize(item.officialCheckNote)}</p>
              </details>
            ) : (
              <div className="bihar-corridor-check">
                <strong>{copy("What to check", "क्या जाँचें")}</strong>
                <p>{localize(item.officialCheckNote)}</p>
              </div>
            )}
            <footer>
              <Link to={item.listingDistrict ? `/search?district=${encodeURIComponent(item.listingDistrict)}` : "/search"}>
                {copy("Explore listings", "प्रॉपर्टी देखें")} <span aria-hidden="true">→</span>
              </Link>
              <a href="https://bhumijankari.bihar.gov.in/BiharPortal/Home.aspx" target="_blank" rel="noopener noreferrer">
                {copy("Official MVR", "आधिकारिक MVR")} ↗
              </a>
            </footer>
          </article>
        ))}
      </div>
      {filtered.length === 0 && <p>{copy("No corridors in this category.", "इस श्रेणी में कोई कॉरिडोर नहीं है।")}</p>}
    </section>
  );
}
