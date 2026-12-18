import React, { useState } from "react";
import { Linking, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { MaterialIcons } from "@/web/icons";
import { FONT_BODY, FONT_DISPLAY } from "../constants/typography";
import {
  GOVERNMENT_DISCLAIMER,
  OFFICIAL_GOV_SOURCES,
  type OfficialGovSource,
} from "../src/constants/governmentDisclosure";
import { useLanguageStore } from "../src/store/languageStore";

interface GovernmentDisclaimerCardProps {
  compact?: boolean;
  includeSurveySource?: boolean;
  includeReraSource?: boolean;
  showEstimatesNote?: boolean;
  variant?: "default" | "showcase" | "reference";
}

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

  const sources: OfficialGovSource[] = OFFICIAL_GOV_SOURCES.filter((item) => {
    if (item.id === "survey") return includeSurveySource;
    if (item.id === "rera") return includeReraSource;
    return true;
  });

  const shortHost = (url: string) => url.replace(/^https?:\/\/(?:www\.)?([^/]+).*$/, "$1");

  const sourceLinks = (
    <View style={styles.showcaseChipsRow}>
      {sources.map((source) => (
        <a
          key={source.id}
          href={source.url}
          target="_blank"
          rel="noopener noreferrer"
          title={source.label[lang]}
          aria-label={`${source.label[lang]} (${source.url})`}
          style={{
            display: "inline-flex",
            alignItems: "center",
            minHeight: 36,
            color: variant === "showcase" ? "#FCC61C" : "#174B85",
            fontSize: 13,
            fontWeight: 700,
            textDecoration: "underline",
          }}
        >
          {source.topic[lang]} ({shortHost(source.url)}) ↗
        </a>
      ))}
    </View>
  );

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

  const reference = variant === "reference";
  const isWideReference = reference && width >= 860;
  return (
    <View
      style={[
        styles.card,
        compact && styles.cardCompact,
        reference && styles.referenceCard,
        isWideReference && styles.referenceCardWide,
      ]}
    >
      <View style={isWideReference ? styles.referenceLeftCol : styles.referenceBlockCol}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          onPress={() => setExpanded((value) => !value)}
          style={styles.headerRow}
        >
          <View style={[styles.iconWrap, reference && styles.referenceIcon]}>
            <MaterialIcons name="info-outline" size={18} color={reference ? "#14263E" : "#92400E"} />
          </View>
          <Text style={[styles.title, reference && styles.referenceTitle]}>
            {GOVERNMENT_DISCLAIMER.title[lang]}
          </Text>
          <MaterialIcons name={expanded ? "expand-less" : "expand-more"} size={22} color="#14263E" />
        </Pressable>

        {expanded && (
          <>
            <Text style={[styles.body, reference && styles.referenceBody]}>
              {GOVERNMENT_DISCLAIMER.body[lang]}
            </Text>

            {showEstimatesNote && (
              <Text style={[styles.note, reference && styles.referenceNote]}>
                {GOVERNMENT_DISCLAIMER.estimatesNote[lang]}
              </Text>
            )}
          </>
        )}
      </View>

      <View
        style={[
          styles.sourcesSection,
          reference && styles.referenceSourcesSection,
          isWideReference && styles.referenceRightCol,
        ]}
      >
        <Text style={styles.sourcesHeading}>
          {lang === "hi" ? "आधिकारिक सरकारी स्रोत" : "Official government sources"}
        </Text>
        {expanded ? (
          <View style={styles.linksWrap}>
            {sources.map((source) => (
              <a
                key={source.id}
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
                style={{ textDecoration: "none" }}
              >
                <View style={[styles.sourceLinkRow, reference && styles.referenceLink]}>
                  <MaterialIcons name="open-in-new" size={15} color={reference ? "#14263E" : "#0A45B5"} />
                  <View style={styles.sourceTextWrap}>
                    <Text style={styles.sourceLabel}>{source.label[lang]}</Text>
                    <Text style={[styles.sourceUrl, reference && styles.referenceUrl]}>{source.url}</Text>
                  </View>
                </View>
              </a>
            ))}
          </View>
        ) : (
          sourceLinks
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#FFFBEB",
    borderWidth: 1,
    borderColor: "#FDE68A",
    borderRadius: 16,
    padding: 16,
    gap: 10,
  },
  referenceCard: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E4E3DD",
    padding: 20,
    borderRadius: 22,
    gap: 14,
    shadowColor: "#14263E",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.05,
    shadowRadius: 16,
    elevation: 1,
  },
  referenceCardWide: {
    flexDirection: "row",
    alignItems: "center",
    gap: 24,
  },
  referenceBlockCol: { gap: 8 },
  referenceLeftCol: { flex: 1.25, minWidth: 0, gap: 8 },
  referenceRightCol: {
    flex: 1,
    minWidth: 0,
    paddingTop: 0,
    borderTopWidth: 0,
    paddingLeft: 20,
    borderLeftWidth: 1,
    borderLeftColor: "#ECEAE2",
  },
  referenceIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: "#FFF1C0" },
  referenceTitle: { color: "#14263E", fontSize: 15, fontWeight: "700" },
  referenceBody: { color: "#526478", fontSize: 13, lineHeight: 19.5 },
  referenceNote: { color: "#526478", fontSize: 12.5, lineHeight: 18 },
  referenceSourcesSection: { borderTopColor: "#ECEAE2", gap: 8 },
  referenceLink: {
    backgroundColor: "#F7F4EC",
    borderColor: "#E4E3DD",
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  referenceUrl: { color: "#526478", textDecorationLine: "none" },
  cardCompact: {
    padding: 14,
    gap: 8,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  iconWrap: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: "#FEF3C7",
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: "800",
    color: "#78350F",
    lineHeight: 19,
  },
  body: {
    fontSize: 12.5,
    color: "#451A03",
    lineHeight: 18.5,
  },
  note: {
    fontSize: 12,
    color: "#78350F",
    lineHeight: 17.5,
    fontWeight: "600",
  },
  sourcesSection: {
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#FDE68A",
    gap: 6,
  },
  sourcesHeading: {
    fontSize: 12,
    fontWeight: "800",
    color: "#14263E",
  },
  linksWrap: {
    gap: 6,
  },
  sourceLinkRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#FCD34D",
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
    minHeight: 44,
  },
  sourceTextWrap: {
    flex: 1,
    gap: 2,
  },
  sourceLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "#14263E",
    lineHeight: 16.5,
  },
  sourceUrl: {
    fontSize: 11.5,
    fontWeight: "700",
    color: "#0A45B5",
    textDecorationLine: "underline",
  },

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
  showcaseChipsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
});
