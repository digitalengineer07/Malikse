import React, { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { MaterialIcons } from "@/web/icons";
import type { Listing } from "../src/services/workflowService";
import { statusLabels } from "../src/services/workflowService";
import type { UserRole } from "../src/types/auth.types";
import AppHeader from "./AppHeader";
import WebFooter from "./WebFooter";
import PropertyImage from "./PropertyImage";
import MiniMapPreview from "./MiniMapPreview";
import "./VerificationWorkspace.css";

type Fact = readonly [string, ReactNode];
const yesNo = (value?: boolean) => value == null ? undefined : value ? "Yes" : "No";
const measure = (value?: number, unit = "sq ft") => value != null && Number.isFinite(value) ? value.toLocaleString("en-IN") + " " + unit : undefined;
const person = (value: Listing["assignedAdvisorId"]) => typeof value === "string" ? value : value?.name;

function Facts({ items }: { items: Fact[] }) {
  return <dl className="vw-facts">{items.map(([key, value]) =>
    <div key={key}><dt>{key}</dt><dd>{value == null || value === "" ? "—" : value}</dd></div>)}</dl>;
}

export function WorkspaceCard({ title, icon, children, id }: React.PropsWithChildren<{ title: string; icon: string; id?: string }>) {
  return <section className="vw-card" id={id}><header><span className="vw-icon" aria-hidden="true"><MaterialIcons name={icon} size={21} color="currentColor" /></span>
    <h2>{title}</h2></header>{children}</section>;
}

function Gallery({ photos, title }: { photos: string[]; title: string }) {
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState<string[]>([]);
  const url = photos[index];
  return <figure className="vw-gallery">
    {failed.includes(url) ? <span>Photo unavailable</span> :
      <PropertyImage source={{ uri: url }} thumbnailWidth={900} accessibilityLabel={title + ", photo " + (index + 1)}
        resizeMode="cover" style={{ width: "100%", height: "100%" }} onError={() => setFailed(old => [...old, url])} />}
    {photos.length > 1 && <figcaption>
      <button aria-label="Previous photo" disabled={index === 0} onClick={() => setIndex(index - 1)}>←</button>
      <span aria-live="polite">{index + 1} / {photos.length}</span>
      <button aria-label="Next photo" disabled={index === photos.length - 1} onClick={() => setIndex(index + 1)}>→</button>
    </figcaption>}
  </figure>;
}

export function WorkspaceLayout({ role, property, loading, busy, error, refresh, children }: React.PropsWithChildren<{
  role: UserRole; property: Listing | null; loading: boolean; busy: boolean; error: string; refresh: () => void;
}>) {
  const title = property?.title || [property?.type, property?.location?.district].filter(Boolean).join(" in ") || "Property details";
  const where = [property?.location?.block, property?.location?.district, property?.location?.state].filter(Boolean).join(", ");
  const photos = property?.media?.photos?.filter(Boolean) || [];
  return <div className="vw-shell"><AppHeader showBack={false} showNavLinks showPostPropertyBtn />
    <main className="vw-page"><header className="vw-hero"><div className="vw-wrap">
      <div className="vw-toolbar"><Link className="vw-back" to={role === "user" ? "/my-properties" : "/" + role + "/properties"}>
        <MaterialIcons name="arrow-back" size={17} color="currentColor" />{role === "user" ? "My properties" : "Verification queue"}</Link>
        <button className="vw-refresh" disabled={loading || busy} onClick={refresh}><MaterialIcons name="refresh" size={18} color="currentColor" />Refresh</button></div>
      <div className="vw-lead"><div>
        <p className="vw-eyebrow">Verification workspace</p>
        <h1>{property ? title : "Property details"}</h1>
        {property && <div className="vw-meta">
          {property.status && <span className="vw-badge" data-status={property.status}>{statusLabels[property.status] || property.status}</span>}
          {where && <span className="vw-place"><MaterialIcons name="location-on" size={17} color="currentColor" />{where}</span>}
        </div>}
      </div>{photos.length > 0 && <Gallery key={property?._id} photos={photos} title={title} />}</div>
    </div></header>
    <div className="vw-wrap vw-content">
      {property && <section className="vw-summary" aria-label="Listing summary"><Facts items={[
        ["Asking price", property.price != null ? "₹" + property.price.toLocaleString("en-IN") : undefined],
        ["Total area", measure(property.totalArea)], ["Sellable area", measure(property.sellableArea)],
        ["Pricing", property.negotiable == null ? undefined : property.negotiable ? "Negotiable" : "Fixed price"],
      ]} /></section>}
      {error && <div className="vw-error" role="alert">{error}</div>}
      {loading && <div className="vw-card vw-loading" role="status">Loading verification workspace…</div>}
      {children}
    </div></main><WebFooter /></div>;
}

export function ListingOverview({ property: p, documents }: { property: Listing; documents: ReactNode }) {
  const loc = p.location;
  const gps = Number.isFinite(loc?.lat) && Number.isFinite(loc?.lng) ? loc.lat + ", " + loc.lng : "";
  const owner = typeof p.ownerId === "object" ? p.ownerId : undefined;
  return <div className="vw-columns">
    <div className="vw-stack">
      <WorkspaceCard title="Listing details" icon="home">
        {p.description && <p className="vw-description">{p.description}</p>}
        <Facts items={[["Property type", p.type], ["Property ID", p._id], ["Possession", p.disclosures?.possessionStatus],
          ["Loan declared", yesNo(p.disclosures?.hasLoan)], ["Dispute declared", yesNo(p.disclosures?.hasDispute)]]} />
      </WorkspaceCard>
      <WorkspaceCard title="Location and land records" icon="map">
        <div className="vw-map">{loc && <MiniMapPreview property={{ id: p._id, type: p.type, status: p.status, price: p.price, location: loc, parcelPoints: p.parcelPoints }} />}</div>
        {gps && <div className="vw-mapbar"><span>GPS · {gps}</span><a href={"https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(gps)} target="_blank" rel="noreferrer">Open in Maps ↗</a></div>}
        <Facts items={[["Street address", p.streetAddress], ["Block", loc?.block], ["District", loc?.district], ["State", loc?.state],
          ["PIN code", loc?.pincode], ["Mauza", loc?.mauza], ["Police station", loc?.policeStation],
          ["Khata", p.khata], ["Khesra", p.khesra], ["Holding number", p.holdingNumber], ["Boundary", p.boundary], ["Road width", measure(p.roadWidth, "ft")]]} />
        {!!p.parcelPoints?.length && <details className="vw-boundary"><summary>Recorded boundary points ({p.parcelPoints.length})</summary>
          <ol>{p.parcelPoints.map((pt,i) => <li key={i}>{pt.lat}, {pt.lng}</li>)}</ol></details>}
      </WorkspaceCard>
    </div>
    <div className="vw-stack">
      <WorkspaceCard title="Seller and reviewers" icon="people">
        <Facts items={[["Seller", owner?.name || (typeof p.ownerId === "string" ? p.ownerId : undefined)], ["Mobile", owner?.mobile],
          ["Advisor", person(p.assignedAdvisorId) || "Awaiting assignment"], ["Verifier", person(p.assignedVerifierId) || "Awaiting assignment"]]} />
      </WorkspaceCard>
      <WorkspaceCard title="Documents" icon="folder-open">{documents}</WorkspaceCard>
      {!!p.media?.videos?.length && <WorkspaceCard title="Property videos" icon="videocam">
        {p.media.videos.map((url,i) => <a className="vw-resource" key={i} href={url} target="_blank" rel="noreferrer">View property video {i + 1} ↗</a>)}
      </WorkspaceCard>}
    </div>
  </div>;
}
