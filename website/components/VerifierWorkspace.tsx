import React, { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { MaterialIcons } from "@/web/icons";
import { routeUrl } from "@/web/navigation";
import type { DashboardSection } from "./RoleDashboard";
import { VerifierAccountSettings } from "./MalikseMarketplace";
import AppHeader from "./AppHeader";
import WebFooter from "./WebFooter";
import "./VerifierWorkspace.css";

type Props = {
  title: string;
  subtitle: string;
  sections: DashboardSection[];
  account: { mobile?: string; email?: string; isVerifiedIdentity?: boolean };
  listings: { _id: string; title?: string; type?: string; status?: string; location?: { district?: string } }[];
  listingsLoading: boolean;
  listingsFailed: boolean;
};

export default function VerifierWorkspace({ title, subtitle, sections, account, listings, listingsLoading, listingsFailed }: Props) {
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === "#account-settings" || hash === "#identity-verification") {
      document.getElementById("account-settings")?.scrollIntoView();
    }
  }, [hash]);

  const primary = sections.find(tool => tool.route === "/verifier/kyc");
  const tools = sections.filter(tool => tool !== primary);
  return <div className="verifier-workspace">
    <AppHeader showBack={false} />
    <main>
      <header className="verifier-hero">
        <div className="verifier-wrap">
          <h1>{title}</h1>
          <p>{subtitle}</p>
          <div className="verifier-hero-details" aria-label="Verifier contact and identity status">
            {account.mobile && <span><MaterialIcons name="phone" size={16} color="currentColor" />+91 {account.mobile}</span>}
            {account.email && <span><MaterialIcons name="email" size={16} color="currentColor" />{account.email}</span>}
            <span className="verifier-identity-status" data-approved={Boolean(account.isVerifiedIdentity)}>
              {account.isVerifiedIdentity ? "Identity approved" : "Identity verification pending"}
            </span>
          </div>
        </div>
      </header>
      <div className="verifier-wrap verifier-body">
        <div className="verifier-grid" id="workspace-tools">
          {primary?.route && <section className="verifier-feature" aria-labelledby="verifier-feature-title">
            <span className="verifier-icon" aria-hidden="true"><MaterialIcons name="badge" size={24} color="currentColor" /></span>
            <div>
              <h2 id="verifier-feature-title">Identity review</h2>
              <p>Check submitted identity documents, approve eligible requests or ask for corrections.</p>
            </div>
            <Link className="verifier-primary" to={routeUrl(primary.route)}>Open KYC requests <span aria-hidden="true">→</span></Link>
          </section>}
          <section className="verifier-tools" aria-labelledby="verifier-tools">
            <h2 id="verifier-tools">Workspace tools</h2>
            {tools.map(tool => tool.route && (
              <Link className="verifier-tool" key={tool.title} to={routeUrl(tool.route)}>
                <span className="verifier-icon" aria-hidden="true"><MaterialIcons name={tool.icon || "fact-check"} size={21} color="currentColor" /></span>
                <div><h3>{tool.title}</h3><p>{tool.description}</p></div>
                <span className="verifier-arrow" aria-hidden="true">→</span>
              </Link>
            ))}
          </section>
        </div>
        <section id="posted-properties" className="verifier-tools verifier-listings" aria-labelledby="verifier-listings-title">
          <div className="verifier-listings-heading">
            <div>
              <h2 id="verifier-listings-title">My posted properties</h2>
              {!listingsLoading && !listingsFailed && <p>{listings.length} {listings.length === 1 ? "listing" : "listings"}</p>}
            </div>
            <div className="verifier-actions">
              <Link to="/my-properties">Manage listings</Link>
              <Link className="verifier-post" to="/post">Post a property</Link>
            </div>
          </div>
          {listingsLoading ? <p role="status">Loading your listings…</p> :
            listingsFailed ? <p role="status">Your listings couldn’t be loaded. Open Manage listings to try again.</p> :
            listings.length === 0 ? <p>No properties listed yet.</p> :
            listings.slice(0, 5).map(listing => (
              <Link className="verifier-tool" key={listing._id} to={`/verification/${listing._id}`}>
                <span className="verifier-icon" aria-hidden="true"><MaterialIcons name="real-estate-agent" size={21} color="currentColor" /></span>
                <div>
                  <h3>{listing.title || listing.type || "Property"}</h3>
                  <p>{[listing.location?.district, listing.status?.replaceAll("_", " ")].filter(Boolean).join(" · ")}</p>
                </div>
                <span className="verifier-arrow" aria-hidden="true">→</span>
              </Link>
            ))}
        </section>
        <VerifierAccountSettings />
      </div>
    </main>
    <WebFooter />
  </div>;
}
