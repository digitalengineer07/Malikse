import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Linking, Modal, ScrollView, Text, View } from "react-native";
import { Link } from "react-router-dom";
import { MaterialIcons } from "@/web/icons";
import {
  capitalize,
  formatDate,
  formatMeasure,
  ListingOverview,
  type NavSectionItem,
  WorkspaceCard,
  WorkspaceLayout,
} from "./VerificationWorkspaceLayout";
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from "@/web/navigation";
import * as Location from "@/web/location";
import { Action, ui, WorkflowScreen } from "./WorkflowUI";
import { useAuthStore } from "../src/store/authStore";
import { actorId, Listing, statusLabels, workflowService } from "../src/services/workflowService";
import { documentService } from "../src/services/documentService";
import api from "../src/services/authService";
import PublicPropertyDetails from "./PublicPropertyDetails";
import OfferSheet from "./OfferSheet";
import SiteVisitBookingModal from "./SiteVisitBookingModal";
import { inquiryService } from "../src/services/inquiryService";
import { userService } from "../src/services/userService";
import { AppTheme } from "../constants/theme";

const checks: Record<string, string> = {
  ownership: "Ownership information reviewed",
  location: "Property location reviewed",
  boundaries: "Boundaries and access reviewed",
  area: "Property area reviewed",
  disclosures: "Loans, disputes and possession reviewed",
  documentsReviewed: "Available documents reviewed (uploads are optional)",
  advisorReport: "Advisor report and inspection reviewed",
};

const decisionMeta: Record<string, { label: string; tone: "ok" | "warn" | "danger" }> = {
  approve: { label: "Approved", tone: "ok" },
  correction: { label: "Corrections requested", tone: "warn" },
  reject: { label: "Rejected", tone: "danger" },
};

function submittedReview(report: Listing["verifierReview"], role: "advisor" | "verifier") {
  if (!report || !Object.hasOwn(decisionMeta, report.decision)) return undefined;
  // Older records can lack a timestamp. A decision alone is not evidence of submission.
  if (!report.submittedAt && !report.signature && !report.notes && !Object.keys(report.checklist || {}).length) return undefined;
  return { ...report, role };
}

function inspectionEvidence(p: Listing, documents: string): Record<string, string> {
  const owner = typeof p.ownerId === "object" ? p.ownerId : undefined;
  const loc = p.location;
  const declared = (flag?: boolean) => flag == null ? "Not stated" : flag ? "Yes" : "No";
  const join = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(" · ") || "Not provided";
  return {
    ownership: join(owner?.name, p.khata && "Khata " + p.khata, p.khesra && "Khesra " + p.khesra, p.holdingNumber && "Holding " + p.holdingNumber),
    location: join(p.streetAddress, loc?.block, loc?.district, loc?.state, loc?.pincode),
    boundaries: join(p.boundary, p.roadWidth != null ? p.roadWidth + " ft road" : undefined, p.parcelPoints?.length ? p.parcelPoints.length + " boundary points" : undefined),
    area: "Total " + (formatMeasure(p.totalArea) || "not provided") + " · Sellable " + (formatMeasure(p.sellableArea) || "not provided"),
    disclosures: join("Loan " + declared(p.disclosures?.hasLoan), "Dispute " + declared(p.disclosures?.hasDispute), p.disclosures?.possessionStatus || "Possession not stated"),
    documentsReviewed: documents,
  };
}

const historyActionLabel: Record<string, string> = {
  assigned: "Reviewer assigned",
  claimed: "Review claimed",
  approve: "Approved listing",
  correction: "Corrections requested",
  reject: "Listing rejected",
  submitted: "Submitted for review",
  resubmitted: "Resubmitted after edits",
  photo_replaced: "Photo replaced by owner",
};

function formatFileSize(bytes?: number) {
  if (bytes == null || !Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function initialsOf(name?: string) {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function compactId(value?: string) {
  if (!value) return "";
  return value.length > 14 ? `${value.slice(0, 8)}…${value.slice(-4)}` : value;
}

export default function PropertyWorkspaceScreen({ publicView = false }: { publicView?: boolean }) {
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  const router = useRouter();
  const { user, authState, hydrated } = useAuthStore();
  const [property, setProperty] = useState<Listing | null>(null);
  const [docsFailed, setDocsFailed] = useState(false);
  const [docCursor, setDocCursor] = useState<string>();
  const [staffCursor, setStaffCursor] = useState<string>();
  const [docs, setDocs] = useState<any[]>([]);
  const [staff, setStaff] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [openingDocId, setOpeningDocId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notes, setNotes] = useState("");
  const [signature, setSignature] = useState("");
  const [checklist, setChecklist] = useState<Record<string, boolean>>({});
  const [gps, setGps] = useState<{ lat: number; lng: number }>();
  const [revision, setRevision] = useState(0);
  const [showOffer, setShowOffer] = useState(false);
  const [showVisit, setShowVisit] = useState(false);
  const [offerResult, setOfferResult] = useState("");
  const [isSaved, setIsSaved] = useState(false);
  const [staffFilter, setStaffFilter] = useState<"all" | "advisor" | "verifier">("all");
  const [staffQuery, setStaffQuery] = useState("");
  const [replacingPhotoIndex, setReplacingPhotoIndex] = useState<number | null>(null);
  const [photoFeedback, setPhotoFeedback] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  useFocusEffect(useCallback(() => {
    let active = true;
    if (!publicView && authState !== "AUTHENTICATED") return;
    setLoading(true);
    setError("");
    setProperty(null);
    setDocs([]);
    setDocsFailed(false);
    setDocCursor(undefined);
    setChecklist({});
    setGps(undefined);
    setNotes("");
    setSignature("");
    (async () => {
      try {
        const result = await workflowService.detail(id, publicView);
        if (!active) return;
        setProperty(user?.role === "verifier" && !publicView ? {
          ...result,
          advisorReview: submittedReview(result.advisorReview, "advisor"),
          verifierReview: submittedReview(result.verifierReview, "verifier"),
          badges: result.status === "pending" && result.badges ? { ...result.badges, fullyVerified: false } : result.badges,
        } : result);
        if (!publicView) {
          const documents = await documentService.getDocuments(id).catch(cause => {
            if (active) setDocsFailed(true);
            throw cause;
          });
          if (active) {
            setDocs(documents);
            setDocCursor((documents as any).nextCursor);
          }
          if (user?.role === "admin") {
            const response = await api.get("/admin/staff");
            if (active) {
              setStaff(response.data);
              setStaffCursor(response.data.nextCursor);
            }
          }
        } else if (authState === "AUTHENTICATED" && user) {
          const saved = await userService.isWishlisted(id);
          if (active) setIsSaved(saved);
        }
      } catch (cause: any) {
        if (active) setError(cause.response?.data?.message || "Could not load property");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
    // Account changes and successful mutations must invalidate the loaded private record.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, publicView, authState, user?.id, user?.role, revision]));

  const canReassign = user?.role === "admin" && !!property &&
    ["pending", "advisor_verified", "verified", "correction_required"].includes(property.status);

  useEffect(() => {
    if (!loading && canReassign && window.location.hash === "#assignment") {
      document.getElementById("assignment")?.scrollIntoView({ block: "start" });
    }
  }, [loading, canReassign]);

  const reviewers = useMemo(
    () => staff.filter(person => ["advisor", "verifier"].includes(person.role)),
    [staff]
  );

  const filteredReviewers = useMemo(() => {
    const q = staffQuery.trim().toLowerCase();
    return reviewers.filter(person => {
      if (staffFilter !== "all" && person.role !== staffFilter) return false;
      if (!q) return true;
      return (
        String(person.name || "").toLowerCase().includes(q) ||
        String(person.mobile || "").toLowerCase().includes(q)
      );
    });
  }, [reviewers, staffFilter, staffQuery]);

  if (!publicView && !hydrated) return <ActivityIndicator />;
  if (!publicView && (!user || authState !== "AUTHENTICATED")) return <Redirect href="/login" />;

  const run = async (action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
      setRevision(value => value + 1);
    } catch (cause: any) {
      setError(cause.response?.data?.message || cause.message || "Action failed");
    } finally {
      setBusy(false);
    }
  };

  const captureGps = async () => {
    setBusy(true);
    setError("");
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== "granted") throw new Error("Location permission is required for a site check-in");
      const result = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setGps({ lat: result.coords.latitude, lng: result.coords.longitude });
    } catch (cause: any) {
      setError(cause.message || "Unable to capture location");
    } finally {
      setBusy(false);
    }
  };

  const openDocument = async (doc: any) => {
    const docId = doc._id || doc.id;
    setOpeningDocId(docId);
    setError("");
    try {
      const url = await documentService.getDownloadLink(docId);
      await Linking.openURL(url);
    } catch {
      setError("Could not open document. Please try again.");
    } finally {
      setOpeningDocId(null);
    }
  };

  const canReview = !publicView && !!property && (
    (user?.role === "advisor" && property.status === "pending" && actorId(property.assignedAdvisorId) === user.id) ||
    (user?.role === "verifier" && actorId(property.assignedVerifierId) === user.id &&
      (property.status === "advisor_verified" || (property.status === "pending" && !actorId(property.assignedAdvisorId))))
  );
  const isOwner = !publicView && !!property && ["user", "agent", "malikse"].includes(user?.role || "") && actorId(property.ownerId) === user?.id;
  const photos = property?.media?.photos || [];
  const serverPhotoState = property?.photoEditState;
  const hasClaimedEvent = useMemo(() => {
    const history = property?.verificationHistory || [];
    for (let i = history.length - 1; i >= 0; i--) {
      const action = history[i]?.action;
      if (["claimed", "approve", "reject", "correction"].includes(action)) return true;
      if (["draft_created", "submission_queued", "submitted", "resubmitted"].includes(action)) break;
    }
    return false;
  }, [property?.verificationHistory]);
  const fallbackCanReplace = !!property && (
    ["draft", "correction_required"].includes(property.status) ||
    (property.status === "pending" && !hasClaimedEvent && !property.advisorReview?.submittedAt && !property.verifierReview?.submittedAt)
  );
  const canReplacePhotos = serverPhotoState ? serverPhotoState.canReplacePhotos : fallbackCanReplace;
  const isReviewClaimed = serverPhotoState ? serverPhotoState.claimed : hasClaimedEvent;
  const photoLockReason = serverPhotoState?.lockReason || (isReviewClaimed
    ? "A reviewer has claimed this listing. Photo replacement is locked."
    : "Photos cannot be changed in the current listing status.");
  const canStaffClaimLock = canReview && property?.status === "pending" && !isReviewClaimed;

  const handleReplacePhoto = async (index: number, file?: File | null) => {
    if (!file || !property || !id) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setPhotoFeedback({ tone: "error", text: "Please select a JPEG, PNG, or WebP image." });
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setPhotoFeedback({ tone: "error", text: "Image must be smaller than 25 MB." });
      return;
    }
    setReplacingPhotoIndex(index);
    setPhotoFeedback(null);
    setError("");
    try {
      const result = await workflowService.replacePhoto(id, index, file, photos[index]);
      setProperty(prev => prev ? {
        ...prev,
        media: { videos: prev.media?.videos || [], photos: result.photos },
        photoEditState: result.photoEditState || prev.photoEditState,
      } : prev);
      setPhotoFeedback({ tone: "ok", text: `Photo #${index + 1} updated successfully.` });
      setRevision(value => value + 1);
    } catch (cause: any) {
      const message = cause?.response?.data?.message || cause?.message || "Could not replace photo.";
      setPhotoFeedback({ tone: "error", text: message });
      if (cause?.response?.status === 409) {
        setRevision(value => value + 1);
      }
    } finally {
      setReplacingPhotoIndex(null);
    }
  };
  const keys = Object.keys(checks).filter(key => key !== "advisorReport");

  if (publicView && !loading && property) {
    return (
      <PublicPropertyDetails
        property={property}
        isSaved={isSaved}
        onToggleSave={async () => {
          if (!user || authState !== "AUTHENTICATED") return router.push("/login");
          const previous = isSaved;
          setIsSaved(!previous);
          try {
            const res = await userService.toggleWishlist(id);
            setIsSaved(res.isWishlisted);
          } catch {
            setIsSaved(previous);
          }
        }}
        canOffer={!user || user.role === "user" || user.role === "agent"}
        onBookVisit={() => setShowVisit(true)}
        onOffer={() => {
          if (!user || authState !== "AUTHENTICATED") router.push("/login");
          else if (!user.isVerifiedIdentity) router.push("/kyc");
          else setShowOffer(true);
        }}
      >
        {!!error && <Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
        {showOffer && (
          <Modal transparent animationType="slide" onRequestClose={() => setShowOffer(false)}>
            <View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "#10233470" }}>
              <ScrollView style={{ maxHeight: "85%", width: "100%", maxWidth: 650, alignSelf: "center", backgroundColor: "white", borderTopLeftRadius: 28, borderTopRightRadius: 28 }}>
                <OfferSheet
                  propertyId={id}
                  askingPrice={property.price}
                  onCancel={() => setShowOffer(false)}
                  onSubmit={async amount => {
                    setError("");
                    await inquiryService.submitInquiry({ propertyId: id, message: "I would like to make an offer.", offerAmount: amount });
                    setShowOffer(false);
                    setOfferResult("Your offer was submitted.");
                  }}
                />
              </ScrollView>
            </View>
          </Modal>
        )}
        {!!offerResult && <Text style={ui.text}>{offerResult}</Text>}
        <SiteVisitBookingModal
          visible={showVisit}
          propertyId={String(id || "")}
          propertyTitle={property.title}
          propertyLocation={[property.location?.district, property.location?.state].filter(Boolean).join(", ")}
          onClose={() => setShowVisit(false)}
        />
      </PublicPropertyDetails>
    );
  }

  if (publicView) {
    return (
      <WorkflowScreen title="Property details">
        <Action title="Refresh" secondary onPress={() => setRevision(value => value + 1)} disabled={busy || loading} />
        {!!error && <Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
        {loading && <ActivityIndicator color={AppTheme.colors.primary} />}
      </WorkflowScreen>
    );
  }

  const verifierReview = user?.role === "verifier" && canReview;
  const evidence = verifierReview && property ? inspectionEvidence(property,
    docsFailed ? "Documents unavailable. Refresh to retry." : docs.length
      ? docs.map(doc => doc.fileName || doc.type || "Supporting document").join(", ") + (docCursor ? " · More files available" : "")
      : "No documents uploaded") : undefined;
  const reports = property ? [property.advisorReview, property.verifierReview].filter(Boolean) : [];
  const historyEvents = property?.verificationHistory || [];
  const checkedCount = keys.filter(key => !!checklist[key]).length;
  const currentAdvisorId = property ? actorId(property.assignedAdvisorId) : undefined;
  const currentVerifierId = property ? actorId(property.assignedVerifierId) : undefined;

  const missingForApproval: string[] = [];
  if (verifierReview && (docsFailed || docCursor)) missingForApproval.push("load all document pages");
  if (keys.some(key => !checklist[key])) missingForApproval.push("tick all checklist items");
  if (notes.trim().length < 5) missingForApproval.push("add at least 5 characters of report notes");
  if (signature.trim().length < 2) missingForApproval.push("enter your full name as signature");

  const navItems: NavSectionItem[] = property
    ? [
        { id: "sec-verification", label: "Verification" },
        { id: "sec-overview", label: "Overview" },
        { id: "sec-location", label: "Location & Land" },
        ...(canReview ? [{ id: "sec-inspection", label: "Inspection", highlight: true }] : []),
        ...(reports.length ? [{ id: "sec-reports", label: "Reports", count: reports.length }] : []),
        { id: "sec-people", label: "People" },
        { id: "sec-documents", label: "Documents", count: docs.length },
        ...(canReassign ? [{ id: "assignment", label: "Assign Reviewer", highlight: true }] : []),
        { id: "sec-history", label: "History", count: historyEvents.length },
      ]
    : [];

  if (user?.role === "verifier") {
    const order = ["sec-verification", "sec-overview", "sec-people", "sec-documents", "sec-location", "sec-history", "sec-inspection", "sec-reports"];
    navItems.sort((a,b) => order.indexOf(a.id) - order.indexOf(b.id));
  }

  const documentsPanel = (
    <div className="vw-docs-wrap">
      {docsFailed && user?.role === "verifier" ? <p role="alert">Documents could not be loaded. Refresh to retry.</p> : !docs.length ? (
        <div className="vw-empty-box">
          <span className="vw-empty-icon" aria-hidden="true">
            <MaterialIcons name="description" size={22} color="currentColor" />
          </span>
          <div>
            <strong>No documents uploaded</strong>
            <p>Supporting registry or ownership uploads are optional and will appear here once attached.</p>
          </div>
        </div>
      ) : (
        <div className="vw-doc-list">
          {docs.map(doc => {
            const docId = doc._id || doc.id;
            const isOpening = openingDocId === docId;
            const metaBits = [
              formatFileSize(doc.fileSize),
              formatDate(doc.createdAt, false),
            ].filter(Boolean);
            return (
              <button
                key={docId}
                type="button"
                className="vw-doc-item"
                disabled={isOpening}
                onClick={() => openDocument(doc)}
              >
                <span className="vw-doc-icon" aria-hidden="true">
                  <MaterialIcons name="description" size={19} color="currentColor" />
                </span>
                <div className="vw-doc-meta">
                  <div className="vw-doc-top">
                    {doc.type && <span className="vw-doc-type">{doc.type}</span>}
                    {metaBits.length > 0 && <span className="vw-doc-sub">{metaBits.join(" · ")}</span>}
                  </div>
                  <strong title={doc.fileName}>{doc.fileName || "Supporting document"}</strong>
                </div>
                <span className="vw-doc-cta">
                  {isOpening ? "Opening…" : "Open"}
                  {!isOpening && <MaterialIcons name="open-in-new" size={13} color="currentColor" />}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {docCursor && (
        <button
          type="button"
          className="vw-btn vw-btn--secondary vw-btn--full"
          onClick={async () => {
            try {
              const rows = await documentService.getDocuments(id, docCursor);
              setDocs(old => [...old, ...rows]);
              setDocCursor((rows as any).nextCursor);
            } catch {
              setError("Could not load documents");
            }
          }}
        >
          <MaterialIcons name="add" size={17} color="currentColor" />
          <span>Load more documents</span>
        </button>
      )}
    </div>
  );

  const leftExtras = property && (
    <>
      {canReview && (
        <WorkspaceCard
          id="sec-inspection"
          className="vw-card--inspection"
          icon="fact-check"
          title={user?.role === "advisor" ? "Advisor inspection workbench" : "Inspection checklist"}
          subtitle={user?.role === "advisor"
            ? "Complete every check, record notes, and forward to a Verifier for final document verification"
            : "Complete every check, review documents and advisor findings, and submit your signed final decision"}
          badge={
            <span className={`vw-pill ${checkedCount === keys.length ? "vw-pill--ok" : "vw-pill--gold"}`}>
              {checkedCount} / {keys.length} checked
            </span>
          }
        >
          {canStaffClaimLock && (
            <div className="vw-claim-lock-banner" role="region" aria-label="Claim review to lock photos">
              <div className="vw-claim-lock-copy">
                <MaterialIcons name="lock-open" size={19} color="currentColor" />
                <div>
                  <strong>Owner can still replace photos</strong>
                  <span>Claim this review to lock uploaded images before inspecting.</span>
                </div>
              </div>
              <button
                type="button"
                className="vw-btn vw-btn--primary"
                disabled={busy}
                onClick={() => void run(() => workflowService.claim(id!))}
              >
                <MaterialIcons name="lock" size={15} color="currentColor" />
                <span>{busy ? "Claiming…" : "Claim & lock photos"}</span>
              </button>
            </div>
          )}
          {verifierReview && <progress className="vw-inspection-progress" aria-label="Inspection progress" value={checkedCount} max={keys.length} />}
          <div className="vw-check-grid" role="group" aria-label="Inspection checklist">
            {keys.map(key => {
              const checked = !!checklist[key];
              return (
                <button
                  key={key}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  className={`vw-check-tile ${checked ? "is-checked" : ""}`}
                  onClick={() => setChecklist(previous => ({ ...previous, [key]: !previous[key] }))}
                >
                  <span className="vw-check-box" aria-hidden="true">
                    {checked && <MaterialIcons name="check" size={15} color="currentColor" />}
                  </span>
                  <span className="vw-check-label">{checks[key]}
                    {evidence && <small>{evidence[key]}</small>}
                  </span>
                </button>
              );
            })}
          </div>

          {["advisor", "verifier"].includes(user?.role || "") && (
            <div className="vw-gps-bar">
              <div className="vw-gps-copy">
                <strong>Site GPS check-in</strong>
                <span>
                  {gps
                    ? `Captured at ${gps.lat.toFixed(6)}, ${gps.lng.toFixed(6)}`
                    : "Optional — capture live coordinates if you visited the property site."}
                </span>
              </div>
              <button
                type="button"
                className="vw-btn vw-btn--secondary"
                disabled={busy}
                onClick={captureGps}
              >
                <MaterialIcons name="my-location" size={16} color="currentColor" />
                <span>{gps ? "Recapture GPS" : "Capture site GPS"}</span>
              </button>
            </div>
          )}

          <div className="vw-form-grid">
            <label className="vw-field">
              <span>Report notes / correction or rejection reason</span>
              <textarea
                rows={5}
                maxLength={5000}
                placeholder="Summarize physical inspection findings, document verification status, or required corrections…"
                value={notes}
                onChange={e => setNotes(e.target.value)}
              />
              {verifierReview && <small>Record findings, missing evidence and any corrections. Correction and rejection reasons are shared with the seller. {notes.length}/5000</small>}
            </label>

            <label className="vw-field">
              <span>Your full name as report signature</span>
              <input
                type="text"
                maxLength={200}
                placeholder="Enter your full name"
                value={signature}
                onChange={e => setSignature(e.target.value)}
              />
            </label>
          </div>

          <div className={`vw-readiness ${missingForApproval.length === 0 ? "is-ready" : ""}`} role="status">
            <MaterialIcons
              name={missingForApproval.length === 0 ? "check-circle" : "info-outline"}
              size={18}
              color="currentColor"
            />
            <span>
              {missingForApproval.length > 0
                ? `${user?.role === "advisor" ? "To forward to Verifier" : "To approve"}: ${missingForApproval.join(" · ")}.`
                : user?.role === "advisor"
                  ? "All checks and signature complete — forward to Verifier or return feedback below."
                  : "All checks and signature complete — choose an action below."}
            </span>
          </div>

          {verifierReview && error && <p role="alert">{error}</p>}
          <div className="vw-decision-row">
            {(["approve", "correction", "reject"] as const).map(decision => {
              const disabled =
                busy ||
                signature.trim().length < 2 ||
                notes.trim().length < 5 ||
                (decision === "approve" && missingForApproval.length > 0);
              const variant =
                decision === "approve"
                  ? "vw-btn--primary"
                  : decision === "correction"
                    ? "vw-btn--secondary"
                    : "vw-btn--danger";
              const icon =
                decision === "approve"
                  ? "check-circle"
                  : decision === "correction"
                    ? "edit-note"
                    : "cancel";
              return (
                <button
                  key={decision}
                  type="button"
                  className={`vw-btn ${variant}`}
                  disabled={disabled}
                  onClick={() =>
                    run(() =>
                      workflowService.review(id, {
                        decision,
                        notes,
                        signature,
                        checklist,
                        gpsCheckIn: gps,
                      })
                    )
                  }
                >
                  <MaterialIcons name={icon} size={17} color="currentColor" />
                  <span>
                    {decision === "approve"
                      ? (user?.role === "advisor" ? "Verify & forward to Verifier" : "Approve and publish")
                      : decision === "correction"
                        ? "Request corrections"
                        : "Reject"}
                  </span>
                </button>
              );
            })}
          </div>
        </WorkspaceCard>
      )}

      {reports.length > 0 && (
        <div id="sec-reports" className="vw-reports-stack">
          {reports.map(report => {
            const meta = decisionMeta[report!.decision] || {
              label: capitalize(report!.decision) || "Submitted",
              tone: "warn" as const,
            };
            const entries = Object.entries(report!.checklist || {});
            return (
              <WorkspaceCard
                key={report!.role}
                icon="assignment-turned-in"
                title={(report!.role === "advisor" ? "Advisor" : "Verifier") + " inspection report"}
                subtitle={formatDate(report!.submittedAt) ? "Submitted " + formatDate(report!.submittedAt) : "Submission date unavailable"}
                badge={
                  <span className={`vw-pill vw-pill--${meta.tone}`}>{meta.label}</span>
                }
              >
                {report!.notes && (
                  <blockquote className="vw-report-notes">
                    <span className="vw-section-label">Reviewer notes</span>
                    <p>{report!.notes}</p>
                  </blockquote>
                )}

                {entries.length > 0 && (
                  <div className="vw-report-checks">
                    {entries.map(([key, value]) => (
                      <div key={key} className={`vw-report-check ${value ? "is-yes" : ""}`}>
                        <span className="vw-report-check-icon" aria-hidden="true">
                          <MaterialIcons name={value ? "check" : "remove"} size={14} color="currentColor" />
                        </span>
                        <span>{checks[key] || capitalize(key)}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="vw-report-footer">
                  <span className="vw-report-meta">
                    <MaterialIcons name="draw" size={15} color="currentColor" />
                    {report!.signature ? <>Signed by <strong>{report!.signature}</strong></> : "Signature unavailable"}
                  </span>
                  {report!.gpsCheckIn && (
                    <a
                      className="vw-report-gps"
                      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                        `${report!.gpsCheckIn.lat},${report!.gpsCheckIn.lng}`
                      )}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <MaterialIcons name="location-on" size={14} color="currentColor" />
                      <span>
                        Site check-in: {report!.gpsCheckIn.lat.toFixed(5)},{" "}
                        {report!.gpsCheckIn.lng.toFixed(5)}
                        {formatDate(report!.gpsCheckIn.timestamp)
                          ? ` · ${formatDate(report!.gpsCheckIn.timestamp)}`
                          : ""}
                      </span>
                    </a>
                  )}
                </div>
              </WorkspaceCard>
            );
          })}
        </div>
      )}
    </>
  );

  const rightExtras = property && (
    <>
      {canReassign && (
        <WorkspaceCard
          id="assignment"
          icon="assignment-ind"
          title="Assign or reassign reviewer"
          subtitle="Link an advisor or verifier to inspect this listing"
          action={
            <Link className="vw-card-link" to="/admin/staff">
              Manage staff ↗
            </Link>
          }
        >
          {!reviewers.some(person => person.isActive !== false) ? (
            <div className="vw-empty-box">
              <span className="vw-empty-icon" aria-hidden="true">
                <MaterialIcons name="person-add" size={22} color="currentColor" />
              </span>
              <div>
                <strong>No active reviewers available</strong>
                <p>Create an advisor or verifier account in Staff Directory first.</p>
              </div>
            </div>
          ) : (
            <>
              <div className="vw-staff-controls">
                <div className="vw-seg-tabs" role="tablist" aria-label="Filter reviewers by role">
                  {([
                    ["all", `All (${reviewers.length})`],
                    ["advisor", `Advisors (${reviewers.filter(p => p.role === "advisor").length})`],
                    ["verifier", `Verifiers (${reviewers.filter(p => p.role === "verifier").length})`],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={staffFilter === key}
                      className={`vw-seg-tab ${staffFilter === key ? "is-active" : ""}`}
                      onClick={() => setStaffFilter(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {reviewers.length > 3 && (
                  <label className="vw-search-box">
                    <MaterialIcons name="search" size={17} color="currentColor" />
                    <input
                      type="search"
                      placeholder="Filter by name or mobile…"
                      value={staffQuery}
                      onChange={e => setStaffQuery(e.target.value)}
                    />
                  </label>
                )}
              </div>

              <div className="vw-staff-list site-scrollbar">
                {filteredReviewers.length === 0 ? (
                  <p className="vw-empty">No reviewers match your filter.</p>
                ) : (
                  filteredReviewers.map(person => {
                    const isCurrent =
                      person.id === currentAdvisorId || person.id === currentVerifierId;
                    const inactive = person.isActive === false;
                    return (
                      <div
                        key={person.id}
                        className={`vw-staff-row ${isCurrent ? "is-current" : ""} ${inactive ? "is-inactive" : ""}`}
                      >
                        <span
                          className={`vw-avatar ${person.role === "advisor" ? "vw-avatar--gold" : "vw-avatar--ok"}`}
                          aria-hidden="true"
                        >
                          {initialsOf(person.name)}
                        </span>
                        <div className="vw-staff-copy">
                          <div className="vw-staff-name-row">
                            <strong>{person.name}</strong>
                            <span className="vw-staff-role">{capitalize(person.role)}</span>
                            {isCurrent && <span className="vw-current-tag">Current</span>}
                          </div>
                          <span>{person.mobile || "No mobile"}</span>
                        </div>
                        <button
                          type="button"
                          className={`vw-assign-btn ${isCurrent ? "is-current" : ""}`}
                          disabled={busy || inactive}
                          onClick={() => run(() => workflowService.assign(id, person.id))}
                        >
                          {isCurrent ? "Reassign" : "Assign"}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}

          {user?.role === "admin" && staffCursor && (
            <button
              type="button"
              className="vw-btn vw-btn--secondary vw-btn--full"
              onClick={async () => {
                try {
                  const response = await api.get("/admin/staff", { params: { cursor: staffCursor } });
                  setStaff(old => [...old, ...response.data]);
                  setStaffCursor(response.data.nextCursor);
                } catch {
                  setError("Could not load staff");
                }
              }}
            >
              <MaterialIcons name="expand-more" size={17} color="currentColor" />
              <span>Load more staff choices</span>
            </button>
          )}
        </WorkspaceCard>
      )}

      <WorkspaceCard
        id="sec-history"
        title="Verification history"
        subtitle={user?.role === "verifier" ? undefined : "Chronological audit trail of assignments and review actions"}
        icon="history"
        badge={
          <span className="vw-pill">
            {historyEvents.length} event{historyEvents.length === 1 ? "" : "s"}
          </span>
        }
      >
        {!historyEvents.length ? (
          <div className="vw-empty-box">
            <span className="vw-empty-icon" aria-hidden="true">
              <MaterialIcons name="history" size={22} color="currentColor" />
            </span>
            <div>
              <strong>No recorded review events yet</strong>
              <p>Assignments, inspection reports, and status changes will appear here.</p>
            </div>
          </div>
        ) : (
          <ol className="vw-timeline">
            {historyEvents.map((event, index) => (
              <li key={index} className="vw-timeline-item">
                <span className="vw-timeline-dot" aria-hidden="true" />
                <div className="vw-timeline-card">
                  <div className="vw-timeline-head">
                    <strong>
                      {historyActionLabel[event.action] || capitalize(user?.role === "verifier" ? event.action?.replace(/_/g, " ") : event.action) || "Activity"}
                    </strong>
                    <span className="vw-timeline-role">{capitalize(event.role)}</span>
                  </div>

                  <div className="vw-timeline-transition">
                    <span>{statusLabels[event.fromStatus] || event.fromStatus}</span>
                    <MaterialIcons name="arrow-forward" size={13} color="currentColor" />
                    <strong>{statusLabels[event.toStatus] || event.toStatus}</strong>
                  </div>

                  <div className="vw-timeline-meta">
                    <time dateTime={event.at}>{formatDate(event.at) || event.at}</time>
                    <span title={event.actorId}>Actor: {compactId(event.actorId)}</span>
                    {event.staffId && (
                      <span title={event.staffId}>Assigned: {compactId(event.staffId)}</span>
                    )}
                  </div>

                  {event.report && (
                    <p className="vw-timeline-note">
                      <strong>{event.report.signature}:</strong> {event.report.notes}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
      </WorkspaceCard>
    </>
  );

  return (
    <WorkspaceLayout
      role={user!.role}
      property={property}
      inspection={verifierReview ? { checked: checkedCount, total: keys.length } : undefined}
      loading={loading}
      busy={busy}
      error={error}
      refresh={() => setRevision(value => value + 1)}
      navItems={navItems}
      docsCount={docs.length}
      galleryEdit={
        isOwner && photos.length > 0
          ? {
              canReplace: canReplacePhotos && !busy,
              replacingIndex: replacingPhotoIndex,
              lockedReason: property?.status === "pending" && !canReplacePhotos ? photoLockReason : undefined,
              feedback: photoFeedback,
              onReplace: (index, file) => void handleReplacePhoto(index, file),
            }
          : undefined
      }
    >
      {!loading && property && (
        <>
          {property.rejectionReason && (
            <div className="vw-alert vw-alert--feedback" role="alert">
              <span className="vw-alert-icon" aria-hidden="true">
                <MaterialIcons name="feedback" size={20} color="currentColor" />
              </span>
              <div>
                <strong>Review feedback</strong>
                <p>{property.rejectionReason}</p>
              </div>
            </div>
          )}

          {["user", "agent", "malikse"].includes(user?.role || "") &&
            (["draft", "correction_required"].includes(property.status) ||
              (property.status === "verified" &&
                !property.badges?.fullyVerified &&
                ["agent", "malikse"].includes(user?.role || "") &&
                ["agent", "malikse"].includes(property.listingSource || ""))) && (
            <div className="vw-cta-banner">
              <div>
                <span className="vw-cta-eyebrow">
                  {property.status === "verified" ? "Manage live listing" : "Seller action required"}
                </span>
                <h2>
                  {property.status === "verified"
                    ? "Edit your live property listing"
                    : user?.role === "user"
                      ? "Update and resubmit your property listing"
                      : "Update and publish your property listing"}
                </h2>
                <p>
                  {property.status === "verified"
                    ? "Changes to details and photos apply immediately without verification delay."
                    : user?.role === "user"
                      ? "Review the feedback above, make the requested updates, and send this listing back for verification."
                      : "Finish or update the listing details and publish it live."}
                </p>
              </div>
              <button
                type="button"
                className="vw-btn vw-btn--gold"
                onClick={() => router.push({ pathname: "/listing/create", params: { id } })}
              >
                <MaterialIcons name="edit" size={17} color="currentColor" />
                <span>
                  {property.status === "verified"
                    ? "Edit live listing"
                    : user?.role === "user"
                      ? "Edit and submit for review"
                      : "Edit and publish"}
                </span>
              </button>
            </div>
          )}

          <ListingOverview
            verifier={user!.role === "verifier"}
            property={property}
            documents={documentsPanel}
            docsCount={docs.length}
            canReassign={canReassign}
            leftExtras={leftExtras}
            rightExtras={rightExtras}
          />
        </>
      )}
    </WorkspaceLayout>
  );
}
