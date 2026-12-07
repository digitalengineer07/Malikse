import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Linking, Modal, ScrollView, Text, View } from "react-native";
import { ListingOverview, WorkspaceCard, WorkspaceLayout } from "./VerificationWorkspaceLayout";
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from "@/web/navigation";
import * as Location from "@/web/location";
import { Action, Check, Field, ui, WorkflowScreen } from "./WorkflowUI";
import { useAuthStore } from "../src/store/authStore";
import { actorId, Listing, statusLabels, workflowService } from "../src/services/workflowService";
import { documentService } from "../src/services/documentService";
import api from "../src/services/authService";
import PublicPropertyDetails from "./PublicPropertyDetails";
import OfferSheet from "./OfferSheet";
import { inquiryService } from "../src/services/inquiryService";
import { userService } from "../src/services/userService";
import { AppTheme } from "../constants/theme";

const checks: Record<string, string> = { ownership: "Ownership information reviewed", location: "Property location reviewed", boundaries: "Boundaries and access reviewed", area: "Property area reviewed", disclosures: "Loans, disputes and possession reviewed", documentsReviewed: "Available documents reviewed (uploads are optional)", advisorReport: "Advisor report and inspection reviewed" };

export default function PropertyWorkspaceScreen({ publicView = false }: { publicView?: boolean }) {
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  const router = useRouter();
  const { user, authState, hydrated } = useAuthStore();
  const [property, setProperty] = useState<Listing | null>(null);
  const [docCursor, setDocCursor] = useState<string>();
  const [staffCursor, setStaffCursor] = useState<string>();
  const [docs, setDocs] = useState<any[]>([]);
  const [staff, setStaff] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notes, setNotes] = useState("");
  const [signature, setSignature] = useState("");
  const [checklist, setChecklist] = useState<Record<string, boolean>>({});
  const [gps, setGps] = useState<{ lat: number; lng: number }>();
  const [revision, setRevision] = useState(0);
  const [showOffer, setShowOffer] = useState(false);
  const [offerResult, setOfferResult] = useState("");
  const [isSaved, setIsSaved] = useState(false);
  useFocusEffect(useCallback(() => {
    let active = true;
    if (!publicView && authState !== "AUTHENTICATED") return;
    setLoading(true); setError(""); setProperty(null); setDocs([]); setChecklist({}); setGps(undefined); setNotes(""); setSignature("");
    (async () => {
      try {
        const result = await workflowService.detail(id, publicView);
        if (!active) return;
        setProperty(result);
        if (!publicView) {
          const documents = await documentService.getDocuments(id);
          if (active) { setDocs(documents); setDocCursor((documents as any).nextCursor); }
          if (user?.role === "admin") { const response = await api.get("/admin/staff"); if (active) { setStaff(response.data); setStaffCursor(response.data.nextCursor); } }
        } else if (authState === "AUTHENTICATED" && user) {
          const saved = await userService.isWishlisted(id);
          if (active) setIsSaved(saved);
        }
      } catch (cause: any) { if (active) setError(cause.response?.data?.message || "Could not load property"); }
      finally { if (active) setLoading(false); }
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
  if (!publicView && !hydrated) return <ActivityIndicator />;
  if (!publicView && (!user || authState !== "AUTHENTICATED")) return <Redirect href="/login" />;
  const run = async (action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true); setError("");
    try { await action(); setRevision(value => value + 1); }
    catch (cause: any) { setError(cause.response?.data?.message || cause.message || "Action failed"); }
    finally { setBusy(false); }
  };
  const captureGps = async () => {
    setBusy(true); setError("");
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== "granted") throw new Error("Location permission is required for a site check-in");
      const result = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setGps({ lat: result.coords.latitude, lng: result.coords.longitude });
    } catch (cause: any) { setError(cause.message || "Unable to capture location"); }
    finally { setBusy(false); }
  };
  const canReview = !publicView && property && ((user?.role === "advisor" && property.status === "pending" && actorId(property.assignedAdvisorId) === user.id) || (user?.role === "verifier" && property.status === "pending" && actorId(property.assignedVerifierId) === user.id));
  const keys = Object.keys(checks).filter(key => key !== "advisorReport");
  if (publicView && !loading && property) return <PublicPropertyDetails property={property} isSaved={isSaved} onToggleSave={async () => {
    if (!user || authState !== "AUTHENTICATED") return router.push("/login");
    const previous = isSaved;
    setIsSaved(!previous);
    try {
      const res = await userService.toggleWishlist(id);
      setIsSaved(res.isWishlisted);
    } catch { setIsSaved(previous); }
  }} canOffer={!user || user.role === "user"} onOffer={() => {
    if (!user || authState !== "AUTHENTICATED") router.push("/login");
    else if (!user.isVerifiedIdentity) router.push("/kyc");
    else setShowOffer(true);
  }}>
    {!!error && <Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
    {showOffer && <Modal transparent animationType="slide" onRequestClose={() => setShowOffer(false)}><View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "#10233470" }}><ScrollView style={{ maxHeight: "85%", width: "100%", maxWidth: 650, alignSelf: "center", backgroundColor: "white", borderTopLeftRadius: 28, borderTopRightRadius: 28 }}><OfferSheet propertyId={id} askingPrice={property.price} onCancel={() => setShowOffer(false)} onSubmit={async amount => {
      setError("");
      await inquiryService.submitInquiry({ propertyId: id, message: "I would like to make an offer.", offerAmount: amount }); setShowOffer(false); setOfferResult("Your offer was submitted.");
    }} /></ScrollView></View></Modal>}
    {!!offerResult && <Text style={ui.text}>{offerResult}</Text>}
  </PublicPropertyDetails>;
  if (publicView) return <WorkflowScreen title="Property details">
    <Action title="Refresh" secondary onPress={() => setRevision(value => value + 1)} disabled={busy || loading} />
    {!!error && <Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
    {loading && <ActivityIndicator color={AppTheme.colors.primary} />}
  </WorkflowScreen>;
  return <WorkspaceLayout role={user!.role} property={property} loading={loading} busy={busy} error={error}
    refresh={() => setRevision(value => value + 1)}>
    {!loading && property && <>
      <ListingOverview property={property} documents={<>
        {!docs.length && <p className="vw-empty">No documents uploaded.</p>}
          {docCursor && <Action title="More documents" secondary onPress={async () => { try { const rows = await documentService.getDocuments(id, docCursor); setDocs(old => [...old, ...rows]); setDocCursor((rows as any).nextCursor); } catch { setError("Could not load documents"); } }} />}
          {docs.map(doc => <Action key={doc._id || doc.id} title={`${doc.type}: ${doc.fileName}`} secondary onPress={async () => { try { const url = await documentService.getDownloadLink(doc._id || doc.id); await Linking.openURL(url); } catch { setError("Could not open document. Please try again."); } }} />)}
      </>} />
      <div className="vw-workflow">
        {property.rejectionReason && <Text style={ui.error}>Review feedback: {property.rejectionReason}</Text>}
        {user?.role === "user" && ["draft", "correction_required"].includes(property.status) && <Action title="Edit and submit for review" onPress={() => router.push({ pathname: "/listing/create", params: { id } })} />}
        {[property.advisorReview, property.verifierReview].filter(Boolean).map(report =>
          <WorkspaceCard key={report!.role} icon="assignment" title={(report!.role === "advisor" ? "Advisor" : "Verifier") + " report"}>
          <strong>{report!.decision}</strong>
          <Text style={ui.text}>{report!.notes}</Text>
          <Text style={ui.muted}>Signed: {report!.signature} · {new Date(report!.submittedAt).toLocaleString()}</Text>
          {Object.entries(report!.checklist || {}).map(([key, value]) => <Text key={key} style={ui.text}>{value ? "✓" : "—"} {checks[key] || key}</Text>)}
          {report!.gpsCheckIn && <Text style={ui.text}>Site check-in: {report!.gpsCheckIn.lat}, {report!.gpsCheckIn.lng} · {new Date(report!.gpsCheckIn.timestamp).toLocaleString()}</Text>}
        </WorkspaceCard>)}
        {canReview && <WorkspaceCard icon="fact-check" title={user?.role === "advisor" ? "Advisor inspection" : "Verifier inspection"}>
          {keys.map(key => <Check key={key} label={checks[key]} checked={!!checklist[key]} onPress={() => setChecklist(previous => ({ ...previous, [key]: !previous[key] }))} />)}
          {["advisor", "verifier"].includes(user?.role || "") && <><Action title="Capture site GPS check-in (if visited)" secondary disabled={busy} onPress={captureGps} />{gps && <Text style={ui.text}>{gps.lat}, {gps.lng}</Text>}</>}
          <Field label="Report notes / correction or rejection reason" value={notes} onChangeText={setNotes} multiline />
          <Field label="Your full name as report signature" value={signature} onChangeText={setSignature} />
          {(() => {
            const missing: string[] = [];
            if (keys.some(key => !checklist[key])) missing.push("tick all checklist items");
            if (notes.trim().length < 5) missing.push("add at least 5 characters of report notes");
            if (signature.trim().length < 2) missing.push("enter your full name as signature");
            if (missing.length > 0) return <Text style={ui.muted}>To approve: {missing.join(" · ")}.</Text>;
            return <Text style={ui.muted}>All set — pick an action below.</Text>;
          })()}
          <View style={ui.row}>{(["approve", "correction", "reject"] as const).map(decision => <Action key={decision} title={decision === "approve" ? "Approve and publish" : decision === "correction" ? "Request corrections" : "Reject"} disabled={busy || signature.trim().length < 2 || notes.trim().length < 5 || (decision === "approve" && keys.some(key => !checklist[key]))} secondary={decision !== "approve"} onPress={() => run(() => workflowService.review(id, { decision, notes, signature, checklist, gpsCheckIn: gps }))} />)}</View>
        </WorkspaceCard>}
        {canReassign && <WorkspaceCard id="assignment" icon="assignment-ind" title="Assign or reassign reviewer">
          {!staff.some(person => person.isActive !== false && ["advisor", "verifier"].includes(person.role)) && <Text style={ui.muted}>Create an account for this reviewer role first.</Text>}
          {staff.filter(person => ["advisor", "verifier"].includes(person.role)).map(person => <Action key={person.id} title={`${person.name} (${person.mobile})`} secondary disabled={busy} onPress={() => run(() => workflowService.assign(id, person.id))} />)}
          {user?.role === "admin" && staffCursor && <Action title="Load more staff choices" secondary onPress={async () => { try { const response = await api.get("/admin/staff", { params: { cursor: staffCursor } }); setStaff(old => [...old, ...response.data]); setStaffCursor(response.data.nextCursor); } catch { setError("Could not load staff"); } }} />}
          <Action title="Manage staff accounts" secondary onPress={() => router.push("/admin/staff")} />
        </WorkspaceCard>}
        <WorkspaceCard title="Verification history" icon="history">
          {!property.verificationHistory?.length && <Text style={ui.muted}>No recorded review events yet.</Text>}
          {property.verificationHistory?.map((event, index) => <div key={index} className="vw-event">
            <Text style={ui.text}>{event.action} · {event.role} · {new Date(event.at).toLocaleString()}</Text>
            <Text style={ui.muted}>{statusLabels[event.fromStatus]} → {statusLabels[event.toStatus]}</Text>
            <Text selectable style={ui.muted}>Actor: {event.actorId}{event.staffId ? ` · Assigned: ${event.staffId}` : ""}</Text>
            {event.report && <Text style={ui.text}>{event.report.signature}: {event.report.notes}</Text>}
          </div>)}
        </WorkspaceCard>
      </div>
    </>}
  </WorkspaceLayout>;
}
