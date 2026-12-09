import { type Href } from "expo-router";
import RoleDashboard from "../../components/RoleDashboard";
import { useL } from "../../src/i18n/localize";
export default function Dashboard() {
  const { tx } = useL();
  return <RoleDashboard role="advisor" title={tx("Advisor dashboard", "एडवाइज़र डैशबोर्ड")} subtitle={tx("Review submitted properties and send approved listings to a Verifier.", "जमा की गई प्रॉपर्टी जांचें और मंज़ूरी के बाद वेरिफायर को भेजें।")} sections={[
    { title: tx("Reviews", "जांच काम"), description: tx("Assigned work and history", "सौंपा गया काम और इतिहास"), route: "/advisor/properties", icon: "fact-check" },
    { title: tx("Site visits", "साइट विज़िट"), description: tx("Confirm scheduled buyer visits & complete on-site GPS checks.", "खरीदार की साइट विज़िट कन्फ़र्म करें और लोकेशन जांच पूरी करें।"), route: "/visits" as Href, icon: "event-available" },
    { title: tx("User profiles & contacts", "यूज़र प्रोफ़ाइल और संपर्क"), description: tx("Search users and view mobile, email, and KYC details.", "यूज़र खोजें और मोबाइल, ईमेल व KYC देखें।"), route: "/staff-users", icon: "people-outline" },
    { title: tx("Marketplace", "प्रॉपर्टी बाज़ार"), description: tx("Browse verified properties", "सत्यापित प्रॉपर्टी देखें"), route: "/search", icon: "home-work" },
  ]} />;
}
