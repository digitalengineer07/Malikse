import RoleDashboard from "../../components/RoleDashboard";

export default function AdminDashboard() {
  return (
    <RoleDashboard
      role="admin"
      title="Admin dashboard"
      subtitle="Track verification, manage your team and review customer requests."
      sections={[
        {
          title: "Staff directory",
          description: "Register new staff members, inspect workloads, and manage active access.",
          route: "/admin/staff",
          icon: "badge",
        },
        {
          title: "Clients, Agents & MalikSe",
          description: "Monitor registered Clients, KYC-verified Agents, and the official MalikSe account.",
          route: "/admin/users",
          icon: "group",
        },
        {
          title: "Site visits",
          description: "View requested visits, assign available advisors & track GPS checks.",
          route: "/visits",
          icon: "event-available",
        },
        {
          title: "Property reviews",
          description: "Track submissions, reviewer decisions, corrections, and pending assignments.",
          route: "/admin/properties",
          icon: "fact-check",
        },
        {
          title: "Moderation and support",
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
