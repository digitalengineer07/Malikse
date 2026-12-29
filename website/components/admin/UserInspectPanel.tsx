import React, { useEffect, useId, useState } from "react";
import { Link } from "react-router-dom";
import { Linking } from "react-native";
import { MaterialIcons } from "@/web/icons";
import api from "../../src/services/authService";
import { errorMessage } from "../../src/hooks/useStaff";
import { approved, type Account, type Decision, type RoleChangeResult } from "../../src/hooks/useUsers";

export type IconName = React.ComponentProps<typeof MaterialIcons>["name"];
export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return <span className="account-icon" aria-hidden="true"><MaterialIcons name={name} size={size} /></span>;
}
export function joinedDate(value?: string) {
  return value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleDateString("en-IN", {
    day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata",
  }) : "—";
}
export function KycBadge({ user, ignoreSuspension = false }: { user: Account; ignoreSuspension?: boolean }) {
  const suspended = user.isSuspended && !ignoreSuspension;
  if (!suspended && user.role === "malikse") {
    return <span className="kb ap"><Icon name="verified-user" size={14} />Team exempt</span>;
  }
  const verified = approved(user);
  const status = user.kycStatus;
  const pending = status === "pending" || status === "submitted";
  const label = suspended ? "Suspended" : verified ? "KYC approved" :
    pending ? "Under review" : status === "correction_required" ? "Corrections requested" :
      status === "rejected" ? "Rejected" : status === "not_submitted" ? "Not submitted" : "—";
  const tone = suspended || status === "rejected" ? "sus" : verified ? "ap" : pending || status === "correction_required" ? "pe" : "";
  return <span className={`kb ${tone}`}><Icon name={suspended ? "lock" : verified ? "check" : "person"} size={14} />{label}</span>;
}
function PanelTitle({ icon, children }: React.PropsWithChildren<{ icon: IconName }>) {
  return <div className="xh"><h4><span className="ico"><Icon name={icon} size={20} /></span>{children}</h4></div>;
}

function KycCard({ user, busy, onDecision }: {
  user: Account; busy: boolean; onDecision: (action: Decision, notes: string) => Promise<boolean>;
}) {
  const [remarks, setRemarks] = useState("");
  const [opening, setOpening] = useState<string>();
  const [documentError, setDocumentError] = useState("");
  if (user.role === "malikse") {
    return <section className="xc">
      <div className="xh"><h4><span className="ico"><Icon name="badge" size={20} /></span>Identity verification &amp; KYC</h4><KycBadge user={user} ignoreSuspension /></div>
      <div className="okb"><Icon name="verified-user" />Official MalikSe account — exempt from personal KYC verification and publishes listings directly.</div>
    </section>;
  }
  const documents = user.kycDocuments ?? [];
  const verified = approved(user);
  const step = verified || user.kycStatus === "rejected" || user.kycStatus === "correction_required" ? 2 : documents.length ? 1 : 0;
  const submission = user.kycDetails;
  const submissionFields = [
    ["Full name", submission?.fullName], ["Document type", submission?.documentType],
    ["Document number", submission?.documentNumberMasked || submission?.documentLast4],
    ["Date of birth", submission?.dateOfBirth], ["District", submission?.district],
    ["PIN code", submission?.pincode], ["Address", submission?.address],
  ].filter(([, value]) => value?.trim());
  const length = remarks.trim().length;
  async function openDocument(id: string) {
    setOpening(id);
    setDocumentError("");
    try {
      const { data } = await api.post<{ url: string }>(`/users/kyc/${encodeURIComponent(id)}/download`);
      await Linking.openURL(data.url);
    } catch { setDocumentError("Could not open the identity document."); }
    finally { setOpening(undefined); }
  }
  async function submit(action: Decision) {
    if (await onDecision(action, remarks)) setRemarks("");
  }
  return <section className="xc">
    <div className="xh"><h4><span className="ico"><Icon name="badge" size={20} /></span>Identity verification &amp; KYC</h4><KycBadge user={user} ignoreSuspension /></div>
    <div className="stp" aria-label="Identity review progress">
      {["Documents","Review","Decision"].map((label,index) => <React.Fragment key={label}>
        {index > 0 && <b className="sln" aria-hidden="true" />}
        <div className={`sp ${verified || index < step ? "done" : index === step ? "now" : ""}`} aria-current={!verified && index === step ? "step" : undefined}>
          <i aria-hidden="true">{verified || index < step ? <Icon name="check" size={14} /> : index + 1}</i><span>{label}</span>
        </div>
      </React.Fragment>)}
    </div>
    <div className="xl">Uploaded documents ({documents.length})</div>
    {documents.length ? documents.map((id,index) => <div className="dt" key={id}>
      <span className="dti"><Icon name="description" /></span><div><b>Identity document {index + 1}</b></div>
      <button className="vb" disabled={!!opening || busy} onClick={() => void openDocument(id)}>{opening === id ? "Opening…" : "View"}</button>
    </div>) : <div className="dt none"><span className="dti"><Icon name="description" /></span><div><b>No KYC documents submitted yet</b>
      <small>Review actions become available after the user uploads an identity document.</small></div></div>}
    <details className="kyc-submission" open={submissionFields.length > 0}>
      <summary>Submitted KYC details</summary>
      <dl>{submissionFields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      {!submissionFields.length && <p>No KYC details on file.</p>}
    </details>
    {documentError && <p role="alert">{documentError}</p>}
    {verified && <div className="okb"><Icon name="check" />Identity approved.</div>}
    {user.identityReview?.notes && <div className="review-note"><strong>Previous review remarks</strong>
      {user.identityReview.reviewedAt && <small>{joinedDate(user.identityReview.reviewedAt)}</small>}
      <p>{user.identityReview.notes}</p></div>}
    <div className="review-controls">
    <label className="remarks-label"><span className="xl">Admin review remarks</span>
      <textarea className="rm" rows={3} maxLength={2000} value={remarks} disabled={busy}
        placeholder="Record identity evidence or state the reason for correction or rejection…"
        onChange={event => setRemarks(event.target.value)} /></label>
    <small className="rh">* Minimum 10 characters required (<span className={length >= 10 ? "rc okc" : "rc"}>{length}/10</span>)</small>
    <div className="xa">
      <button className="xb ok" disabled={busy || !documents.length || verified || user.isSuspended} onClick={() => void submit("approve")}><Icon name="check" />{verified ? "Approved" : "Approve identity"}</button>
      <button className="xb wn" disabled={busy || !documents.length || length < 10} onClick={() => void submit("correction")}><Icon name="edit" />Request correction</button>
      <button className="xb rj" disabled={busy || !documents.length || length < 10} onClick={() => void submit("reject")}><Icon name="close" />Reject KYC</button>
    </div>
    </div>
  </section>;
}

type Property = { _id: string; title?: string; status?: string; price?: number; location?: { district?: string }; media?: { photos?: string[] } };
type Transaction = { _id: string; propertyId?: { title?: string }; status?: string; offerAmount?: number; createdAt?: string };
type Transactions = { inquiries: Transaction[]; deals: Transaction[]; nextInquiries?: string; nextDeals?: string };
const statusLabel = (status?: string) => status?.replaceAll("_"," ") || "—";

function PropertyThumbnail({ property }: { property: Property }) {
  const [failed, setFailed] = useState(false);
  const photo = property.media?.photos?.find(Boolean);
  return <span className="inspect-property-thumbnail" aria-hidden="true">
    {photo && !failed ? <img src={photo} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />
      : <Icon name="home" size={22} />}
  </span>;
}

function PropertiesCard({ id }: { id: string }) {
  const [items, setItems] = useState<Property[]>([]);
  const [next, setNext] = useState<string>();
  const [cursor, setCursor] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    api.get<Property[]>(`/admin/users/${id}/properties`, { signal: controller.signal, params: { cursor, limit: 12 } })
      .then(response => {
        if (controller.signal.aborted) return;
        setItems(previous => cursor ? [...previous, ...response.data] : response.data);
        setNext(response.headers["x-next-cursor"]);
      }).catch(cause => {
        if (!controller.signal.aborted) setError(errorMessage(cause,"Could not load properties."));
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [id, cursor, attempt]);
  return <section className="xc"><PanelTitle icon="business">Properties listed ({items.length}{next ? "+" : ""})</PanelTitle>
    {!!items.length && <div className="inspect-list-scroll site-scrollbar" role="region" aria-label="Listed properties" tabIndex={0}>
    <ul className="data-list">{items.map(property => <li key={property._id}>
      <Link className="inspect-record inspect-property-row" to={`/verification/${property._id}`}>
        <PropertyThumbnail property={property} />
        <span className="inspect-record-copy"><strong>{property.title || "—"}</strong>
          <small>{property.location?.district || "—"}{property.price != null && " · ₹" + property.price.toLocaleString("en-IN")}</small></span>
        <span className="inspect-record-status" data-status={property.status}>{statusLabel(property.status)}</span>
        <Icon name="arrow-forward" size={16} />
      </Link>
    </li>)}</ul></div>}
    {loading ? <div className="lz" role="status"><span className="spn" />Loading listings…</div> :
      error ? <div role="alert">{error} <button className="vb" onClick={() => setAttempt(value => value + 1)}>Retry</button></div> :
        !items.length ? <div className="emp"><Icon name="business" /><b>No properties listed</b></div> :
          next && <button className="vb" onClick={() => setCursor(next)}>Load more properties</button>}
  </section>;
}

function TransactionsCard({ id }: { id: string }) {
  const [records, setRecords] = useState<Transactions>({ inquiries: [], deals: [] });
  const [request, setRequest] = useState<{ kind: "inquiries" | "deals"; cursor: string }>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    api.get<Transactions>(`/admin/users/${id}/transactions`, { signal: controller.signal,
      params: request ? { [request.kind + "Cursor"]: request.cursor } : undefined })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        setRecords(previous => !request ? data : request.kind === "inquiries"
          ? { ...previous, inquiries: [...previous.inquiries,...data.inquiries], nextInquiries: data.nextInquiries }
          : { ...previous, deals: [...previous.deals,...data.deals], nextDeals: data.nextDeals });
      }).catch(cause => {
        if (!controller.signal.aborted) setError(errorMessage(cause,"Could not load transactions."));
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [id, request, attempt]);
  const count = records.inquiries.length + records.deals.length;
  return <section className="xc"><PanelTitle icon="receipt">Transactions &amp; deals ({count}{records.nextInquiries || records.nextDeals ? "+" : ""})</PanelTitle>
    {!!count && <div className="inspect-list-scroll site-scrollbar" role="region" aria-label="Transactions and deals" tabIndex={0}>
    <ul className="data-list">{(["inquiries","deals"] as const).flatMap(kind => records[kind].map(item =>
      <li key={kind + item._id}><div className="inspect-record">
        <span className="inspect-record-copy"><strong>{item.propertyId?.title || "—"}</strong>
          <small>{kind === "inquiries" ? "Inquiry" : "Deal"} · {joinedDate(item.createdAt)}
            {item.offerAmount != null && " · ₹" + item.offerAmount.toLocaleString("en-IN")}</small></span>
        <span className="inspect-record-status" data-status={item.status}>{statusLabel(item.status)}</span>
      </div></li>))}</ul>
    </div>}
    {loading ? <div className="lz" role="status"><span className="spn" />Loading transactions…</div> :
      error ? <div role="alert">{error} <button className="vb" onClick={() => setAttempt(value => value + 1)}>Retry</button></div> :
        !count ? <div className="emp"><Icon name="receipt" /><b>No transactions yet</b></div> : <>
          {records.nextInquiries && <button className="vb" onClick={() => setRequest({ kind: "inquiries", cursor: records.nextInquiries! })}>More inquiries</button>}
          {records.nextDeals && <button className="vb" onClick={() => setRequest({ kind: "deals", cursor: records.nextDeals! })}>More deals</button>}
        </>}
  </section>;
}

function SafetyCard({ user, busy, onDecision }: {
  user: Account; busy: boolean; onDecision: (action: Decision, notes: string) => Promise<boolean>;
}) {
  const [confirm, setConfirm] = useState(false);
  if (user.role === "malikse") {
    return <section className="xc sf"><PanelTitle icon="security">Account safety &amp; moderation</PanelTitle>
      <p>Official MalikSe team account. Suspension is disabled for this protected system account.</p>
    </section>;
  }
  return <section className="xc sf"><PanelTitle icon="security">Account safety &amp; moderation</PanelTitle>
    <p>{user.isSuspended ? "This account is suspended. The user cannot sign in or use the platform." :
      "Suspending this account restricts sign-in and access to the platform."}</p>
    {user.deletionRequestedAt && <p>Account deletion requested {joinedDate(user.deletionRequestedAt)}.</p>}
    <div className="sa">{user.isSuspended ?
      <button className="xb ok" disabled={busy} onClick={() => void onDecision("restore","")}><Icon name="check" />Restore account</button> :
      confirm ? <>
        <span className="cf">Suspend {user.name || "this user"}?</span>
        <button className="xb sus" disabled={busy} onClick={async () => { if (await onDecision("suspend","")) setConfirm(false); }}>Yes, suspend</button>
        <button className="xb gh" disabled={busy} onClick={() => setConfirm(false)}>Cancel</button>
      </> : <button className="xb sus" disabled={busy} onClick={() => setConfirm(true)}><Icon name="lock" />Suspend user account</button>}
    </div>
  </section>;
}

function AccountRoleCard({ user, busy, onRoleChange }: {
  user: Account;
  busy: boolean;
  onRoleChange: (nextRole: "user" | "agent", reason: string) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [reason, setReason] = useState("");
  useEffect(() => {
    setEditing(false);
    setReason("");
  }, [user._id, user.role]);

  if (user.role !== "user" && user.role !== "agent") return null;
  const currentRole = user.role;
  const nextRole: "user" | "agent" = currentRole === "agent" ? "user" : "agent";
  const nextLabel = nextRole === "agent" ? "Agent" : "Client";
  const currentLabel = currentRole === "agent" ? "Agent" : "Client";
  const trimmedLength = reason.trim().length;
  const blockedByDeletion = Boolean(user.deletionRequestedAt);
  const blockedBySuspension = Boolean(user.isSuspended);
  const switchBlocked = blockedByDeletion || blockedBySuspension;

  return (
    <section className={`role-switch-bar ${editing ? "is-open" : ""}`} aria-label="Account role management">
      <div className="role-switch-head">
        <div className="role-switch-summary">
          <span className="role-switch-icon"><Icon name="swap-horiz" size={18} /></span>
          <div>
            <strong>Account role</strong>
            <span className={`role-tag ${currentRole === "agent" ? "is-agent" : "is-user"}`}>
              {currentLabel}
            </span>
          </div>
        </div>
        {blockedByDeletion ? (
          <small className="role-switch-note">Locked during pending deletion</small>
        ) : blockedBySuspension ? (
          <small className="role-switch-note">Restore account before changing role</small>
        ) : !editing ? (
          <button
            type="button"
            className="xb role-switch-trigger"
            disabled={busy}
            onClick={() => setEditing(true)}
          >
            Switch to {nextLabel}
          </button>
        ) : null}
      </div>

      {editing && !switchBlocked && (
        <div className="role-switch-form">
          <p className="role-switch-impact">
            {nextRole === "agent"
              ? "Upgrading to Agent moves live Owner listings into Posted by Agents (clearing MalikSe property verification badges because Agent listings are never marked verified by MalikSe), automatically discards any listings still in verification review (notifying assigned staff), keeps approved KYC valid, and signs the user out to log in via the Staff portal."
              : "Downgrading to Client sends new listings through Advisor & Verifier review. Unpublished Agent drafts/corrections convert to Owner listings; already-live Agent listings stay live (read-only). The user will be signed out to log in via the Client portal."}
          </p>
          <label className="remarks-label">
            <span className="xl">Reason for role change</span>
            <textarea
              className="rm role-switch-reason"
              rows={2}
              maxLength={2000}
              disabled={busy}
              value={reason}
              placeholder={
                nextRole === "agent"
                  ? "e.g. Verified real estate partner requesting Agent access…"
                  : "e.g. Switching partner back to regular Client account…"
              }
              onChange={event => setReason(event.target.value)}
            />
          </label>
          <small className="rh">
            * Minimum 5 characters required (<span className={trimmedLength >= 5 ? "rc okc" : "rc"}>{trimmedLength}/5</span>)
          </small>
          <div className="role-switch-actions">
            <button
              type="button"
              className="xb role-switch-confirm"
              disabled={busy || trimmedLength < 5}
              onClick={async () => {
                if (await onRoleChange(nextRole, reason)) {
                  setEditing(false);
                  setReason("");
                }
              }}
            >
              <Icon name="check" size={16} />
              Confirm switch to {nextLabel}
            </button>
            <button
              type="button"
              className="xb gh"
              disabled={busy}
              onClick={() => {
                setEditing(false);
                setReason("");
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

export function InspectPanel({ user, decide, changeRole, onUpdated, onRoleUpdated }: {
  user: Account;
  decide: (user: Account, action: Decision, remarks: string) => Promise<Account>;
  changeRole: (user: Account, nextRole: "user" | "agent", reason: string) => Promise<RoleChangeResult>;
  onUpdated: (user: Account, action: Decision) => void;
  onRoleUpdated: (result: RoleChangeResult) => void;
}) {
  const [section, setSection] = useState<"identity" | "activity">("identity");
  const [activityOpened, setActivityOpened] = useState(false);
  const panelId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function onDecision(action: Decision, notes: string) {
    if (busy) return false;
    setBusy(true);
    setError("");
    try { onUpdated(await decide(user,action,notes), action); return true; }
    catch (cause) { setError(errorMessage(cause,"Could not save the account change.")); return false; }
    finally { setBusy(false); }
  }
  async function onRoleChange(nextRole: "user" | "agent", reason: string) {
    if (busy) return false;
    setBusy(true);
    setError("");
    try {
      const result = await changeRole(user, nextRole, reason);
      onRoleUpdated(result);
      return true;
    } catch (cause) {
      setError(errorMessage(cause, "Could not update the account role."));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return <div className="ex" aria-busy={busy}>
    {error && <p role="alert">{error}</p>}
    {busy && <p role="status">Saving account change…</p>}
    <div className="inspect-switch" role="group" aria-label="Account inspection section">
      <button type="button" aria-pressed={section === "identity"} aria-controls={panelId + "-identity"}
        onClick={() => setSection("identity")}><Icon name="badge" />Identity &amp; KYC</button>
      <button type="button" aria-pressed={section === "activity"} aria-controls={panelId + "-activity"}
        onClick={() => { setActivityOpened(true); setSection("activity"); }}><Icon name="business" />Account activity</button>
    </div>
    <AccountRoleCard user={user} busy={busy} onRoleChange={onRoleChange} />
    <div id={panelId + "-identity"} hidden={section !== "identity"}>
      <KycCard user={user} busy={busy} onDecision={onDecision} />
    </div>
    <div id={panelId + "-activity"} hidden={section !== "activity"}>
      {activityOpened && <div className="inspect-activity">
        <div className="inspect-properties"><PropertiesCard id={user._id} /></div>
        <div className="xcol"><TransactionsCard id={user._id} />
          <SafetyCard user={user} busy={busy} onDecision={onDecision} /></div>
      </div>}
    </div>
  </div>;
}
