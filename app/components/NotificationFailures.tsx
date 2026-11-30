import React, { useEffect, useState } from "react";
import { View, Text, TouchableOpacity } from "react-native";
import api from "../src/services/authService";
import { useL } from "../src/i18n/localize";
export default function NotificationFailures() {
  const { tx } = useL();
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
  return <View accessibilityRole="alert" style={{ padding: 16, backgroundColor: "#fff3dc", borderRadius: 12, marginVertical: 12, gap: 8 }}>
    <Text style={{ fontWeight: "700", color: "#713f12" }}>
      {error
        ? tx("Notification delivery monitoring unavailable", "सूचना डिलीवरी जांच अभी उपलब्ध नहीं है")
        : tx(`${failures.length}${failures.length === 20 ? "+" : ""} notifications need attention`, `${failures.length}${failures.length === 20 ? "+" : ""} सूचनाओं पर ध्यान ज़रूरी है`)}
    </Text>
    {failures.map(item => <Text key={item._id} style={{ color: "#713f12" }}>{item.title}: {item.lastError}</Text>)}
    <Text>{tx("Check push provider credentials and failed deliveries. The underlying inquiries and deals remain available in the workspace.", "पुश नोटिफिकेशन सेटिंग और विफल डिलीवरी जांचें। बाकी सभी पूछताछ और डील कार्यक्षेत्र में सुरक्षित उपलब्ध हैं।")}</Text>
    <TouchableOpacity accessibilityRole="button" onPress={() => setRevision(value => value + 1)}><Text style={{ color: "#075e54", fontWeight: "700" }}>{tx("Refresh delivery status", "डिलीवरी स्थिति रीफ्रेश करें")}</Text></TouchableOpacity>
  </View>;
}
