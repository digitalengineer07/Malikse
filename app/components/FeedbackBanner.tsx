import React, { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { useL } from "../src/i18n/localize";

const navy = "#14263E";
const muted = "#536174";

/** Manage a status message that automatically clears after `durationMs` milliseconds. */
export function useAutoDismissMessage(durationMs = 5000) {
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => {
      setMessage("");
    }, durationMs);
    return () => clearTimeout(timer);
  }, [durationMs, message]);

  const clear = useCallback(() => {
    setMessage("");
  }, []);

  return [message, setMessage, clear] as const;
}

/** Shared accessible feedback card for transient confirmations and inline errors. */
export function FeedbackBanner({
  variant,
  title,
  message,
  onDismiss,
  children,
}: {
  variant: "success" | "error";
  title: string;
  message: string;
  onDismiss?: () => void;
  children?: React.ReactNode;
}) {
  const { tx } = useL();
  const isError = variant === "error";
  return (
    <View
      accessibilityRole={isError ? "alert" : undefined}
      accessibilityLiveRegion={isError ? undefined : "polite"}
      style={[styles.banner, isError ? styles.errorBanner : styles.successBanner]}
    >
      <View style={styles.row}>
        <View style={[styles.iconBox, isError ? styles.errorIcon : styles.successIcon]}>
          <MaterialIcons
            name={isError ? "error-outline" : "check-circle-outline"}
            size={20}
            color={isError ? "#882A40" : "#245A3B"}
          />
        </View>
        <View style={styles.copy}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.text}>{message}</Text>
        </View>
        {!!onDismiss && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tx("Dismiss message", "संदेश बंद करें")}
            hitSlop={8}
            style={({ pressed }) => [styles.dismissButton, pressed && styles.pressed]}
            onPress={onDismiss}
          >
            <MaterialIcons name="close" size={18} color={muted} />
          </Pressable>
        )}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    padding: 14,
    gap: 12,
    borderRadius: 18,
    borderWidth: 1,
    shadowColor: navy,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 1,
  },
  errorBanner: { backgroundColor: "#FFF6F0", borderColor: "#E8C8B2" },
  successBanner: { backgroundColor: "#F7FCF8", borderColor: "#C5DDCC" },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  iconBox: { width: 36, height: 36, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  errorIcon: { backgroundColor: "#FBE7EA" },
  successIcon: { backgroundColor: "#E1F2E7" },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: navy, fontFamily: "ManropeExtraBold", fontSize: 14 },
  text: { color: muted, fontFamily: "Manrope", fontSize: 13, lineHeight: 19 },
  dismissButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { opacity: 0.72 },
});
