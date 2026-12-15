import React, { useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import {
  GOVERNMENT_DISCLAIMER,
  OFFICIAL_GOV_SOURCES,
  type OfficialGovSource,
} from "../src/constants/governmentDisclosure";
import { useLanguageStore } from "../src/store/languageStore";

interface GovernmentDisclaimerCardProps {
  compact?: boolean;
  includeSurveySource?: boolean;
  showEstimatesNote?: boolean;
  variant?: "default" | "showcase";
}

/** Displays a prominent non-government affiliation disclaimer and clickable official .gov.in source links. */
export default function GovernmentDisclaimerCard({
  compact = false,
  includeSurveySource = false,
  showEstimatesNote = false,
  variant = "default",
}: GovernmentDisclaimerCardProps) {
  const language = useLanguageStore((state) => state.language);
  const lang = language === "hi" ? "hi" : "en";
  const [linkError, setLinkError] = useState("");
  const [expanded, setExpanded] = useState(false);

  const sources: OfficialGovSource[] = includeSurveySource
    ? OFFICIAL_GOV_SOURCES
    : OFFICIAL_GOV_SOURCES.filter((item) => item.id !== "survey");

  const openSource = (source: OfficialGovSource) => {
    setLinkError("");
    void Linking.openURL(source.url).catch(() => {
      setLinkError(
        lang === "hi"
          ? `लिंक नहीं खुल सका। कृपया ब्राउज़र में ${source.url} खोलें।`
          : `Could not open link. Visit ${source.url} in your browser.`
      );
    });
  };

  if (variant === "showcase") {
    return (
      <View style={styles.showcaseCard}>
        <View pointerEvents="none" style={styles.showcaseOrb} />
        <View pointerEvents="none" style={styles.showcaseBeam} />

        <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded((value) => !value)}>
        <View style={styles.showcaseBadgeRow}>
          <View style={styles.showcaseBadge}>
            <MaterialIcons name="verified-user" size={13} color="#FCC61C" />
            <Text style={styles.showcaseBadgeText}>
              {lang === "hi" ? "निजी प्लेटफ़ॉर्म · सरकारी संस्था नहीं" : "PRIVATE PLATFORM · NON-GOVERNMENT ENTITY"}
            </Text>
          </View>
        </View>

        <Text style={styles.showcaseHeadline}>
          {lang === "hi"
            ? "सरकारी पोर्टल से संबद्ध नहीं: स्वतंत्र प्रॉपर्टी बाज़ार"
            : "Not Representing Any Government Entity"}
        </Text>
        <MaterialIcons name={expanded ? "expand-less" : "expand-more"} size={22} color="#FCC61C" />
        </Pressable>

        {expanded && <>
        <Text style={styles.showcaseBody}>{GOVERNMENT_DISCLAIMER.body[lang]}</Text>
        {showEstimatesNote && <Text style={styles.showcaseBody}>{GOVERNMENT_DISCLAIMER.estimatesNote[lang]}</Text>}

        <View style={styles.showcaseSourcesBox}>
          <Text style={styles.showcaseSourcesLabel}>
            {lang === "hi"
              ? "आधिकारिक सरकारी रिकॉर्ड यहां सत्यापित करें:"
              : "Verify Official Records on .gov.in Portals:"}
          </Text>
          <View style={styles.showcaseChipsRow}>
            {sources.map((source) => (
              <Pressable
                key={source.id}
                accessibilityRole="link"
                accessibilityLabel={`${source.label[lang]} (${source.url})`}
                hitSlop={4}
                onPress={() => openSource(source)}
                style={({ pressed }) => [styles.showcaseChip, pressed && styles.pressed]}
              >
                <MaterialIcons name="public" size={13} color="#FCC61C" />
                <Text style={styles.showcaseChipText}>{source.shortUrl}</Text>
                <MaterialIcons name="north-east" size={12} color="#FCC61C" />
              </Pressable>
            ))}
          </View>
        </View>

        {!!linkError && (
          <Text accessibilityRole="alert" style={styles.showcaseErrorText}>
            {linkError}
          </Text>
        )}
        </>}
      </View>
    );
  }

  return (
    <View style={[styles.card, compact && styles.cardCompact]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded((value) => !value)}
        style={styles.headerRow}
      >
        <View style={styles.iconWrap}>
          <MaterialIcons name="info-outline" size={18} color="#14263E" />
        </View>
        <Text style={styles.title}>{GOVERNMENT_DISCLAIMER.title[lang]}</Text>
        <MaterialIcons name={expanded ? "expand-less" : "expand-more"} size={22} color="#FCC61C" />
      </Pressable>

      {expanded && <>
      <Text style={styles.body}>{GOVERNMENT_DISCLAIMER.body[lang]}</Text>

      {showEstimatesNote && (
        <Text style={styles.note}>{GOVERNMENT_DISCLAIMER.estimatesNote[lang]}</Text>
      )}

      <View style={styles.sourcesSection}>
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
              onPress={() => openSource(source)}
              style={({ pressed }) => [styles.sourceLinkRow, pressed && styles.pressed]}
            >
              <MaterialIcons name="open-in-new" size={15} color="#FCC61C" />
              <View style={styles.sourceTextWrap}>
                <Text style={styles.sourceLabel}>{source.label[lang]}</Text>
                <Text style={styles.sourceUrl}>{source.url}</Text>
              </View>
            </Pressable>
          ))}
        </View>
      </View>

      {!!linkError && (
        <Text accessibilityRole="alert" style={styles.errorText}>
          {linkError}
        </Text>
      )}
      </>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#14263E",
    borderWidth: 1,
    borderColor: "#35465C",
    borderRadius: 22,
    padding: 16,
    gap: 10,
  },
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
    backgroundColor: "#FCC61C",
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontFamily: "ManropeBold",
    flex: 1,
    fontSize: 14,
    fontWeight: "800",
    color: "#FFF5CD",
    lineHeight: 19,
  },
  body: {
    fontFamily: "Manrope",
    fontSize: 13,
    color: "#DCE6F4",
    lineHeight: 20,
  },
  note: {
    fontFamily: "Manrope",
    fontSize: 12,
    color: "#FFF5CD",
    lineHeight: 17.5,
    fontWeight: "600",
  },
  sourcesSection: {
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#35465C",
    gap: 6,
  },
  sourcesHeading: {
    fontFamily: "ManropeBold",
    fontSize: 12,
    fontWeight: "800",
    color: "#FCC61C",
  },
  linksWrap: {
    gap: 6,
  },
  sourceLinkRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    backgroundColor: "#1C3556",
    borderWidth: 1,
    borderColor: "#35465C",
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
    fontFamily: "ManropeBold",
    fontSize: 12,
    fontWeight: "700",
    color: "#FFFFFF",
    lineHeight: 16.5,
  },
  sourceUrl: {
    fontSize: 11.5,
    fontWeight: "700",
    color: "#FCC61C",
    textDecorationLine: "underline",
  },
  pressed: {
    opacity: 0.78,
  },
  errorText: {
    fontSize: 12,
    color: "#FCA5A5",
    fontWeight: "600",
  },
  showcaseCard: {
    backgroundColor: "#14263E",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "rgba(252, 198, 28, 0.3)",
    padding: 18,
    gap: 10,
    overflow: "hidden",
    position: "relative",
    shadowColor: "#14263E",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 16,
    elevation: 4,
  },
  showcaseOrb: {
    position: "absolute",
    width: 112,
    height: 112,
    borderRadius: 56,
    right: -46,
    top: -48,
    backgroundColor: "rgba(252, 198, 28, 0.12)",
  },
  showcaseBeam: {
    position: "absolute",
    width: 56,
    height: 160,
    borderRadius: 28,
    right: 36,
    top: 24,
    backgroundColor: "rgba(255, 255, 255, 0.03)",
    transform: [{ rotate: "-28deg" }],
  },
  showcaseBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  showcaseBadge: {
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "rgba(252, 198, 28, 0.14)",
    borderWidth: 1,
    borderColor: "rgba(252, 198, 28, 0.36)",
  },
  showcaseBadgeText: {
    color: "#FCC61C",
    fontFamily: "ManropeExtraBold",
    fontSize: 10.5,
    flexShrink: 1,
  },
  showcaseHeadline: {
    color: "#FFFFFF",
    fontFamily: "Fraunces",
    fontSize: 17.5,
    lineHeight: 23,
  },
  showcaseBody: {
    color: "#DCE6F4",
    fontFamily: "Manrope",
    fontSize: 13,
    lineHeight: 20,
  },
  showcaseSourcesBox: {
    marginTop: 2,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.14)",
    gap: 8,
  },
  showcaseSourcesLabel: {
    color: "#FCC61C",
    fontFamily: "ManropeBold",
    fontSize: 11.5,
    letterSpacing: 0.2,
  },
  showcaseChipsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
  },
  showcaseChip: {
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    minHeight: 44,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    borderWidth: 1,
    borderColor: "rgba(252, 198, 28, 0.28)",
  },
  showcaseChipText: {
    flexShrink: 1,
    color: "#FFF5CD",
    fontFamily: "ManropeBold",
    fontSize: 11.5,
  },
  showcaseErrorText: {
    color: "#FCA5A5",
    fontFamily: "Manrope",
    fontSize: 11.5,
  },
});
