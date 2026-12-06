import RoleDashboard from "../../components/RoleDashboard";

export default function AdminDashboard() {
  return (
    <RoleDashboard
      role="admin"
      title="Admin dashboard"
      subtitle="Manage staff accounts, user verifications, and the property review pipeline."
      sections={[
        {
          title: "Advisors and Verifiers",
          description: "Register new staff members, inspect workloads, and manage active access.",
          route: "/admin/staff",
          icon: "badge",
        },
        {
          title: "User accounts",
          description: "Review registered users, KYC documents, property listings, and deals.",
          route: "/admin/users",
          icon: "group",
        },
        {
          title: "Properties and verification history",
          description: "Track submissions, reviewer decisions, corrections, and pending assignments.",
          route: "/admin/properties",
          icon: "fact-check",
        },
        {
          title: "Moderation & Support Queue",
          description: "Review reported listings, conversations, user reports, and customer support tickets.",
          route: "/support",
          icon: "support-agent",
        },
        {
          title: "Land and market insights",
          description: "Edit the corridor cards and public land checks, or publish a dated market brief.",
          route: "/admin/website-insights",
          icon: "insights",
        },
        {
          title: "Verified marketplace",
          description: "Browse published owner-direct listings live on the marketplace.",
          route: "/search",
          icon: "storefront",
        },
      ]}
    />
  );
}
