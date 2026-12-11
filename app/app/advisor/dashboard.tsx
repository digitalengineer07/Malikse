import { type Href } from "expo-router";
import RoleDashboard from "../../components/RoleDashboard";
import { useL } from "../../src/i18n/localize";
export default function Dashboard() {
  const { tx } = useL();
  return <RoleDashboard role="advisor" title={tx("Advisor dashboard", "एडवाइज़र डैशबोर्ड")} subtitle={tx("Review submitted properties and send approved listings to a Verifier.", "जमा की गई प्रॉपर्टी जांचें और मंज़ूरी के बाद वेरिफायर को भेजें।")} sections={[
    { title: tx("Reviews", "जांच काम"), description: tx("Assigned work and history", "सौंपा गया काम और इतिहास"), route: "/advisor/properties", icon: "fact-check" },
    { title: tx("Site visits", "साइट विज़िट"), description: tx("Open assigned visits, verify buyer 4-digit code & complete GPS checks.", "असाइन की गई साइट विज़िट खोलें, खरीदार का 4-अंकीय कोड सत्यापित करें और GPS जांच पूरी करें।"), route: "/visits" as Href, icon: "event-available" },
    { title: tx("Marketplace", "प्रॉपर्टी बाज़ार"), description: tx("Browse verified properties", "सत्यापित प्रॉपर्टी देखें"), route: "/search", icon: "home-work" },
  ]} />;
}
