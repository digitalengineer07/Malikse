import RoleDashboard from "../../components/RoleDashboard";
import { useL } from "../../src/i18n/localize";
export default function Dashboard() {
  const { tx } = useL();
  return <RoleDashboard role="verifier" title={tx("Verifier dashboard", "वेरिफायर डैशबोर्ड")} subtitle={tx("Review Advisor-approved properties and publish after final approval.", "एडवाइज़र द्वारा जांची प्रॉपर्टी की अंतिम जांच करें और प्रकाशित करें।")} sections={[
    { title: tx("Pending reviews and history", "बाकी जांच और इतिहास"), description: tx("Open assigned work, claim unassigned reviews, approve, request corrections or reject.", "अपने काम खोलें, नई जांच लें, मंज़ूर करें या सुधार मांगें।"), route: "/verifier/properties" },
    { title: tx("User profiles & contacts", "यूज़र प्रोफ़ाइल और संपर्क"), description: tx("Search users and view mobile, email, and KYC details.", "यूज़र खोजें और मोबाइल, ईमेल व KYC देखें।"), route: "/staff-users" },
    { title: tx("Message admin", "एडमिन को संदेश"), description: tx("Raise a review issue or follow up on a support request.", "जांच से जुड़ा सवाल भेजें या सहायता टीम से बात करें।"), route: { pathname: "/(tabs)/messages", params: { staffChat: "1", ticketId: "" } } },
    { title: tx("Verified marketplace", "सत्यापित बाज़ार"), description: tx("Browse published properties.", "प्रकाशित प्रॉपर्टी देखें।"), route: "/search" },
  ]} />;
}
