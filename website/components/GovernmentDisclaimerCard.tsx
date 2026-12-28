import React, { useId, useState } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { MaterialIcons } from "@/web/icons";
import { FONT_BODY, FONT_DISPLAY } from "../constants/typography";
import {
  GOVERNMENT_DISCLAIMER,
  OFFICIAL_GOV_SOURCES,
  type OfficialGovSource,
} from "../src/constants/governmentDisclosure";
import { useLanguageStore } from "../src/store/languageStore";
import "./GovernmentDisclaimerCard.css";

interface GovernmentDisclaimerCardProps {
  compact?: boolean;
  includeSurveySource?: boolean;
  includeReraSource?: boolean;
  showEstimatesNote?: boolean;
  variant?: "default" | "showcase" | "reference";
}

const PORTAL_META: Record<
  OfficialGovSource["id"],
  { icon: string; desc: { en: string; hi: string } }
> = {
  biharbhumi: {
    icon: "description",
    desc: {
      en: "Khata, Khesra, Jamabandi & mutation",
      hi: "खाता, खेसरा, जमाबंदी व दाखिल-खारिज",
    },
  },
  enibandhan: {
    icon: "fact-check",
    desc: {
      en: "Registry, certified copies & EC",
      hi: "रजिस्ट्री, प्रमाणित प्रतियाँ व भार प्रमाण पत्र",
    },
  },
  rera: {
    icon: "apartment",
    desc: {
      en: "Project & agent registration checks",
      hi: "प्रोजेक्ट और एजेंट पंजीकरण जांच",
    },
  },
  survey: {
    icon: "map",
    desc: {
      en: "General map reference portal",
      hi: "सामान्य मानचित्र संदर्भ पोर्टल",
    },
  },
};

/** Website non-government entity disclaimer and clickable official .gov.in source links. */
export default function GovernmentDisclaimerCard({
  compact = false,
  includeSurveySource = false,
  includeReraSource = false,
  showEstimatesNote = false,
  variant = "default",
}: GovernmentDisclaimerCardProps) {
  const language = useLanguageStore((state) => state.language);
  const { width } = useWindowDimensions();
  const lang = language === "hi" ? "hi" : "en";
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();

  const sources: OfficialGovSource[] = OFFICIAL_GOV_SOURCES.filter((item) => {
    if (item.id === "survey") return includeSurveySource;
    if (item.id === "rera") return includeReraSource;
    return true;
  });

  const shortHost = (url: string) => url.replace(/^https?:\/\/(?:www\.)?([^/]+).*$/, "$1");

  if (variant === "showcase") {
    const isWide = width >= 820;
    return (
      <View style={styles.showcaseCard}>
        <View pointerEvents="none" style={styles.showcaseOrb} />
        <View style={[styles.showcaseLayout, isWide && styles.showcaseLayoutWide]}>
          <View style={styles.showcaseCopyWrap}>
            <View style={styles.showcaseHeaderRow}>
              <View style={styles.showcaseIconBadge}>
                <MaterialIcons name="info-outline" size={19} color="#14263E" />
              </View>
              <View style={styles.showcaseTextCol}>
                <Text style={styles.showcaseHeadline}>{GOVERNMENT_DISCLAIMER.title[lang]}</Text>
                <Text style={styles.showcaseSub}>
                  {lang === "hi"
                    ? "लेनदेन से पहले आधिकारिक पोर्टल पर भूमि अभिलेखों की स्वतंत्र जाँच करें।"
                    : "Always verify land records independently on official portals before transacting."}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded }}
                  onPress={() => setExpanded((value) => !value)}
                  style={styles.showcaseToggleBtn}
                >
                  <Text style={styles.showcaseToggleText}>
                    {expanded
                      ? lang === "hi" ? "विवरण छिपाएँ" : "Hide full notice"
                      : lang === "hi" ? "पूरा विवरण पढ़ें" : "Read full notice"}
                  </Text>
                  <MaterialIcons name={expanded ? "expand-less" : "expand-more"} size={15} color="#FCC61C" />
                </Pressable>
              </View>
            </View>
            {expanded && <Text style={styles.showcaseBody}>{GOVERNMENT_DISCLAIMER.body[lang]}</Text>}
          </View>

          <View style={[styles.showcaseSourcesCol, isWide && styles.showcaseSourcesColWide]}>
            <Text style={styles.showcaseSourcesLabel}>
              {lang === "hi" ? "आधिकारिक सरकारी स्रोत" : "Official government sources"}
            </Text>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: width >= 540 ? "repeat(2, minmax(0, 1fr))" : "1fr",
                gap: 10,
                width: "100%",
              }}
            >
              {sources.map((source) => (
                <a
                  key={source.id}
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={source.label[lang]}
                  aria-label={`${source.label[lang]} (${source.url})`}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    padding: "10px 14px",
                    borderRadius: 12,
                    backgroundColor: "rgba(255, 255, 255, 0.06)",
                    border: "1px solid rgba(255, 255, 255, 0.14)",
                    textDecoration: "none",
                    fontFamily: FONT_BODY,
                    minWidth: 0,
                  }}
                >
                  <span style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
                    <span
                      style={{
                        color: "#FFFFFF",
                        fontFamily: FONT_BODY,
                        fontSize: 13,
                        fontWeight: 600,
                        lineHeight: "17px",
                      }}
                    >
                      {source.topic[lang]}
                    </span>
                    <span
                      style={{
                        color: "#FCC61C",
                        fontFamily: FONT_BODY,
                        fontSize: 11.5,
                        fontWeight: 500,
                        lineHeight: "15px",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {shortHost(source.url)}
                    </span>
                  </span>
                  <MaterialIcons name="north-east" size={15} color="#FCC61C" />
                </a>
              ))}
            </div>
          </View>
        </View>
      </View>
    );
  }

  return (
    <div className="gdc-shell">
      <aside
        aria-label={
          lang === "hi"
            ? "सरकारी अस्वीकरण और स्रोत"
            : "Government disclaimer and official sources"
        }
        className={`gdc-card${compact ? " is-compact" : ""}`}
      >
        <div className="gdc-ring" aria-hidden="true" />

        <div className="gdc-head">
          <div className="gdc-head-main">
            <span className="gdc-badge" aria-hidden="true">
              <MaterialIcons name="info-outline" size={22} color="#ffc21a" />
            </span>

            <div className="gdc-copy">
              <div className="gdc-tag-row">
                <span className="gdc-tag">
                  {lang === "hi" ? "सरकारी संस्था नहीं" : "Private Marketplace"}
                </span>
              </div>
              <h3 className="gdc-title">{GOVERNMENT_DISCLAIMER.title[lang]}</h3>
              <p className="gdc-sub">
                {lang === "hi"
                  ? "लेनदेन से पहले आधिकारिक सरकारी पोर्टल पर भूमि अभिलेखों की स्वतंत्र जाँच करें।"
                  : "Always verify land records independently on official portals before transacting."}
              </p>
            </div>
          </div>

          <button
            type="button"
            className={`gdc-toggle-btn${expanded ? " is-open" : ""}`}
            aria-expanded={expanded}
            aria-controls={panelId}
            onClick={() => setExpanded((value) => !value)}
          >
            <span>
              {expanded
                ? lang === "hi" ? "विवरण छिपाएँ" : "Hide notice"
                : lang === "hi" ? "पूरा विवरण पढ़ें" : "Read full notice"}
            </span>
            <span className={`gdc-toggle-icon${expanded ? " is-open" : ""}`} aria-hidden="true">
              <MaterialIcons
                name="expand-more"
                size={18}
                color={expanded ? "#ffc21a" : "#14213d"}
              />
            </span>
          </button>
        </div>

        {expanded && (
          <div id={panelId} className="gdc-expand-panel">
            <p className="gdc-body">{GOVERNMENT_DISCLAIMER.body[lang]}</p>
            {showEstimatesNote && (
              <p className="gdc-note">{GOVERNMENT_DISCLAIMER.estimatesNote[lang]}</p>
            )}
          </div>
        )}

        <div className="gdc-tray">
          <div className="gdc-tray-head">
            <span className="gdc-tray-label">
              <MaterialIcons name="verified-user" size={14} color="#8a5d00" />
              <span>{lang === "hi" ? "आधिकारिक सरकारी स्रोत" : "Official government sources"}</span>
            </span>
            <span className="gdc-tray-meta">
              <MaterialIcons name="public" size={13} color="#667085" />
              <span>{lang === "hi" ? "बाहरी .gov.in पोर्टल" : "External .gov.in portals"}</span>
            </span>
          </div>

          <div className="gdc-grid" data-count={sources.length}>
            {sources.map((source) => {
              const meta = PORTAL_META[source.id];
              return (
                <a
                  key={source.id}
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={source.label[lang]}
                  aria-label={`${source.label[lang]} (${source.url})`}
                  className="gdc-portal"
                >
                  <span className="gdc-portal-icon" aria-hidden="true">
                    <MaterialIcons name={meta.icon} size={20} color="#14213d" />
                  </span>

                  <span className="gdc-portal-copy">
                    <span className="gdc-portal-top">
                      <span className="gdc-portal-title">{source.topic[lang]}</span>
                      <span className="gdc-portal-host">{shortHost(source.url)}</span>
                    </span>
                    <span className="gdc-portal-desc">
                      {expanded ? source.label[lang] : meta.desc[lang]}
                    </span>
                  </span>

                  <span className="gdc-portal-arrow" aria-hidden="true">
                    <MaterialIcons name="north-east" size={15} color="currentColor" />
                  </span>
                </a>
              );
            })}
          </div>
        </div>
      </aside>
    </div>
  );
}

const styles = StyleSheet.create({
  showcaseCard: {
    backgroundColor: "#14263E",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(252, 198, 28, 0.24)",
    paddingVertical: 20,
    paddingHorizontal: 22,
    overflow: "hidden",
    position: "relative",
    shadowColor: "#0A192F",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.16,
    shadowRadius: 22,
    elevation: 4,
  },
  showcaseOrb: {
    position: "absolute",
    width: 150,
    height: 150,
    borderRadius: 75,
    right: -46,
    top: -54,
    backgroundColor: "rgba(252, 198, 28, 0.10)",
  },
  showcaseLayout: {
    flexDirection: "column",
    gap: 18,
  },
  showcaseLayoutWide: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 28,
  },
  showcaseCopyWrap: {
    flex: 1,
    minWidth: 0,
    gap: 10,
  },
  showcaseHeaderRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 14,
  },
  showcaseIconBadge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: "#FCC61C",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    marginTop: 2,
  },
  showcaseTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  showcaseHeadline: {
    fontFamily: FONT_DISPLAY,
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "600",
    lineHeight: 24,
  },
  showcaseSub: {
    fontFamily: FONT_BODY,
    color: "rgba(220, 230, 244, 0.84)",
    fontSize: 12.5,
    fontWeight: "500",
    lineHeight: 18,
  },
  showcaseToggleBtn: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 2,
    paddingVertical: 5,
    paddingHorizontal: 11,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.14)",
  },
  showcaseToggleText: {
    fontFamily: FONT_BODY,
    color: "#FCC61C",
    fontSize: 12,
    fontWeight: "600",
  },
  showcaseBody: {
    fontFamily: FONT_BODY,
    color: "#DCE6F4",
    fontSize: 12.5,
    lineHeight: 19,
    paddingLeft: 52,
  },
  showcaseSourcesCol: {
    flex: 1,
    minWidth: 0,
    gap: 10,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.12)",
  },
  showcaseSourcesColWide: {
    flex: 1.05,
    maxWidth: 520,
    paddingTop: 0,
    borderTopWidth: 0,
    paddingLeft: 26,
    borderLeftWidth: 1,
    borderLeftColor: "rgba(255, 255, 255, 0.12)",
  },
  showcaseSourcesLabel: {
    fontFamily: FONT_BODY,
    color: "#FCC61C",
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.7,
    textTransform: "uppercase",
  },
});
