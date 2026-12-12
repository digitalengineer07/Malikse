import RoleDashboard from "../../components/RoleDashboard";

export default function Dashboard() {
  return (
    <RoleDashboard
      role="verifier"
      title="Verifier dashboard"
      subtitle="Review identities, property listings and site visits."
      sections={[
        {
          title: "KYC verification requests",
          description: "Review submitted user identity details, open ID documents, and approve or request corrections.",
          route: "/verifier/kyc",
          icon: "badge",
        },
        {
          title: "Site visits",
          description: "Review visit requests and assign an advisor.",
          route: "/visits",
          icon: "event-available",
        },
        {
          title: "Property review queue",
          description: "Open assigned properties and claim pending reviews.",
          route: "/verifier/properties",
          icon: "fact-check",
        },
        {
          title: "Verified marketplace",
          description: "Browse live property listings.",
          route: "/search",
          icon: "storefront",
        },
      ]}
    />
  );
}
