import React from "react";
import RoleDashboard from "../components/RoleDashboard";
import { useAuthStore } from "../src/store/authStore";

export default function UserDashboard() {
  const user = useAuthStore((state) => state.user);
  const isKycDone = Boolean(user?.isVerifiedIdentity);
  const kycStatus = user?.kycStatus || (isKycDone ? "approved" : "not_submitted");

  const kycDescription = isKycDone
    ? "Your identity was verified by an authorized MalikSe verifier. You can post listings and send offers."
    : kycStatus === "pending"
      ? "Your KYC record is in the verifier review queue. Posting and offers unlock once approved."
      : kycStatus === "correction_required"
        ? "A verifier requested corrections to your KYC submission. Open KYC to view notes and resubmit."
        : kycStatus === "rejected"
          ? "Your previous KYC submission was declined. Open KYC to view details and submit updated documents."
          : "Submit your identity details & documents for Verifier approval to post properties and send offers.";

  const kycTag = isKycDone
    ? "Verified ✓"
    : kycStatus === "pending"
      ? "Pending Review"
      : kycStatus === "correction_required"
        ? "Correction Needed"
        : kycStatus === "rejected"
          ? "Declined"
          : "Required";

  const kycActionLabel = isKycDone || kycStatus === "pending" ? "View status" : "Verify now";

  return (
    <RoleDashboard
      role="user"
      title="Your Command Center"
      subtitle="Manage your properties, saved homes, KYC status, and buyer messages."
      sections={[
        {
          title: "My Listings",
          description: "Manage properties you posted and check buyer interest.",
          route: "/my-properties",
          icon: "home-work",
          tag: "Portfolio",
          accentColor: "#0A45B5",
          actionLabel: "Manage listings",
        },
        {
          title: "Saved Properties",
          description: "View and compare properties you bookmarked.",
          route: "/saved",
          icon: "bookmark-border",
          tag: "Wishlist",
          accentColor: "#E11D48",
          actionLabel: "View saved",
        },
        {
          title: "Identity & KYC",
          description: kycDescription,
          route: "/kyc",
          icon: "verified-user",
          tag: kycTag,
          accentColor: "#059669",
          actionLabel: kycActionLabel,
        },
        {
          title: "Site Visits",
          description: "Track scheduled property visits, 4-digit meetup codes, and assigned advisors (06:00 AM – 06:00 PM IST).",
          route: "/visits",
          icon: "event-available",
          tag: "Inspections",
          accentColor: "#0A45B5",
          actionLabel: "View site visits",
        },
        {
          title: "Chats & Inquiries",
          description: "Chat with buyers, sellers, and your assigned advisor.",
          route: "/messages",
          icon: "chat-bubble-outline",
          tag: "Messages",
          accentColor: "#7C3AED",
          actionLabel: "Open chats",
        },
        {
          title: "Draw Plot on Map",
          description: "Pin boundary points on satellite map to calculate area in Kattha & Sq.Ft.",
          route: "/post",
          icon: "layers",
          tag: "Satellite Map",
          accentColor: "#0284C7",
          actionLabel: "Start mapping",
        },
        {
          title: "Circle Rates & Trends",
          description: "Check indicative circle rate benchmarks and locality price trends.",
          route: "/insights",
          icon: "insights",
          tag: "Price Trends",
          accentColor: "#0F766E",
          actionLabel: "View rates",
        },
      ]}
    />
  );
}
