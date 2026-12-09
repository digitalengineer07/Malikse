import { type Href } from "expo-router";
import RoleDashboard from "../../components/RoleDashboard";
import { useL } from "../../src/i18n/localize";
export default function Dashboard() {
  const { tx } = useL();
  return <RoleDashboard role="verifier" title={tx("Verifier dashboard", "वेरिफायर डैशबोर्ड")} subtitle={tx("Verify user KYC submissions and review submitted properties.", "यूज़र KYC अनुरोध और प्रॉपर्टी की अंतिम जांच करें।")} sections={[
    { title: tx("KYC verification requests", "KYC सत्यापन अनुरोध"), description: tx("Inspect submitted user KYC details and ID documents, then approve or request corrections.", "यूज़र द्वारा जमा KYC विवरण व पहचान पत्र जांचें और निर्णय लें।"), route: "/verifier/kyc", icon: "badge" },
    { title: tx("Pending reviews and history", "बाकी जांच और इतिहास"), description: tx("Open assigned work, claim unassigned reviews, approve, request corrections or reject.", "अपने काम खोलें, नई जांच लें, मंज़ूर करें या सुधार मांगें।"), route: "/verifier/properties" },
    { title: tx("Site visits", "साइट विज़िट"), description: tx("Confirm scheduled visits & complete on-site location verification.", "तय साइट विज़िट कन्फ़र्म करें और मौके पर लोकेशन सत्यापन पूरा करें।"), route: "/visits" as Href },
    { title: tx("User profiles & contacts", "यूज़र प्रोफ़ाइल और संपर्क"), description: tx("Search users and view mobile, email, and KYC details.", "यूज़र खोजें और मोबाइल, ईमेल व KYC देखें।"), route: "/staff-users" },
    { title: tx("Message admin", "एडमिन को संदेश"), description: tx("Raise a review issue or follow up on a support request.", "जांच से जुड़ा सवाल भेजें या सहायता टीम से बात करें।"), route: { pathname: "/(tabs)/messages", params: { staffChat: "1", ticketId: "" } } },
    { title: tx("Verified marketplace", "सत्यापित बाज़ार"), description: tx("Browse published properties.", "प्रकाशित प्रॉपर्टी देखें।"), route: "/search" },
  ]} />;
}
