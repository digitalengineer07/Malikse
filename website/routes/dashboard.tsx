import React from "react";
import RoleDashboard from "../components/RoleDashboard";
import { useAuthStore } from "../src/store/authStore";

export default function UserDashboard() {
  const user = useAuthStore((state) => state.user);
  const role =
    user?.role === "agent"
      ? "agent"
      : user?.role === "malikse"
        ? "malikse"
        : "user";
  const isAgent = role === "agent";
  const isMalikSe = role === "malikse";
  const isKycDone = isMalikSe || Boolean(user?.isVerifiedIdentity);
  const kycStatus = user?.kycStatus || (isKycDone ? "approved" : "not_submitted");

  const kycDescription = isKycDone
    ? isAgent
      ? "Your Agent identity was verified by a MalikSe verifier. Your new listings publish directly."
      : "Your identity was verified by an authorized MalikSe verifier. You can post listings and send offers."
    : kycStatus === "pending"
      ? "Your KYC record is in the verifier review queue (never shared with Advisors). Posting unlocks once approved."
      : kycStatus === "correction_required"
        ? "A verifier requested corrections to your KYC submission. Open KYC to view notes and resubmit."
        : kycStatus === "rejected"
          ? "Your previous KYC submission was declined. Open KYC to view details and submit updated documents."
          : isAgent
            ? "Submit your Agent ID details for Verifier approval to unlock direct property publishing."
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

  const title = isMalikSe
    ? "MalikSe Official Desk"
    : isAgent
      ? "Agent Command Center"
      : "Your Command Center";
  const subtitle = isMalikSe
    ? "Publish and manage official MalikSe team listings directly on App & Website."
    : isAgent
      ? "Manage your direct-published listings, Agent KYC verification, and saved homes."
      : "Manage your properties, saved homes, KYC status, and buyer messages.";

  const sections = [
    {
      title: isMalikSe ? "MalikSe Listings" : "My Listings",
      description: isMalikSe
        ? "Manage official MalikSe listings published live across App & Website."
        : isAgent
          ? "Publish properties directly once your Agent KYC is approved."
          : "Manage properties you posted and check buyer interest.",
      route: "/my-properties" as const,
      icon: "home-work" as const,
      tag: "Portfolio",
      accentColor: "#0A45B5",
      actionLabel: "Manage listings",
    },
    {
      title: "Saved Properties",
      description: "View and compare properties you bookmarked.",
      route: "/saved" as const,
      icon: "bookmark-border" as const,
      tag: "Wishlist",
      accentColor: "#E11D48",
      actionLabel: "View saved",
    },
    ...(!isMalikSe
      ? [
          {
            title: isAgent ? "Agent KYC" : "Identity & KYC",
            description: kycDescription,
            route: "/kyc" as const,
            icon: "verified-user" as const,
            tag: kycTag,
            accentColor: "#059669",
            actionLabel: kycActionLabel,
          },
        ]
      : []),
    ...(!isMalikSe
      ? [
          {
            title: "Site Visits",
            description: "Track scheduled property visits, 4-digit meetup codes, and assigned advisors (06:00 AM – 06:00 PM IST).",
            route: "/visits" as const,
            icon: "event-available" as const,
            tag: "Inspections",
            accentColor: "#0A45B5",
            actionLabel: "View site visits",
          },
        ]
      : []),
    {
      title: "Chats & Inquiries",
      description: "Chat with your assigned MalikSe team.",
      route: "/messages" as const,
      icon: "chat-bubble-outline" as const,
      tag: "Messages",
      accentColor: "#7C3AED",
      actionLabel: "Open chats",
    },
    {
      title: "Draw Plot on Map",
      description: "Pin boundary points on satellite map to calculate area in Kattha & Sq.Ft.",
      route: "/post" as const,
      icon: "layers" as const,
      tag: "Satellite Map",
      accentColor: "#0284C7",
      actionLabel: "Start mapping",
    },
    {
      title: "Land tools",
      description: "Convert area and estimate a budget using your own rate.",
      route: "/insights" as const,
      icon: "insights" as const,
      tag: "Price Trends",
      accentColor: "#0F766E",
      actionLabel: "View rates",
    },
  ];

  return (
    <RoleDashboard
      role={role}
      title={title}
      subtitle={subtitle}
      sections={sections}
    />
  );
}
