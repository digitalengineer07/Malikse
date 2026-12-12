import RoleDashboard from "../../components/RoleDashboard";
import { useL } from "../../src/i18n/localize";
export default function Dashboard() {
  const { tx } = useL();
  return <RoleDashboard role="advisor" title={tx("Advisor dashboard", "एडवाइज़र डैशबोर्ड")} subtitle={tx("Review submitted properties and send approved listings to a Verifier.", "जमा की गई प्रॉपर्टी जांचें और मंज़ूरी के बाद वेरिफायर को भेजें।")} sections={[
    { title: tx("Pending reviews and history", "बाकी जांच और इतिहास"), description: tx("Open assigned work, claim unassigned reviews, approve, request corrections or reject.", "अपने काम खोलें, नई जांच लें, मंज़ूर करें या सुधार मांगें।"), route: "/advisor/properties" },
    { title: tx("Verified marketplace", "सत्यापित बाज़ार"), description: tx("Browse published properties.", "प्रकाशित प्रॉपर्टी देखें।"), route: "/search" },
  ]} />;
}
