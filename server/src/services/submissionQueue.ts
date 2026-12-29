import { sendNotifications } from "./transientNotifications";
import { createHash, randomUUID } from "crypto";
import { IProperty, Property } from "../models/Property.model";
import { User } from "../models/User.model";
import { historyEvent, listingFields, resolvePropertyStaff, transition, validateListing } from "./propertyWorkflow";
import { identityApproved } from "./security";

const maxAttempts = 5;
const leaseMs = 60_000;
const wakeWorkers = new Set<() => void>();

// The job and immutable submitted details live in the same document. Accepting a
// submission and persisting its job therefore cannot be separated by a crash.
export async function enqueueSubmission(property: IProperty, actor: { id: string; role: string }, referenceCode?: string) {
  const digest = createHash("sha256").update(JSON.stringify(listingFields(property.toObject()))).digest("hex");
  const result = await transition(property, {
    status: "queued",
    ...(referenceCode && !property.referenceCode ? { referenceCode } : {}),
    submission: { id: randomUUID(), digest, attempts: 0, nextAttemptAt: new Date() },
  }, historyEvent(actor, property.status, "queued", "submission_queued", { consent: true, digest }));
  if (result) wakeWorkers.forEach(wake => wake());
  return result;
}

export async function processNextSubmission(): Promise<boolean> {
  const now = new Date();
  const leaseToken = randomUUID();
  const property = await Property.findOneAndUpdate({
    status: "queued", "submission.nextAttemptAt": { $lte: now },
    $or: [{ "submission.leaseUntil": { $exists: false } }, { "submission.leaseUntil": { $lte: now } }],
  }, {
    $set: { "submission.leaseUntil": new Date(now.getTime() + leaseMs), "submission.leaseToken": leaseToken },
    $inc: { "submission.attempts": 1 },
  }, { returnDocument: "after", sort: { "submission.nextAttemptAt": 1, _id: 1 } });
  if (!property) return false;
  const filter = { _id: property._id, status: "queued" as const, "submission.leaseToken": leaseToken };
  try {
    if (property.submission!.attempts > maxAttempts) throw new Error("Submission processing failed repeatedly. Please submit again.");
    const seller = await User.findById(property.ownerId);
    if (seller && seller.role !== "user") {
      const reason = "Submission stopped because the account role changed from Client.";
      await Property.updateOne(filter, {
        $set: {
          status: "correction_required",
          rejectionReason: reason,
          "submission.error": reason,
        },
        $unset: { "submission.leaseToken": 1, "submission.leaseUntil": 1 },
        $inc: { __v: 1 },
        $push: {
          verificationHistory: historyEvent(
            { id: property.ownerId.toString(), role: seller.role },
            "queued",
            "correction_required",
            "submission_role_changed"
          ),
        },
      });
      return true;
    }
    if (!seller || seller.isActive === false || seller.isSuspended || !identityApproved(seller)) throw new Error("Your account must be an active client with identity verification complete before submitting.");
    const invalid = validateListing(property);
    if (invalid) throw new Error(invalid);
    const { advisorId, verifierId } = await resolvePropertyStaff(property);
    if (!advisorId && !verifierId) throw new Error("No verification staff currently available");
    const updateRes = await Property.updateOne(filter, {
      $set: {
        status: "pending", assignedAdvisorId: advisorId || null, assignedVerifierId: verifierId || null,
        advisorReview: null, verifierReview: null, rejectionReason: "",
        badges: { identityVerified: false, documentsChecked: false, siteVisited: false, lawyerReviewed: false, fullyVerified: false },
        "submission.completedAt": new Date(), "submission.error": ""
      },
      $unset: { "submission.leaseToken": 1, "submission.leaseUntil": 1 },
      $inc: { __v: 1 },
      $push: { verificationHistory: historyEvent({ id: property.ownerId.toString(), role: "user" }, "queued", "pending", "submitted", { assignedAdvisorId: advisorId, consent: true, submissionId: property.submission!.id }) },
    });
    if (!updateRes.matchedCount) return true;

    // Notify both Seller (User) and Assigned Staff (Advisor / Verifier)
    try {
      const targetStaffId = advisorId || verifierId;
      const isAdvisor = Boolean(advisorId);
      const advisor = isAdvisor ? await User.findById(advisorId).select("name mobile advisorCode").lean() : null;
      const propertyTitle = Array.from(property.title || "Your Property").slice(0, 100).join("");

      const advisorLabel = advisor?.advisorCode
        ? `Advisor ${advisor.name || ""} (${advisor.advisorCode})`.trim()
        : (isAdvisor ? "an Advisor" : "a Verification Officer");

      const sellerTitle = "Property Assigned for Verification";
      const sellerBody = property.requestedAdvisorCode
        ? `Your listing "${propertyTitle}" has been submitted and assigned to your requested ${advisorLabel}.`
        : `Your listing "${propertyTitle}" has been submitted and assigned to ${advisorLabel} for verification.`;

      const staffTitle = "New Property Assigned";
      const staffBody = property.requestedAdvisorCode
        ? `A client entered your Advisor ID for listing "${propertyTitle}". Review and verify this property.`
        : `New listing "${propertyTitle}" (${property.location?.district || "Area"}) has been assigned to you for verification.`;

      await sendNotifications([
        {
          recipient: property.ownerId,
          title: sellerTitle,
          body: sellerBody,
          data: { kind: "listings", id: property._id.toString() },
        },
        ...(targetStaffId ? [{
          recipient: targetStaffId,
          title: staffTitle,
          body: staffBody,
          data: { kind: "property", id: property._id.toString() },
        }] : []),
      ]);
    } catch (notifErr: any) {
      console.warn("[submission-worker] Could not queue assignment notifications:", notifErr?.message || notifErr);
    }
  } catch (error) {
    const exhausted = property.submission!.attempts >= maxAttempts;
    const message = "Submission could not be processed. Check your account and listing, then submit again.";
    await Property.updateOne(filter, {
      $set: {
        ...(exhausted ? { status: "correction_required", rejectionReason: message } : {}),
        "submission.error": message,
        "submission.nextAttemptAt": new Date(Date.now() + 1000 * 2 ** property.submission!.attempts + Math.floor(Math.random() * 1000))
      },
      $unset: { "submission.leaseToken": 1, "submission.leaseUntil": 1 },
      $inc: { __v: 1 },
      ...(exhausted ? { $push: { verificationHistory: historyEvent({ id: property.ownerId.toString(), role: "user" }, "queued", "correction_required", "submission_failed") } } : {}),
    });
    console.error("[submission-worker] Attempt failed", { propertyId: String(property._id), attempt: property.submission!.attempts });
  }
  return true;
}

// One bounded worker per process; atomic expiring leases also permit standalone
// workers and multiple API replicas. Shutdown waits for the current job.
export function startSubmissionWorker() {
  let stopped = false;
  let running: Promise<void> | undefined;
  let timer: NodeJS.Timeout | undefined;
  let emptyPolls = 0;
  let wakePending = false;
  const schedule = (delay: number) => {
    if (stopped) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(tick, delay);
    timer.unref();
  };
  const tick = () => {
    if (stopped || running) return;
    let processed = 0;
    running = (async () => {
      for (let i = 0; i < 10 && !stopped; i++) {
        if (!await processNextSubmission()) break;
        processed++;
      }
    })().catch(() => console.error("[submission-worker] Database unavailable; retrying on next poll"))
      .finally(() => {
        running = undefined;
        emptyPolls = processed ? 0 : Math.min(emptyPolls + 1, 3);
        const delay = wakePending || processed === 10 ? 0 : [1000, 5000, 15000, 30000][emptyPolls];
        wakePending = false;
        schedule(delay);
      });
  };
  const wake = () => { emptyPolls = 0; if (running) wakePending = true; else schedule(0); };
  wakeWorkers.add(wake);
  tick();
  return async () => { stopped = true; wakeWorkers.delete(wake); if (timer) clearTimeout(timer); await running; };
}
