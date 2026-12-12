import { MaterialIcons } from "@expo/vector-icons";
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
import { useL } from "../src/i18n/localize";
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
};

function iconForCandidate(item: AddressCandidate): keyof typeof MaterialIcons.glyphMap {
  if (item.kind === "district" || item.kind === "state") return "location-city";
  if (item.kind === "pincode") return "pin-drop";
  if (item.source === "malikse") return "home-work";
  return "place";
}

export default function SearchAddressDropdown({
  visible,
  query,
  loading,
  suggestions,
  onSelect,
}: Props) {
  const { tx } = useL();
  if (!visible || query.trim().length < 2) return null;

  return (
    <View
      style={styles.card}
      {...(Platform.OS === "web"
        ? ({ onMouseDown: (e: any) => e.preventDefault() } as any)
        : {})}
    >
      {loading && suggestions.length === 0 ? (
        <View style={styles.statusRow}>
          <ActivityIndicator size="small" color={C.ink} />
          <Text style={styles.statusText}>
            {tx("Searching addresses…", "पता खोज रहे हैं…")}
          </Text>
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
            const availLabel = hasListings
              ? item.availabilityScope === "nearby"
                ? `${item.availableCount} ${tx("nearby", "आसपास")}`
                : `${item.availableCount} ${tx(item.availableCount === 1 ? "listing" : "listings", "प्रॉपर्टी")}`
              : null;

            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={availLabel ? `${item.fullLabel}, ${availLabel}` : item.fullLabel}
                onPress={() => onSelect(item)}
                style={({ pressed }) => [
                  styles.row,
                  isLast && styles.rowLast,
                  pressed && styles.rowPressed,
                ]}
              >
                <View style={styles.iconCircle}>
                  <MaterialIcons
                    name={iconForCandidate(item)}
                    size={18}
                    color={C.ink}
                  />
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
          <Text style={styles.statusText}>
            {tx("No address found. Try adding city or area.", "यह पता नहीं मिला। शहर या इलाका लिखें।")}
          </Text>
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
    shadowColor: C.ink,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.18,
    shadowRadius: 20,
    elevation: 18,
    overflow: "hidden",
  },
  list: {
    maxHeight: 245,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.line,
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
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  mainText: {
    fontFamily: "Manrope",
    fontSize: 14.5,
    lineHeight: 19,
    color: C.ink,
  },
  mainTextMatch: {
    fontFamily: "ManropeExtraBold",
    color: C.ink,
  },
  secondaryText: {
    fontFamily: "Manrope",
    fontSize: 12,
    lineHeight: 16,
    color: C.muted,
  },
  availPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: C.greenBg,
    flexShrink: 0,
  },
  availText: {
    fontFamily: "ManropeBold",
    fontSize: 11,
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
    fontFamily: "Manrope",
    fontSize: 12.5,
    color: C.muted,
  },
});
