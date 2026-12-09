import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { type Listing, type Review } from "../../src/services/workflowService";
import { addParcelBaseLayer, hasParcelBoundary } from "../../src/utils/parcelMap";
import { StaffIcon } from "./StaffIcon";
import type { PropertyRow } from "./PropertyActivity";

const missing = "—";
const money = (value?: number) => value == null ? missing : "₹" + value.toLocaleString("en-IN", { maximumFractionDigits: 2 });
const area = (value?: number) => value == null ? missing : value.toLocaleString("en-IN") + " sq ft";
const yesNo = (value?: boolean) => value == null ? missing : value ? "Yes" : "No";
const date = (value?: string, time = true) => value && Number.isFinite(Date.parse(value))
  ? new Date(value).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata",
    ...(time ? { hour: "numeric", minute: "2-digit", timeZoneName: "short" } : {}) }) : missing;

const sections = [["ov","Overview"],["ver","Verification"],["med","Media"],["loc","Location"],
  ["lst","Listing"],["fea","Features"],["own","Ownership"],["tl","Timeline"]];
const checks = [["identityVerified","Identity verified"],["documentsChecked","Documents checked"],
  ["siteVisited","Site visited"],["lawyerReviewed","Lawyer reviewed"],["fullyVerified","Fully verified"]] as const;
const statuses: Record<string, string> = { verified: "Verified", pending: "Open", advisor_verified: "Open",
  correction_required: "Corrections needed", sold: "Sold", rejected: "Rejected", queued: "Queued", draft: "Draft" };

function Copy({ value, label = "Copy" }: { value: string; label?: string }) {
  const [feedback, setFeedback] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  async function copy() {
    clearTimeout(timer.current);
    try { await navigator.clipboard.writeText(value); setFeedback("Copied"); }
    catch { setFeedback("Copy failed"); }
    timer.current = setTimeout(() => setFeedback(""), 1500);
  }
  return <button className="cp" type="button" onClick={copy} aria-live="polite">{feedback || label}</button>;
}

function Block({ id, title, children }: React.PropsWithChildren<{ id: string; title: string }>) {
  return <section className="card blk blkx" id={"s-" + id}><h3 className="disp">{title}</h3>{children}</section>;
}

function Rows({ entries, className = "" }: { entries: [string, React.ReactNode][]; className?: string }) {
  return <div className={"rows " + className}>{entries.map(([label, value]) =>
    <div className="r" key={label}><small>{label}</small><b>{value == null || value === "" ? missing : value}</b></div>)}</div>;
}

function OverviewCard({ property, row }: { property: Partial<Listing>; row: PropertyRow }) {
  const [failed, setFailed] = useState(false);
  const cover = property.media?.photos?.find(Boolean);
  const location = property.location ?? row.location;
  const address = [...new Set([location?.block, location?.mauza, location?.district, location?.state].filter(Boolean))].join(", ");
  return <section className="card hero2 blkx" id="s-ov">
    <div className="art">{cover && !failed ? <img decoding="async" src={cover} alt={`Cover photo of ${property.title || row.title || "the property"}`} onError={() => setFailed(true)} /> :
      <svg aria-hidden="true" viewBox="0 0 340 220"><rect x="30" y="80" width="200" height="140" rx="6" fill="#F7F4EC"/><rect x="60" y="40" width="140" height="50" rx="6" fill="#FFF1C0"/><rect x="230" y="110" width="80" height="110" rx="6" fill="#14263E"/><path fill="#14263E" d="M50 105h34v34H50zm52 0h34v34h-34zm52 0h34v34h-34z"/><path fill="#FCC61C" d="M50 160h34v60H50z"/><path fill="#1C3556" d="M102 160h86v60h-86z"/></svg>}</div>
    <div className="hi"><span className={(property.status ?? row.status) === "verified" ? "st" : "st o"}>{statuses[property.status ?? row.status] ?? property.status ?? row.status ?? missing}</span>
      <h2 className="disp">{property.title || row.title || missing}</h2><div className="loc"><StaffIcon name="pin" />{address || missing}</div>
      <div className="kp"><div><small>Asking price</small><b>{money(property.price)}</b></div>
        <div><small>Total area</small><b>{area(property.totalArea)}</b></div>
        <div><small>Property type</small><b className="history-capitalize">{property.type || missing}</b></div></div>
    </div>
  </section>;
}

function PriceTiles({ property }: { property: Listing }) {
  const perFoot = property.totalArea > 0 && property.price != null ? money(property.price / property.totalArea) + " / sq ft" : missing;
  return <div className="pt">{[["Asking price",money(property.price)],["Price per sq ft",perFoot],
    ["Negotiable",yesNo(property.negotiable)],["Status",statuses[property.status] ?? property.status ?? missing]].map(([label,value]) =>
      <div key={label}><small>{label}</small><b>{value}</b></div>)}</div>;
}

const verifierChecks = [
  ["ownership","Ownership"], ["location","Location"], ["boundaries","Boundaries and access"],
  ["area","Area"], ["disclosures","Owner disclosures"], ["documentsReviewed","Available documents"],
] as const;

function VerifierReport({ property, staffId }: { property: Listing; staffId: string }) {
  const latest = property.verifierReview;
  const review: Review | undefined = latest?.actorId === staffId ? latest :
    (property.verificationHistory ?? []).slice().reverse()
      .find(event => event.actorId === staffId && event.report?.role === "verifier")?.report;
  const decisions: Record<string, string> = {
    approve: "Approved", correction: "Corrections requested", reject: "Rejected",
  };
  return <section className="card blk blkx verifier-report" id="s-ver">
    <div className="ph"><h3 className="disp">Verifier checklist</h3>
      <span className="tab">{review ? decisions[review.decision] ?? missing : "No report submitted"}</span></div>
    <div className="chk">{verifierChecks.map(([key, label]) => {
      const checked = review?.checklist?.[key];
      return <div key={key} className={checked ? "ck y" : "ck"}>
        <i aria-hidden="true">{checked ? <StaffIcon name="check" /> : missing}</i>
        <span>{label}<small>{checked == null ? "Unrecorded" : checked ? "Reviewed" : "Not checked"}</small></span>
      </div>;
    })}</div>
    {review && <Rows entries={[
      ["Submitted", date(review.submittedAt)], ["Signed by", review.signature], ["Review notes", review.notes],
      ["Site check-in", review.gpsCheckIn ? `${review.gpsCheckIn.lat}, ${review.gpsCheckIn.lng}` : missing],
      ["Check-in time", date(review.gpsCheckIn?.timestamp)],
    ]} />}
  </section>;
}

function VerificationCard({ property, verifier }: { property: Listing; verifier: boolean }) {
  const badges = property.badges;
  const inconsistent = badges?.fullyVerified === true && checks.slice(0, 4).some(([key]) => badges[key] === false);
  useEffect(() => { if (inconsistent) console.warn("Inconsistent verification checks for property", property._id); }, [inconsistent, property._id]);
  const completed = checks.filter(([key]) => badges?.[key] === true).length;
  const next = checks.find(([key]) => badges?.[key] !== true);
  const circumference = 2 * Math.PI * 45;
  return <section className="card prog blkx" id={verifier ? undefined : "s-ver"}><div className="ph">
    <h3 className="disp">{verifier ? "Listing verification status" : "Verification progress"}</h3><span className="tab">{badges ? completed + " of 5 complete" : missing}</span>
    </div><div className="ringw"><div className="ring"><svg viewBox="0 0 110 110" aria-hidden="true">
      <circle cx="55" cy="55" r="45" style={{stroke:"var(--line)"}} />
      <circle cx="55" cy="55" r="45" style={{stroke:"var(--sun)"}} strokeDasharray={circumference} strokeDashoffset={circumference * (1 - completed / 5)} />
    </svg><b>{badges ? completed * 20 + "%" : missing}</b></div>
    <div className="nxt"><small>Next step</small><b>{badges ? next?.[1] || "All steps complete" : missing}</b>
      {inconsistent && <p role="status">Recorded as fully verified with incomplete checks.</p>}</div></div>
    <div className="chk">{checks.map(([key,label]) => <div key={key} className={badges?.[key] ? "ck y" : "ck"}>
      <i>{badges?.[key] ? <StaffIcon name="check" /> : missing}</i>{label}</div>)}</div>
  </section>;
}

function MediaGallery({ property }: { property: Listing }) {
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState<string[]>([]);
  const photos = (property.media?.photos ?? []).filter(photo => photo && !failed.includes(photo));
  const current = Math.min(index, photos.length - 1);
  const photo = photos[current];
  return <Block id="med" title="Photos, videos and documents"><div className="gal">
    <div className={photo ? "gt ph1" : "gt em ph1"}>{photo ? <>
      <img loading="lazy" decoding="async" src={photo} alt={`Property photo ${current + 1} of ${photos.length}`} onError={() => setFailed(previous => [...previous, photo])} />
      <div className="gallery-count" aria-live="polite">{current + 1} / {photos.length}</div>
      {photos.length > 1 && <div className="gallery-controls">
        <button aria-label="Previous photo" onClick={() => setIndex((current + photos.length - 1) % photos.length)}>←</button>
        <button aria-label="Next photo" onClick={() => setIndex((current + 1) % photos.length)}>→</button>
      </div>}</> : <div><StaffIcon name="house" /><b>No photos available</b></div>}</div>
    {([["Videos",property.media?.videos?.length],["Documents",property.documents?.length]] as const).map(([label,count]) =>
      <div key={label} className="gt em"><div><span className="ico"><StaffIcon name="work" /></span><b>{count ?? missing} {label.toLowerCase()}</b>
        {count === 0 && "None uploaded"}</div></div>)}
  </div></Block>;
}

function LocationCard({ property }: { property: Listing }) {
  const container = useRef<HTMLDivElement>(null);
  const { lat, lng } = property.location ?? {};
  const valid = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  const points = property.parcelPoints;
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!valid || !container.current) return;
    if (typeof IntersectionObserver === "undefined") { setVisible(true); return; }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setVisible(true); observer.disconnect(); }
    }, { rootMargin: "240px" });
    observer.observe(container.current);
    return () => observer.disconnect();
  }, [valid]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!valid || !visible) return;
    let active = true;
    let map: import("leaflet").Map | undefined;
    import("leaflet").then(module => {
      if (!active || !container.current) return;
      const leaflet = module.default || module;
      map = leaflet.map(container.current, { scrollWheelZoom: false }).setView([lat, lng], 17);
      addParcelBaseLayer(leaflet, map).on("tileerror", () => { if (active) setFailed(true); });
      leaflet.circleMarker([lat,lng], { radius: 8, color: "#14263E", fillColor: "#FCC61C", fillOpacity: 1 }).addTo(map);
      if (hasParcelBoundary(points) && points) {
        const polygon = leaflet.polygon(points.map(point => [point.lat, point.lng]), {
          color: "#FCC61C", weight: 3, dashArray: "7 6", fillOpacity: .18,
        }).addTo(map);
        map.fitBounds(polygon.getBounds().extend([lat, lng]), { padding: [24,24], maxZoom: 19 });
      }
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; map?.remove(); };
  }, [valid, visible, lat, lng, points]);
  const gps = lat + ", " + lng;
  const location = property.location;
  return <Block id="loc" title="Location and land records">
    {valid && <div className="map"><div className="map-frame" ref={container} aria-label="Map of the property location" />
      <div className="mp"><span>{failed ? "Map imagery unavailable · " : ""}{gps}</span>
        <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(gps)}`} target="_blank" rel="noreferrer">Open in Maps</a>
        <Copy value={gps} label="Copy GPS" /></div></div>}
    <Rows className="loc-rows" entries={[
      ["Street address",property.streetAddress],["Block",location?.block],["District",location?.district],["State",location?.state],
      ["PIN code",location?.pincode],["Boundary points",points?.length],["Mauza",location?.mauza],
      ["Police station",location?.policeStation],["Khata",property.khata],["Khesra",property.khesra],["Holding number",property.holdingNumber],
    ]} />
  </Block>;
}

function ListingCard({ property, row }: { property: Listing; row: PropertyRow }) {
  return <Block id="lst" title="Listing and pricing"><Rows entries={[
    ["Property ID",<>{row._id}<Copy value={row._id} /></>],
    ["Negotiable",property.negotiable == null ? missing : <span className={property.negotiable ? "yn" : "yn n"}>{yesNo(property.negotiable)}</span>],
    ["Created",date(row.createdAt,false)],["Published",date(property.firstPublishedAt)],["Last updated",date(property.updatedAt)],
  ]} />{property.description && <p>{property.description}</p>}</Block>;
}

function FeaturesCard({ property }: { property: Listing }) {
  return <Block id="fea" title="Area and features"><div className="feat">
    {[["Sellable area",area(property.sellableArea)],["Bedrooms",property.bedrooms],
      ["Bathrooms",property.bathrooms],["Furnishing",property.furnishing]].map(([label,value]) =>
      <div className="ft" key={label}><span className="ico"><StaffIcon name={label === "Sellable area" ? "work" : "house"} /></span>
        <div><b className="history-capitalize">{value ?? missing}</b><small>{label}</small></div></div>)}
  </div>{(property.boundary || property.roadWidth != null) && <Rows entries={[
    ["Boundary",property.boundary],["Road width",property.roadWidth == null ? missing : property.roadWidth + " ft"],
  ]} />}</Block>;
}

function OwnershipCard({ property }: { property: Listing }) {
  const owner = typeof property.ownerId === "object" ? property.ownerId?.name : undefined;
  const advisor = typeof property.assignedAdvisorId === "object" ? property.assignedAdvisorId?.name : undefined;
  const verifier = typeof property.assignedVerifierId === "object" ? property.assignedVerifierId?.name : undefined;
  return <Block id="own" title="Ownership and disclosures"><Rows entries={[
    ["Owner",owner],["Possession",property.disclosures?.possessionStatus],["Assigned advisor",advisor],["Assigned verifier",verifier],
  ]}/><div className="flags">
    {([["Loan declared",property.disclosures?.hasLoan],["Dispute declared",property.disclosures?.hasDispute]] as const).map(([label,value]) =>
      <div className={value ? "fg2" : "fg2 neutral-flag"} key={label}><i>{value ? <StaffIcon name="check" /> : missing}</i>
        <div><small>{label}</small><b>{yesNo(value)}</b></div></div>)}
  </div></Block>;
}

function Timeline({ property, row, staffId, staffName }: { property: Listing; row: PropertyRow; staffId: string; staffName?: string }) {
  const events = [
    { at: row.createdAt, title: "Listing created", notes: "" },
    { at: property.firstPublishedAt, title: "Published", notes: "" },
    { at: property.updatedAt, title: "Last updated", notes: "" },
    ...(property.verificationHistory ?? []).filter(event =>
      (event.action === "assigned" && event.staffId === staffId) ||
      (event.actorId === staffId && ["claimed","approve","correction","reject"].includes(event.action)))
      .map(event => ({ at: event.at, title: ({
        assigned: staffName ? "Assigned to " + staffName : "Assigned", claimed: "Claimed",
        approve: "Approved", correction: "Corrections requested", reject: "Rejected",
      })[event.action], notes: event.report?.notes })),
  ].filter(event => event.at && Number.isFinite(Date.parse(event.at)))
    .sort((first, second) => Date.parse(first.at!) - Date.parse(second.at!));
  return <Block id="tl" title="Staff activity timeline"><div className="tl2">{events.length ? events.map((event,index) =>
    <div className="te" key={index}><time dateTime={event.at}>{date(event.at)}</time><i aria-hidden="true" />
      <div><b>{event.title}</b>{event.notes && <small>{event.notes}</small>}</div></div>) : missing}</div></Block>;
}

function ActionBar({ id, verifier }: { id: string; verifier: boolean }) {
  return <div className="card act"><div className="action-copy"><b>{verifier ? "Verification workspace" : "Ready to review?"}</b>
    <p>{verifier ? "View supporting records and review history for this property." : "Open the full verification workspace for this property."}</p></div>
    <Link className="btn-sun" to={`/verification/${id}`}>Open verification <StaffIcon name="forward" /></Link></div>;
}

export function PropertyDetail({ row, staffId, staffName, loadProperty, nextId, verifier = false }: {
  row: PropertyRow; staffId: string; staffName?: string;
  loadProperty: (id: string) => Promise<Listing>; nextId?: string; verifier?: boolean;
}) {
  const [property, setProperty] = useState<Listing>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [section, setSection] = useState("ov");
  const navRef = useRef<HTMLElement>(null);
  const preferredSection = useRef<string | null>(null);

  useEffect(() => {
    const nav = navRef.current;
    if (!property || !nav) return;
    let frame = 0;

    function updateSection() {
      frame = 0;
      const readingLine = nav!.getBoundingClientRect().bottom + 24;
      let active = sections[0][0];
      let nearest = -Infinity;
      for (const [id] of sections) {
        const target = document.getElementById("s-" + id);
        if (!target) continue;
        const top = target.getBoundingClientRect().top;
        if (top <= readingLine && (top > nearest + 1 || (Math.abs(top - nearest) <= 1 && id === preferredSection.current))) {
          active = id;
          nearest = top;
        }
      }
      setSection(active);
    }

    function scheduleUpdate() {
      if (!frame) frame = window.requestAnimationFrame(updateSection);
    }

    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate);
    scheduleUpdate();
    return () => {
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
      window.cancelAnimationFrame(frame);
    };
  }, [property]);

  useEffect(() => {
    const nav = navRef.current;
    const chip = nav?.querySelector('[aria-current="location"]');
    if (!nav || !chip) return;
    const bounds = nav.getBoundingClientRect();
    const active = chip.getBoundingClientRect();
    if (active.right > bounds.right) nav.scrollLeft += active.right - bounds.right;
    else if (active.left < bounds.left) nav.scrollLeft -= bounds.left - active.left;
  }, [section, property]);
  useEffect(() => {
    let active = true;
    setError(false);
    loadProperty(row._id).then(value => { if (active) setProperty(value); })
      .catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [row._id, attempt, loadProperty]);
  useEffect(() => {
    if (!property || !nextId) return;
    const timer = setTimeout(() => { void loadProperty(nextId).catch(() => {}); }, 350);
    return () => clearTimeout(timer);
  }, [property, nextId, loadProperty]);
  if (error) return <div className="card record-error" role="alert">Could not load property details.
    <button className="btn-sun" onClick={() => setAttempt(value => value + 1)}>Retry</button></div>;
  const navigation = (
    <nav ref={navRef} className="nav2" aria-label="Property sections" inert={!property} style={property ? undefined : { visibility: "hidden" }}>{sections.map(([id,label]) =>
      <a key={id} className={section === id ? "on" : undefined} aria-current={section === id ? "location" : undefined}
        href={"#s-" + id} onClick={() => { preferredSection.current = id; setSection(id); }}>{label}</a>)}</nav>
  );
  return <>
    {navigation}
    <OverviewCard property={property ?? row} row={row} />
    {!property ? <div className="card record-loading" role="status" aria-busy="true">Loading property details…</div> : <>
    <PriceTiles property={property} />
    {verifier && <VerifierReport property={property} staffId={staffId} />}
    <VerificationCard property={property} verifier={verifier} /><MediaGallery property={property} /><LocationCard property={property} />
    <div className="cols"><ListingCard property={property} row={row} /><FeaturesCard property={property} /></div>
    <OwnershipCard property={property} /><Timeline property={property} row={row} staffId={staffId} staffName={staffName} />
    <ActionBar id={row._id} verifier={verifier} />
    </>}
  </>;
}
