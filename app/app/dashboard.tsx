import RoleDashboard from "../components/RoleDashboard";
import { useAuthStore } from "../src/store/authStore";
import { useL } from "../src/i18n/localize";

export default function UserDashboard() {
  const { tx } = useL();
  const user = useAuthStore(state => state.user);
  const isKycDone = user?.isVerifiedIdentity || user?.demoKycComplete;
  const staffReview = user?.identityVerificationMode === "staff";
  return <RoleDashboard
    role="user"
    title={tx("Your dashboard", "आपका डैशबोर्ड")}
    subtitle={tx("Buy and sell from one account. Check your identity verification status below.", "एक ही खाते से प्रॉपर्टी खरीदें और बेचें। नीचे अपनी KYC स्थिति देखें।")}
    sections={[
      { title: tx("Saved properties", "सहेजी गई प्रॉपर्टी"), description: tx("Your saved properties.", "आपकी पसंदीदा प्रॉपर्टी।"), route: "/saved" },
      { title: staffReview ? tx("Identity verification", "पहचान (KYC) जांच") : tx("KYC (demo)", "KYC (डेमो)"), description: isKycDone ? tx("Verification step complete.", "पहचान जांच पूरी हो चुकी है।") : staffReview ? tx("An administrator must review your identity before listing or making an offer.", "प्रॉपर्टी जोड़ने या ऑफ़र भेजने से पहले एडमिन द्वारा KYC मंज़ूरी ज़रूरी है।") : tx("Complete the demo step before listing or making an offer.", "प्रॉपर्टी जोड़ने या ऑफ़र भेजने से पहले डेमो चरण पूरा करें।"), route: "/kyc" },
      { title: tx("My listings", "मेरी लिस्टिंग"), description: tx("Track your properties and their verification status.", "अपनी प्रॉपर्टी और उनकी जांच स्थिति देखें।"), route: "/my-properties" },
      { title: tx("Offers and transactions", "ऑफ़र और डील"), description: tx("Manage your inquiries and offers.", "अपनी पूछताछ और ऑफ़र संभालें।"), route: "/messages" },
    ]}
  />;
}
