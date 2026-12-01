import RoleDashboard from "../../components/RoleDashboard";

export default function Dashboard() {
  return (
    <RoleDashboard
      role="verifier"
      title="Verifier dashboard"
      subtitle="Inspect user KYC submissions, review submitted properties, and manage published quality."
      sections={[
        {
          title: "KYC verification requests",
          description: "Review submitted user identity details, open ID documents, and approve or request corrections.",
          route: "/verifier/kyc",
          icon: "badge",
        },
        {
          title: "Property review queue",
          description: "Open assigned properties, claim pending reviews, approve, request corrections or decline.",
          route: "/verifier/properties",
          icon: "fact-check",
        },
        {
          title: "User profiles & contacts",
          description: "Search users and view mobile, email, and KYC verification status.",
          route: "/staff-users",
          icon: "people-outline",
        },
        {
          title: "Verified marketplace",
          description: "Browse published properties on the live marketplace.",
          route: "/search",
          icon: "storefront",
        },
      ]}
    />
  );
}
