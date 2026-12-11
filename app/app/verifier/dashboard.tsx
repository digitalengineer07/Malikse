import { type Href } from "expo-router";
import RoleDashboard from "../../components/RoleDashboard";
import { useL } from "../../src/i18n/localize";
export default function Dashboard() {
  const { tx } = useL();
  return <RoleDashboard role="verifier" title={tx("Verifier dashboard", "वेरिफायर डैशबोर्ड")} subtitle={tx("Verify user KYC submissions and review submitted properties.", "यूज़र KYC अनुरोध और प्रॉपर्टी की अंतिम जांच करें।")} sections={[
    { title: tx("KYC verification requests", "KYC सत्यापन अनुरोध"), description: tx("Inspect submitted user KYC details and ID documents, then approve or request corrections.", "यूज़र द्वारा जमा KYC विवरण व पहचान पत्र जांचें और निर्णय लें।"), route: "/verifier/kyc", icon: "badge" },
    { title: tx("Pending reviews and history", "बाकी जांच और इतिहास"), description: tx("Open assigned work, claim unassigned reviews, approve, request corrections or reject.", "अपने काम खोलें, नई जांच लें, मंज़ूर करें या सुधार मांगें।"), route: "/verifier/properties" },
    { title: tx("Site visits", "साइट विज़िट"), description: tx("View requested site visits and assign available advisors.", "अनुरोधित साइट विज़िट देखें और उपलब्ध एडवाइज़र असाइन करें।"), route: "/visits" as Href },
    { title: tx("Message admin", "एडमिन को संदेश"), description: tx("Raise a review issue or follow up on a support request.", "जांच से जुड़ा सवाल भेजें या सहायता टीम से बात करें।"), route: { pathname: "/(tabs)/messages", params: { staffChat: "1", ticketId: "" } } },
    { title: tx("Verified marketplace", "सत्यापित बाज़ार"), description: tx("Browse published properties.", "प्रकाशित प्रॉपर्टी देखें।"), route: "/search" },
  ]} />;
}
