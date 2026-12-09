import { type Href } from "expo-router";
import RoleDashboard from "../components/RoleDashboard";
import { useAuthStore } from "../src/store/authStore";
import { useL } from "../src/i18n/localize";

export default function UserDashboard() {
  const { tx } = useL();
  const user = useAuthStore(state => state.user);
  const isKycDone = Boolean(user?.isVerifiedIdentity);
  const kycStatus = user?.kycStatus || (isKycDone ? "approved" : "not_submitted");
  const kycDescription = isKycDone
    ? tx("Identity approved by MalikSe Verifier.", "MalikSe वेरिफायर द्वारा पहचान स्वीकृत।")
    : kycStatus === "pending"
      ? tx("KYC submitted and waiting in the verifier queue.", "KYC जमा हो गया है और वेरिफायर की समीक्षा में है।")
      : kycStatus === "correction_required"
        ? tx("A verifier requested corrections to your KYC.", "वेरिफायर ने आपके KYC में सुधार मांगा है।")
        : kycStatus === "rejected"
          ? tx("Your previous KYC was declined. Open KYC to review notes and resubmit.", "आपका पिछला KYC अस्वीकृत हुआ था। नोट्स देखें और दोबारा जमा करें।")
          : tx("Submit identity details & documents for verifier approval before listing or making an offer.", "प्रॉपर्टी जोड़ने या ऑफ़र भेजने से पहले वेरिफायर स्वीकृति के लिए KYC विवरण और कागज़ात जमा करें।");
  return <RoleDashboard
    role="user"
    title={tx("Your dashboard", "आपका डैशबोर्ड")}
    subtitle={tx("Buy and sell from one account. Check your identity verification status below.", "एक ही खाते से प्रॉपर्टी खरीदें और बेचें। नीचे अपनी KYC स्थिति देखें।")}
    sections={[
      { title: tx("Saved properties", "सहेजी गई प्रॉपर्टी"), description: tx("Your saved properties.", "आपकी पसंदीदा प्रॉपर्टी।"), route: "/saved" },
      { title: tx("Identity verification (KYC)", "पहचान (KYC) सत्यापन"), description: kycDescription, route: "/kyc" },
      { title: tx("My listings", "मेरी लिस्टिंग"), description: tx("Track your properties and their verification status.", "अपनी प्रॉपर्टी और उनकी जांच स्थिति देखें।"), route: "/my-properties" },
      { title: tx("Offers and transactions", "ऑफ़र और डील"), description: tx("Manage your inquiries and offers.", "अपनी पूछताछ और ऑफ़र संभालें।"), route: "/messages" },
      { title: tx("Site visits", "साइट विज़िट"), description: tx("Track scheduled property visits and verify on-site location (06 AM – 06 PM IST).", "बुक की गई प्रॉपर्टी विज़िट और ऑन-साइट लोकेशन सत्यापन देखें (06 AM – 06 PM IST)।"), route: "/visits" as Href },
    ]}
  />;
}
