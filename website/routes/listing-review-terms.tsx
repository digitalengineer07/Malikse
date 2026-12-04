import { useSearchParams, Link } from "react-router-dom";
import PrivacyLayout from "../components/PrivacyLayout";

const steps = [
  ["Submit your listing", "लिस्टिंग जमा करें", "Add accurate property details, location, price, photos and any supporting documents. Confirm you have permission to list the property. Your submission stays private during review.", "प्रॉपर्टी की सही जानकारी, जगह, कीमत, फ़ोटो और ज़रूरी दस्तावेज़ दें। पुष्टि करें कि आपको प्रॉपर्टी लिस्ट करने का अधिकार है। समीक्षा के दौरान लिस्टिंग निजी रहती है।"],
  ["Meet your reviewer", "समीक्षा कौन करेगा", "Enter a valid MalikSe Advisor ID if you already work with an Advisor. Otherwise MalikSe first looks for an available Advisor covering your district, then checks other available Advisors or a Verifier.", "अगर आप पहले से किसी MalikSe एडवाइज़र के साथ काम कर रहे हैं, तो उनकी सही ID डालें। वरना MalikSe पहले आपके ज़िले में उपलब्ध एडवाइज़र खोजता है, फिर दूसरे उपलब्ध एडवाइज़र या वेरिफ़ायर को देखता है।"],
  ["Review and corrections", "जाँच और सुधार", "The assigned Advisor or Verifier reviews your details and submitted records. They may ask for clearer documents, corrected information or additional checks. Open My Properties to see your status and resubmit if asked.", "आपके लिए तय किए गए एडवाइज़र या वेरिफ़ायर आपकी जानकारी और दस्तावेज़ देखते हैं। वे साफ़ दस्तावेज़, सही जानकारी या अतिरिक्त जाँच माँग सकते हैं। स्थिति देखने और माँगे गए सुधार के बाद दोबारा जमा करने के लिए ‘मेरी प्रॉपर्टी’ खोलें।"],
  ["Approval and publication", "मंज़ूरी और प्रकाशन", "Approved listings can appear in the marketplace. A MalikSe verification badge reflects a review by MalikSe staff. Buyers should independently check legal ownership and official records.", "मंज़ूर लिस्टिंग मार्केटप्लेस में दिख सकती हैं। MalikSe का सत्यापन बैज हमारी टीम की समीक्षा को दर्शाता है। खरीदार कानूनी मालिकाना हक़ और सरकारी रिकॉर्ड की अलग से जाँच करें।"],
];

export default function ListingReviewTerms() {
  const [params, setParams] = useSearchParams();
  const hindi = params.get("lang") === "hi";
  const copy = (en: string, hi: string) => hindi ? hi : en;

  return (
    <PrivacyLayout
      title={copy("Listing review terms", "लिस्टिंग समीक्षा की शर्तें")}
      eyebrow={copy("For property sellers", "प्रॉपर्टी बेचने वालों के लिए")}
      lead={copy("See who reviews your property and what happens after you submit it.", "जानें आपकी प्रॉपर्टी की जाँच कौन करता है और जमा करने के बाद क्या होता है।")}
    >
      <article className="privacy-article" lang={hindi ? "hi" : "en"}>
        <nav aria-label="Read this guide in English or Hindi" className="policy-toc-actions">
          <button className="policy-toc-btn" type="button" aria-pressed={!hindi} onClick={() => setParams({ lang: "en" }, { replace: true })}>English</button>
          <button className="policy-toc-btn" type="button" lang="hi" aria-pressed={hindi} onClick={() => setParams({ lang: "hi" }, { replace: true })}>हिन्दी</button>
        </nav>
        {steps.map(([title, hindiTitle, body, hindiBody]) => (
          <section key={title}>
            <h2>{copy(title, hindiTitle)}</h2>
            <p>{copy(body, hindiBody)}</p>
          </section>
        ))}
        <section>
          <h2>{copy("How many days does review take?", "समीक्षा में कितने दिन लगते हैं?")}</h2>
          <p>{copy("There is no fixed number of days. Timing depends on reviewer availability, whether your documents are complete, and whether corrections or additional checks are needed. Check My Properties for progress or contact Support if you need help.", "दिनों की कोई तय संख्या नहीं है। समय टीम की उपलब्धता, दस्तावेज़ पूरे होने और सुधार या अतिरिक्त जाँच की ज़रूरत पर निर्भर करता है। प्रगति देखने के लिए ‘मेरी प्रॉपर्टी’ खोलें या मदद के लिए सहायता टीम से संपर्क करें।")}</p>
          <p><Link to="/support">{copy("Contact Support", "सहायता से संपर्क करें")}</Link></p>
          <p><Link to="/terms-and-conditions">{copy("General Terms & Conditions", "सामान्य नियम और शर्तें")}</Link>{" · "}<Link to="/privacy-policy">{copy("Privacy Policy", "गोपनीयता नीति")}</Link></p>
        </section>
      </article>
    </PrivacyLayout>
  );
}
