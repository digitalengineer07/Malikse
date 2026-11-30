import RoleDashboard from "../../components/RoleDashboard";
export default function Dashboard() {
 return <RoleDashboard role="verifier" title="Verifier dashboard" subtitle="Review Advisor-approved properties and publish after final approval." sections={[
 { title: "Pending reviews and history", description: "Open assigned work, claim unassigned reviews, approve, request corrections or reject.", route: "/verifier/properties", icon: "fact-check" },
 { title: "User profiles & contacts", description: "Search users and view mobile, email, and KYC details.", route: "/staff-users", icon: "people-outline" },
 { title: "Verified marketplace", description: "Browse published properties.", route: "/search", icon: "home-work" },
 ]} />;
}
