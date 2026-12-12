import { useEffect, useState } from "react";
import { FONT_DISPLAY } from "../constants/typography";
import { getWebsiteInsights, initialInsights } from "../src/services/websiteInsights";
import "./LandChecks.css";

export default function LandChecks({ hindi }: { hindi: boolean }) {
  const [content, setContent] = useState(initialInsights);
  const copy = (en: string, hi: string) => hindi ? hi : en;
  useEffect(() => {
    const controller = new AbortController();
    void getWebsiteInsights(controller.signal).then(setContent).catch(() => {});
    return () => controller.abort();
  }, []);

  return (
    <section className="land-checks">
      <h2 style={{ fontFamily: FONT_DISPLAY }}>{copy("Before you buy land", "ज़मीन खरीदने से पहले")}</h2>
      <ol>
        {content.guide.map((item, index) => (
          <li key={index}>
            <h3>{hindi && item.titleHi ? item.titleHi : item.title}</h3>
            <p>{hindi && item.bodyHi ? item.bodyHi : item.body}</p>
            <a href={item.source} target="_blank" rel="noopener noreferrer">
              {copy("Official source", "आधिकारिक स्रोत")} · {new URL(item.source).hostname} ↗
            </a>
          </li>
        ))}
      </ol>
      <article className="land-checks-market">
        <header>
          <strong>{copy("Market brief", "बाज़ार की जानकारी")}</strong>
          <time dateTime={content.market.date}>
            {new Intl.DateTimeFormat(hindi ? "hi-IN" : "en-IN", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(content.market.date))}
          </time>
        </header>
        <h3>{hindi && content.market.titleHi ? content.market.titleHi : content.market.title}</h3>
        <p>{hindi && content.market.bodyHi ? content.market.bodyHi : content.market.body}</p>
        <a href={content.market.source} target="_blank" rel="noopener noreferrer">{copy("Read the source", "स्रोत पढ़ें")} ↗</a>
      </article>
    </section>
  );
}
