import React, { useState } from "react";
import { Linking, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { MaterialIcons } from "@/web/icons";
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

  const openSource = (url: string) => {
    if (typeof window !== "undefined") {
      window.open(url, "_blank", "noopener,noreferrer");
      return;
    }
    void Linking.openURL(url).catch(() => {});
  };

  if (variant === "showcase") {
    return (
      <View style={styles.showcaseCard}>
        <View pointerEvents="none" style={styles.showcaseOrb} />
        <View style={styles.showcaseTopRow}>
          <View style={styles.showcaseCopyWrap}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded((value) => !value)}>
            <View style={styles.showcaseBadge}>
              <MaterialIcons name="verified-user" size={13} color="#FCC61C" />
              <Text style={styles.showcaseBadgeText}>
                {lang === "hi" ? "निजी प्लेटफ़ॉर्म · सरकारी संस्था नहीं" : "PRIVATE PLATFORM · NOT A GOVERNMENT ENTITY"}
              </Text>
            </View>
            <Text style={styles.showcaseHeadline}>
              {lang === "hi"
                ? "सरकारी पोर्टल से संबद्ध नहीं — स्वतंत्र प्रॉपर्टी बाज़ार"
                : "Not Affiliated with or Representing Any Government Entity"}
            </Text>
            <MaterialIcons name={expanded ? "expand-less" : "expand-more"} size={22} color="#FCC61C" />
            </Pressable>
            {expanded && (
            <Text style={styles.showcaseBody}>{GOVERNMENT_DISCLAIMER.body[lang]}</Text>
            )}
          </View>

          {expanded && (
          <View style={styles.showcaseSourcesCol}>
            <Text style={styles.showcaseSourcesLabel}>
              {lang === "hi" ? "आधिकारिक .gov.in स्रोत:" : "Official Government Sources:"}
            </Text>
            <View style={styles.showcaseChipsRow}>
              {sources.map((source) => (
                <Pressable
                  key={source.id}
                  accessibilityRole="link"
                  accessibilityLabel={`${source.label[lang]} (${source.url})`}
                  onPress={() => openSource(source.url)}
                  style={({ pressed }) => [styles.showcaseChip, pressed && styles.pressed]}
                >
                  <MaterialIcons name="public" size={13} color="#FCC61C" />
                  <Text style={styles.showcaseChipText}>{source.shortUrl}</Text>
                  <MaterialIcons name="north-east" size={12} color="#FCC61C" />
                </Pressable>
              ))}
            </View>
          </View>
          )}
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
          <Text style={[styles.title, reference && styles.referenceTitle]}>{GOVERNMENT_DISCLAIMER.title[lang]}</Text>
          <MaterialIcons name={expanded ? "expand-less" : "expand-more"} size={22} color="#14263E" />
        </Pressable>

        {expanded && <>
        <Text style={[styles.body, reference && styles.referenceBody]}>{GOVERNMENT_DISCLAIMER.body[lang]}</Text>

        {showEstimatesNote && (
          <Text style={[styles.note, reference && styles.referenceNote]}>{GOVERNMENT_DISCLAIMER.estimatesNote[lang]}</Text>
        )}
        </>}
      </View>

      {expanded && (
      <View
        style={[
          styles.sourcesSection,
          reference && styles.referenceSourcesSection,
          isWideReference && styles.referenceRightCol,
        ]}
      >
        <Text style={styles.sourcesHeading}>
          {lang === "hi"
            ? "आधिकारिक सरकारी जानकारी स्रोत (.gov.in):"
            : "Official Government Information Sources (.gov.in):"}
        </Text>
        <View style={styles.linksWrap}>
          {sources.map((source) => (
            <Pressable
              key={source.id}
              accessibilityRole="link"
              accessibilityLabel={`${source.label[lang]} (${source.url})`}
              onPress={() => openSource(source.url)}
              style={({ pressed }) => [styles.sourceLinkRow, reference && styles.referenceLink, pressed && styles.pressed]}
            >
              <MaterialIcons name="open-in-new" size={15} color={reference ? "#14263E" : "#0A45B5"} />
              <View style={styles.sourceTextWrap}>
                <Text style={styles.sourceLabel}>{source.label[lang]}</Text>
                <Text style={[styles.sourceUrl, reference && styles.referenceUrl]}>{reference ? new URL(source.url).hostname : source.url}</Text>
              </View>
            </Pressable>
          ))}
        </View>
      </View>
      )}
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
  referenceLink: { backgroundColor: "#F7F4EC", borderColor: "#E4E3DD", borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12 },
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
  pressed: {
    opacity: 0.78,
  },
  showcaseCard: {
    backgroundColor: "#14263E",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(252, 198, 28, 0.28)",
    padding: 20,
    overflow: "hidden",
    position: "relative",
    shadowColor: "#0A192F",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.14,
    shadowRadius: 18,
    elevation: 4,
  },
  showcaseOrb: {
    position: "absolute",
    width: 140,
    height: 140,
    borderRadius: 70,
    right: -42,
    top: -48,
    backgroundColor: "rgba(252, 198, 28, 0.12)",
  },
  showcaseTopRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 16,
  },
  showcaseCopyWrap: {
    flex: 1.4,
    minWidth: 260,
    gap: 8,
  },
  showcaseBadge: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "rgba(252, 198, 28, 0.14)",
    borderWidth: 1,
    borderColor: "rgba(252, 198, 28, 0.34)",
  },
  showcaseBadgeText: {
    color: "#FCC61C",
    fontSize: 10.5,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  showcaseHeadline: {
    color: "#FFFFFF",
    fontSize: 16.5,
    fontWeight: "800",
    lineHeight: 22,
  },
  showcaseBody: {
    color: "#DCE6F4",
    fontSize: 12.5,
    lineHeight: 18.5,
  },
  showcaseSourcesCol: {
    flex: 1,
    minWidth: 220,
    paddingTop: 2,
    gap: 8,
  },
  showcaseSourcesLabel: {
    color: "#FCC61C",
    fontSize: 11.5,
    fontWeight: "700",
  },
  showcaseChipsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  showcaseChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    minHeight: 36,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    borderWidth: 1,
    borderColor: "rgba(252, 198, 28, 0.28)",
  },
  showcaseChipText: {
    color: "#FFF5CD",
    fontSize: 11.5,
    fontWeight: "700",
  },
});
