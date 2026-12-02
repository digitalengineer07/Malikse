import React, { useEffect, useState } from "react";
import { View, Text, TouchableOpacity } from "react-native";
import api from "../src/services/authService";
export default function NotificationFailures() {
  const [failures, setFailures] = useState<{ _id: string; title: string; lastError: string }[]>([]);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => { void api.get("/admin/notification-failures?limit=20", { signal: controller.signal }).then(({ data }) => { setFailures(data); setError(false); }).catch(() => { if (!controller.signal.aborted) setError(true); }); };
    refresh(); const timer = setInterval(refresh, 60000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [revision]);
  if (!error && !failures.length) return null;
  return <View accessibilityRole="alert" style={{ padding: 16, backgroundColor: "#FFF4CC", borderWidth: 1, borderColor: "rgba(217, 119, 6, 0.35)", borderRadius: 14, gap: 6 }}>
    <Text style={{ fontWeight: "700", color: "#14263E", fontSize: 14 }}>{error ? "Notification delivery monitoring unavailable" : `${failures.length}${failures.length === 20 ? "+" : ""} notifications need attention`}</Text>
    {failures.map(item => <Text key={item._id} style={{ color: "rgba(20, 38, 62, 0.8)", fontSize: 13 }}>{item.title}: {item.lastError}</Text>)}
    <Text style={{ color: "rgba(20, 38, 62, 0.7)", fontSize: 12.5 }}>Check push provider credentials and failed deliveries. Inquiries and deals remain available.</Text>
    <TouchableOpacity accessibilityRole="button" onPress={() => setRevision(value => value + 1)} style={{ alignSelf: "flex-start", paddingVertical: 4 }}><Text style={{ color: "#14263E", fontWeight: "700", textDecorationLine: "underline", fontSize: 13 }}>Refresh status</Text></TouchableOpacity>
  </View>;
}
