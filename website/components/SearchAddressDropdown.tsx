import { MaterialIcons } from "@/web/icons";
import React from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { FONT_BODY } from "../constants/typography";
import { splitMatchHighlight, type AddressCandidate } from "../src/services/addressSearch";

const C = {
  ink: "#14263E",
  muted: "#536174",
  sun: "#FCC61C",
  cream: "#F5F2E9",
  green: "#076C31",
  greenBg: "#E8F7EE",
  line: "rgba(20, 38, 62, 0.08)",
};

type Props = {
  visible: boolean;
  query: string;
  loading: boolean;
  suggestions: AddressCandidate[];
  onSelect: (candidate: AddressCandidate) => void;
  style?: any;
};

function iconForCandidate(item: AddressCandidate): keyof typeof MaterialIcons.glyphMap {
  if (item.kind === "property") return "home-work";
  if (item.kind === "district" || item.kind === "state") return "location-city";
  if (item.kind === "pincode") return "pin-drop";
  if (item.source === "malikse") return "home-work";
  return "place";
}

/** Google-Maps-style address autocomplete dropdown with live property availability pills. */
export default function SearchAddressDropdown({
  visible,
  query,
  loading,
  suggestions,
  onSelect,
  style,
}: Props) {
  if (!visible || query.trim().length < 2) return null;

  return (
    <View
      style={[styles.card, style]}
      {...(Platform.OS === "web"
        ? ({ onMouseDown: (e: any) => e.preventDefault() } as any)
        : {})}
    >
      {loading && suggestions.length === 0 ? (
        <View style={styles.statusRow}>
          <ActivityIndicator size="small" color={C.ink} />
          <Text style={styles.statusText}>Searching addresses…</Text>
        </View>
      ) : suggestions.length > 0 ? (
        <ScrollView
          nestedScrollEnabled
          keyboardShouldPersistTaps="always"
          style={styles.list}
          showsVerticalScrollIndicator={false}
        >
          {suggestions.map((item, idx) => {
            const parts = splitMatchHighlight(item.mainText, query);
            const hasListings = item.availableCount > 0;
            const isLast = idx === suggestions.length - 1;
            const availLabel =
              item.kind === "property"
                ? "Property"
                : hasListings
                  ? item.availabilityScope === "nearby"
                    ? `${item.availableCount} nearby`
                    : `${item.availableCount} ${item.availableCount === 1 ? "listing" : "listings"}`
                  : null;

            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={availLabel ? `${item.fullLabel}, ${availLabel}` : item.fullLabel}
                onPress={() => onSelect(item)}
                style={({ pressed, hovered }: any) => [
                  styles.row,
                  isLast && styles.rowLast,
                  (pressed || hovered) && styles.rowPressed,
                ]}
              >
                <View style={styles.iconCircle}>
                  <MaterialIcons name={iconForCandidate(item)} size={18} color={C.ink} />
                </View>

                <View style={styles.copy}>
                  <Text style={styles.mainText} numberOfLines={1}>
                    {parts.map((part, pIdx) => (
                      <Text key={pIdx} style={part.matched ? styles.mainTextMatch : undefined}>
                        {part.text}
                      </Text>
                    ))}
                  </Text>
                  <Text style={styles.secondaryText} numberOfLines={1}>
                    {item.secondaryText || item.state}
                  </Text>
                </View>

                {availLabel ? (
                  <View style={styles.availPill}>
                    <Text style={styles.availText}>{availLabel}</Text>
                  </View>
                ) : (
                  <MaterialIcons name="north-west" size={16} color="#94A3B8" />
                )}
              </Pressable>
            );
          })}
        </ScrollView>
      ) : (
        <View style={styles.statusRow}>
          <MaterialIcons name="location-off" size={17} color={C.muted} />
          <Text style={styles.statusText}>No property or address found. Try another name, city, or pincode.</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 18,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.14)",
    overflow: "hidden",
    ...Platform.select({
      web: {
        boxShadow: "0 18px 40px -10px rgba(12, 26, 44, 0.28), 0 4px 12px -2px rgba(12, 26, 44, 0.08)",
      },
      default: {
        shadowColor: C.ink,
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.18,
        shadowRadius: 20,
        elevation: 18,
      },
    }),
  },
  list: {
    maxHeight: 280,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.line,
    ...Platform.select({
      web: { cursor: "pointer" },
    }),
  },
  rowLast: {
    borderBottomWidth: 0,
  },
  rowPressed: {
    backgroundColor: "#FAF7EE",
  },
  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: C.cream,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  mainText: {
    fontFamily: FONT_BODY,
    fontSize: 14,
    fontWeight: "600",
    lineHeight: 19,
    color: C.ink,
  },
  mainTextMatch: {
    fontWeight: "800",
    color: C.ink,
  },
  secondaryText: {
    fontFamily: FONT_BODY,
    fontSize: 12,
    fontWeight: "500",
    lineHeight: 16,
    color: C.muted,
  },
  availPill: {
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 999,
    backgroundColor: C.greenBg,
    borderWidth: 1,
    borderColor: "rgba(7, 108, 49, 0.18)",
    flexShrink: 0,
  },
  availText: {
    fontFamily: FONT_BODY,
    fontSize: 11,
    fontWeight: "800",
    color: C.green,
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  statusText: {
    flex: 1,
    fontFamily: FONT_BODY,
    fontSize: 12.5,
    fontWeight: "500",
    color: C.muted,
  },
});
