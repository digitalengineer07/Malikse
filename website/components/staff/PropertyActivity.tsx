import React, { useState } from "react";
import { Link } from "react-router-dom";
import { workflowService, type Listing } from "../../src/services/workflowService";
import { StaffIcon } from "./StaffIcon";

export type PropertyRow = Pick<Listing, "_id" | "title" | "status"> & {
  location?: Listing["location"];
  createdAt?: string;
};

const labels: Record<string, string> = {
  pending: "Pending", advisor_verified: "Awaiting verification", correction_required: "Corrections needed",
  verified: "Verified", rejected: "Rejected", sold: "Sold", queued: "Queued", draft: "Draft",
  approve: "Approved", correction: "Corrections requested", reject: "Rejected", assigned: "Assigned", claimed: "Claimed",
};

function dateLabel(value?: string, withTime = false) {
  if (!value || !Number.isFinite(Date.parse(value))) return "";
  return new Date(value).toLocaleString("en-IN", {
    day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata",
    ...(withTime ? { hour: "numeric", minute: "2-digit", timeZoneName: "short" } : {}),
  });
}

function Facts({ title, facts }: { title: string; facts: [string, string | number | undefined][] }) {
  const available = facts.filter(([, value]) => value != null && value !== "");
  if (!available.length) return null;
  return <section className="record-detail-group">
    <h4>{title}</h4>
    <dl>{available.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
  </section>;
}

const yesNo = (value?: boolean) => value == null ? undefined : value ? "Yes" : "No";
const measurement = (value: number | undefined, unit: string) =>
  value == null ? undefined : value.toLocaleString("en-IN") + " " + unit;

function PropertyPhotos({ photos, loading }: { photos: string[]; loading: boolean }) {
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState<string[]>([]);
  const available = photos.filter(photo => !failed.includes(photo));
  const current = Math.min(index, available.length - 1);
  const photo = available[current];
  if (!photo) return <div className="showcase-placeholder" role="status">
    <StaffIcon name="house" />{loading ? "Loading property photos…" : "No property photo available"}
  </div>;
  return <div className="showcase-gallery">
    <img className="showcase-photo" src={photo} alt={`Property photo ${current + 1} of ${available.length}`}
      onError={() => setFailed(previous => [...previous, photo])} />
    {available.length > 1 && <div className="showcase-photo-controls" aria-label="Property photo gallery">
      <button type="button" aria-label="Previous photo" onClick={() => setIndex((current + available.length - 1) % available.length)}><StaffIcon name="back" /></button>
      <span aria-live="polite">{current + 1} / {available.length}</span>
      <button type="button" aria-label="Next photo" onClick={() => setIndex((current + 1) % available.length)}><StaffIcon name="forward" /></button>
    </div>}
  </div>;
}

export function PropertyActivity({ row, staffId, review = false, initiallyOpen = false }: {
  row: PropertyRow; staffId: string; review?: boolean; initiallyOpen?: boolean;
}) {
  const [property, setProperty] = useState<Listing>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function loadDetails() {
    if (busy || property) return;
    setFailed(false);
    setBusy(true);
    try { setProperty(await workflowService.detail(row._id)); }
    catch { setFailed(true); }
    finally { setBusy(false); }
  }

  const location = property?.location ?? row.location;
  const address = [...new Set([location?.mauza, location?.block, location?.district, location?.state].filter(Boolean))].join(", ");
  const owner = typeof property?.ownerId === "object" ? property.ownerId : undefined;
  const advisor = property?.assignedAdvisorId;
  const verifier = property?.assignedVerifierId;
  const events = (property?.verificationHistory ?? []).filter(event =>
    (event.actorId === staffId && ["approve", "reject", "correction", "claimed"].includes(event.action)) ||
    (event.staffId === staffId && event.action === "assigned")).reverse();
  const created = dateLabel(row.createdAt);
  const status = property?.status || row.status;

  return <article className={initiallyOpen ? "property-activity property-showcase" : "property-activity"}>
    <details open={initiallyOpen || undefined} onToggle={event => { if (event.currentTarget.open) void loadDetails(); }}>
      <summary>
        <span className="ico"><StaffIcon name={review ? "history" : "house"} /></span>
        <span className="record-title"><strong>{row.title || "Untitled property"}</strong>
          {address && <span>{address}</span>}
          {created && <small>Created {created}</small>}
        </span>
        <span className="record-status" data-status={status} title="Current listing status">{labels[status] || status}</span>
        <StaffIcon name="expand" />
      </summary>
      {initiallyOpen && <div className="showcase">
        <PropertyPhotos photos={[...new Set(property?.media?.photos?.filter(Boolean) ?? [])]} loading={!property && !failed} />
        <div className="showcase-heading">
          <span className="record-status" data-status={status}>{labels[status] || status}</span>
          <h3 className="disp">{property?.title || row.title || "Untitled property"}</h3>
          {address && <p>{address}</p>}
          <div className="showcase-facts">
            {property?.price != null && <div><small>Asking price</small><strong>₹{property.price.toLocaleString("en-IN")}</strong></div>}
            {property?.totalArea != null && <div><small>Total area</small><strong>{measurement(property.totalArea, "sq ft")}</strong></div>}
            {property?.type && <div><small>Property type</small><strong className="showcase-type">{property.type}</strong></div>}
          </div>
        </div>
      </div>}
      <div className="property-breakdown">
        <Facts title="Listing and pricing" facts={[
          ["Property ID", row._id], ["Type", initiallyOpen ? undefined : property?.type], ["Current status", initiallyOpen ? undefined : labels[status] || status],
          ["Asking price", initiallyOpen || property?.price == null ? undefined : "₹" + property.price.toLocaleString("en-IN")],
          ["Negotiable", yesNo(property?.negotiable)], ["Created", created],
          ["Published", dateLabel(property?.firstPublishedAt, true)], ["Last updated", dateLabel(property?.updatedAt, true)],
          ["Sold", dateLabel(property?.soldAt, true)],
        ]} />
        {property?.description && <section className="record-detail-group"><h4>Description</h4><p>{property.description}</p></section>}
        <Facts title="Address and land records" facts={[
          ["Street address", property?.streetAddress], ["Mauza", location?.mauza], ["Block", location?.block],
          ["District", location?.district], ["State", location?.state], ["PIN code", location?.pincode],
          ["Police station", location?.policeStation], ["Khata", property?.khata], ["Khesra", property?.khesra],
          ["Holding number", property?.holdingNumber],
          ["GPS coordinates", location?.lat != null && location.lng != null ? location.lat + ", " + location.lng : undefined],
          ["Recorded boundary points", property?.parcelPoints?.length],
        ]} />
        <Facts title="Area and features" facts={[
          ["Total area", initiallyOpen ? undefined : measurement(property?.totalArea, "sq ft")], ["Sellable area", measurement(property?.sellableArea, "sq ft")],
          ["Road width", measurement(property?.roadWidth, "ft")], ["Bedrooms", property?.bedrooms],
          ["Bathrooms", property?.bathrooms], ["Furnishing", property?.furnishing], ["Boundary", property?.boundary],
        ]} />
        <Facts title="Ownership and disclosures" facts={[
          ["Owner", owner?.name], ["Owner mobile", owner?.mobile], ["Possession", property?.disclosures?.possessionStatus],
          ["Loan declared", yesNo(property?.disclosures?.hasLoan)], ["Dispute declared", yesNo(property?.disclosures?.hasDispute)],
        ]} />
        <Facts title="Verification and files" facts={[
          ["Assigned advisor", typeof advisor === "object" ? advisor?.name : advisor],
          ["Assigned verifier", typeof verifier === "object" ? verifier?.name : verifier],
          ["Documents", property?.documents?.length], ["Photos", property?.media?.photos?.length], ["Videos", property?.media?.videos?.length],
          ["Identity verified", yesNo(property?.badges?.identityVerified)], ["Documents checked", yesNo(property?.badges?.documentsChecked)],
          ["Site visited", yesNo(property?.badges?.siteVisited)], ["Lawyer reviewed", yesNo(property?.badges?.lawyerReviewed)],
          ["Fully verified", yesNo(property?.badges?.fullyVerified)], ["Recorded correction or rejection reason", property?.rejectionReason],
        ]} />
        {busy && <p role="status">Loading property details…</p>}
        {failed && <div role="alert">Could not load details. <button className="btn-ghost" onClick={loadDetails}>Retry</button></div>}
        {events.length > 0 && <h4 className="record-timeline-title">Staff activity timeline</h4>}
        {events.map((event, index) => <div className="staff-event" key={event.at + index}>
          <strong>{labels[event.action]}</strong> <time>{dateLabel(event.at || event.report?.submittedAt, true)}</time>
          {event.fromStatus && event.toStatus && event.fromStatus !== event.toStatus &&
            <p>{labels[event.fromStatus] || event.fromStatus} → {labels[event.toStatus] || event.toStatus}</p>}
          {event.report?.gpsCheckIn && <p>Site check-in {event.report.gpsCheckIn.lat}, {event.report.gpsCheckIn.lng}
            {" · "}{dateLabel(event.report.gpsCheckIn.timestamp, true)}</p>}
          {event.report?.notes && <p>{event.report.notes}</p>}
          {event.report?.signature && <p>Signed by {event.report.signature}</p>}
          {event.report?.checklist && <ul>{Object.entries(event.report.checklist).map(([key, checked]) =>
            <li key={key}>{key.replace(/([A-Z])/g, " $1")} · {checked ? "Checked" : "Unchecked"}</li>)}</ul>}
        </div>)}
        <Link className="btn-navy" to={`/verification/${row._id}`}>Open verification <StaffIcon name="forward" /></Link>
      </div>
    </details>
  </article>;
}
