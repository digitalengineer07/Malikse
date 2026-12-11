import RoleDashboard from "../../components/RoleDashboard";
export default function Dashboard() {
 return <RoleDashboard role="advisor" title="Advisor dashboard" subtitle="Review submitted properties, verify assigned site visits, and guide buyers." sections={[
 { title: "Site visits", description: "Open assigned visits, verify buyer 4-digit code, unlock maps & complete GPS checks.", route: "/visits", icon: "event-available" },
 { title: "Pending reviews and history", description: "Open assigned work, claim unassigned reviews, approve, request corrections or reject.", route: "/advisor/properties", icon: "fact-check" },
 { title: "Verified marketplace", description: "Browse published properties.", route: "/search", icon: "home-work" },
 ]} />;
}
