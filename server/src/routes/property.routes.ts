import { Router } from "express";
import { isValidObjectId } from "mongoose";
import multer from "multer";
import { authGuard, optionalAuthActor, roleGuard } from "../middleware/auth.middleware";
import { uploadCapacity } from "../middleware/uploadCapacity";
import { Property } from "../models/Property.model";
import { User } from "../models/User.model";
import { listFields, readPage } from "../services/pagination";
import { discardPropertyPhoto, storePropertyPhoto } from "../services/propertyPhotos";
import { activeStaffFilter, canEditListingInStatus, canReadProperty, historyEvent, isDirectListingSource, listingFields, maskPropertyLocationsForAdvisor, mediaInputError, photoEditState, publicFields, transition, validateListing, validateMalikSeListingBounds } from "../services/propertyWorkflow";
import { identityApproved } from "../services/security";
import { workspaceResponse } from "../services/workspaceResponse";

import { publishedFilter, isOwnerEligibleForPublicListing } from "../services/marketplace";
import { apiOrigin } from "../services/security";

import { normalizeAdvisorCode } from "../services/advisorCodeService";
import { generateUniquePropertyReferenceCode } from "../services/propertyReferenceService";
import { locationSuggestions } from "../services/propertyLocationSuggestions";
import { regionCounts } from "../services/propertyRegions";
import { getPublicSearchResponse } from "../services/propertySearch";
import { publicResponse, sendPublicResponse } from "../services/publicResponseCache";
import { replicaReadPreference } from "../services/readReplica";
import { enqueueSubmission } from "../services/submissionQueue";
import { buildNewListingAlert } from "../services/listingBroadcast";
import { sendNotifications } from "../services/transientNotifications";

const router = Router();
function editablePhotoStatusFilter(allowDirectLive: boolean) {
  return allowDirectLive
    ? {
        $or: [
          { status: { $in: ["draft", "correction_required"] as const } },
          {
            status: "verified" as const,
            listingSource: "agent" as const,
            "badges.fullyVerified": { $ne: true },
          },
          {
            status: "verified" as const,
            listingSource: "malikse" as const,
          },
        ],
      }
    : { status: { $in: ["draft", "correction_required"] as const } };
}
async function restoreUploadedPhoto(id: string, ownerId: string, url: string, allowDirectLive: boolean) {
  const result = await Property.updateOne({
    _id: id, ownerId,
    $and: [
      editablePhotoStatusFilter(allowDirectLive),
      { $or: [{ "media.photos": url }, { "media.photos.9": { $exists: false } }] },
    ],
  }, { $addToSet: { "media.photos": url }, $inc: { __v: 1 } });
  return result.matchedCount > 0;
}
const photoUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024, files: 1 } });
router.param("id", (_req, res, next, id) => isValidObjectId(id) ? next() : res.status(400).json({ message: "Invalid property ID" }));

router.get("/regions/suggest", async (req, res) => {
  try { sendPublicResponse(req, res, await locationSuggestions(req.query)); }
  catch (error: any) {
    const unavailable = error.status === 503 || error.code === 50 || /Mongo|Mongoose/.test(error.name || "");
    if (unavailable) res.setHeader("Retry-After", "1");
    res.status(unavailable ? 503 : 400).json({ message: unavailable ? "Address search is busy. Please try again shortly." : error.message });
  }
});

router.get("/regions", async (req, res) => {
  try { sendPublicResponse(req, res, await regionCounts(req.query)); }
  catch (error: any) {
    const unavailable = error.status === 503 || error.code === 50 || /Mongo|Mongoose/.test(error.name || "");
    if (unavailable) res.setHeader("Retry-After", "1");
    res.status(unavailable ? 503 : 400).json({ message: unavailable ? "Area counts are busy. Please try again shortly." : error.message });
  }
});

router.get("/search", async (req, res) => {
  try {
    const [response, actor] = await Promise.all([
      getPublicSearchResponse(req.query),
      optionalAuthActor(req.headers.authorization, res.locals.requestId),
    ]);
    if (actor?.role === "advisor" && response.entry.status === 200) {
      const rows = JSON.parse(response.entry.body.toString());
      const masked = Array.isArray(rows) ? await maskPropertyLocationsForAdvisor(rows, actor) : rows;
      res.setHeader("Cache-Control", "private, no-store");
      if (response.entry.nextCursor) res.setHeader("X-Next-Cursor", response.entry.nextCursor);
      return res.status(200).json(masked);
    }
    sendPublicResponse(req, res, response);
  } catch (error: any) {
    const unavailable = error.status === 503 || error.code === 50 || /Mongo|MongooseServerSelection/.test(error.name || "");
    if (unavailable) res.setHeader("Retry-After", "1");
    res.status(unavailable ? 503 : 400).json({ message: unavailable ? "Search is busy. Please try again shortly." : error.message });
  }
});

router.get("/mine", authGuard, roleGuard("user", "agent", "malikse"), async (req: any, res) => {
  // Always read seller-owned listings from primary so newly posted/submitted
  // listings appear immediately without read-replica lag.
  try { res.json(await readPage(Property.find({ ownerId: req.user.id }).select(listFields).read("primary"), req, res)); }
  catch (error: any) { res.status(500).json({ message: "An unexpected server error occurred" }); }
});

router.get("/advisor-lookup/:code", authGuard, async (req: any, res) => {
  try {
    const raw = req.params.code;
    const normalized = normalizeAdvisorCode(raw);
    if (!normalized) {
      return res.status(400).json({ valid: false, message: "Invalid Advisor ID format. Format should be ADV-XXXXXX." });
    }
    const advisor = await User.findOne({
      advisorCode: normalized,
      role: "advisor",
      ...activeStaffFilter,
    }).select("name advisorCode assignedDistricts");

    if (!advisor) {
      return res.status(404).json({
        valid: false,
        message: `No active advisor found with ID ${normalized}. Check the ID or leave blank for automatic assignment.`,
      });
    }

    res.json({
      valid: true,
      advisor: {
        id: advisor._id,
        name: advisor.name,
        code: advisor.advisorCode,
        districts: advisor.assignedDistricts || [],
      },
    });
  } catch (error: any) {
    res.status(500).json({ message: "Unable to verify advisor at this time" });
  }
});

router.get("/:id/workspace", authGuard, async (req: any, res) => {
  try {
    const property = await Property.findById(req.params.id);
    if (!property) return res.status(404).json({ message: "Property not found" });
    if (!canReadProperty(property, req.user)) return res.status(403).json({ message: "This property is not assigned to you" });
    await property.populate([{ path: "ownerId", select: "name mobile" }, { path: "assignedAdvisorId", select: "name" }, { path: "assignedVerifierId", select: "name" }]);
    const dto = workspaceResponse(property, req.user.role);
    if (req.user.role === "advisor") {
      const [masked] = await maskPropertyLocationsForAdvisor([dto], req.user);
      return res.json(masked);
    }
    res.json(dto);
  } catch (error: any) { res.status(400).json({ message: error.message }); }
});

router.get("/:id", async (req, res) => {
  try {
    const [response, actor] = await Promise.all([
      publicResponse({ db: Property.db.name, kind: "detail", id: req.params.id }, async () => {
        const property = await Property.findOne({ ...publishedFilter, _id: req.params.id }).select(publicFields + " ownerId").read(replicaReadPreference()).maxTimeMS(1500).lean();
        const owner = property && await User.findById(property.ownerId).select("isSuspended isActive isVerifiedIdentity demoKycComplete").read(replicaReadPreference()).maxTimeMS(1000).lean();
        if (!property || !isOwnerEligibleForPublicListing(owner, property)) return { data: { message: "Published property not found" }, status: 404 };
        const { ownerId: _owner, ...dto } = property;
        return { data: dto };
      }),
      optionalAuthActor(req.headers.authorization, res.locals.requestId),
    ]);
    if (actor?.role === "advisor" && response.entry.status === 200) {
      const dto = JSON.parse(response.entry.body.toString());
      const [masked] = await maskPropertyLocationsForAdvisor([dto], actor);
      res.setHeader("Cache-Control", "private, no-store");
      return res.status(200).json(masked);
    }
    sendPublicResponse(req, res, response);
  } catch { res.setHeader("Retry-After", "1"); res.status(503).json({ message: "Search is busy. Please try again shortly." }); }
});

router.post("/", authGuard, roleGuard("user", "agent", "malikse"), async (req: any, res) => {
  try {
    const seller = await User.findById(req.user.id);
    if (!seller) return res.status(403).json({ message: "Account not found" });
    const isMalikSe = seller.role === "malikse";
    const listingSource: "owner" | "agent" | "malikse" = isMalikSe ? "malikse" : seller.role === "agent" ? "agent" : "owner";
    if (!isMalikSe && !identityApproved(seller)) return res.status(403).json({ message: "Complete identity verification before listing" });
    if (!isMalikSe && !seller.termsAcceptedAt) {
      if (req.body?.termsAccepted === true) {
        seller.termsAcceptedAt = new Date();
        await seller.save();
      } else {
        return res.status(403).json({ code: "TERMS_NOT_ACCEPTED", message: "Please accept the Terms & Conditions before creating a property listing" });
      }
    }
    const mediaError = mediaInputError(req.body.media);
    if (mediaError) return res.status(400).json({ message: mediaError });
    const data = listingFields(req.body);
    const error = isMalikSe ? validateMalikSeListingBounds(data) : validateListing(data);
    if (error) return res.status(400).json({ message: error });
    let property: any;
    for (let attempt = 0; attempt < 5; attempt++) {
      const referenceCode = await generateUniquePropertyReferenceCode();
      try {
        property = await Property.create({
          ...data,
          referenceCode,
          listingSource,
          ownerId: req.user.id,
          status: "draft",
          verificationHistory: [historyEvent(req.user, "draft", "draft", "draft_created", { listingSource })],
        });
        break;
      } catch (err: any) {
        if (err?.code === 11000 && err?.keyPattern?.referenceCode && attempt < 4) continue;
        throw err;
      }
    }
    res.status(201).json(property);
  } catch (error: any) { res.status(400).json({ message: error.message }); }
});

router.patch("/:id", authGuard, roleGuard("user", "agent", "malikse"), async (req: any, res) => {
  try {
    if (req.user.role === "agent") {
      const agent = await User.findById(req.user.id).select("role isVerifiedIdentity kycStatus demoKycComplete").lean();
      if (!agent || !identityApproved(agent)) {
        return res.status(403).json({ message: "Active KYC approval is required for agents to edit listings" });
      }
    }
    const property = await Property.findOne({ _id: req.params.id, ownerId: req.user.id });
    if (!property) return res.status(404).json({ message: "Property not found" });
    if (!canEditListingInStatus(property, req.user.role)) {
      return res.status(409).json({ message: "Only drafts, corrections, or live direct listings can be edited" });
    }
    const mediaError = mediaInputError(req.body.media, property.media);
    if (mediaError) return res.status(400).json({ message: mediaError });
    const changes = listingFields(req.body);
    const merged = { ...property.toObject(), ...changes };
    const error = req.user.role === "malikse" ? validateMalikSeListingBounds(merged) : validateListing(merged);
    if (error) return res.status(400).json({ message: error });
    const action = isDirectListingSource(property.listingSource) && property.status === "verified" ? "direct_edited" : "seller_edited";
    const updated = await transition(property, changes, historyEvent(req.user, property.status, property.status, action));
    if (!updated) return res.status(409).json({ message: "Property changed. Reload and try again" });
    res.json(updated);
  } catch (error: any) { res.status(400).json({ message: error.message }); }
});

router.post("/:id/submit", authGuard, roleGuard("user", "agent", "malikse"), async (req: any, res) => {
  try {
    const seller = await User.findById(req.user.id);
    if (!seller) return res.status(403).json({ message: "Account not found" });
    const isMalikSe = seller.role === "malikse";
    const isAgent = seller.role === "agent";
    if (!isMalikSe && !identityApproved(seller)) return res.status(403).json({ message: "Complete identity verification first" });
    if (!isMalikSe && !seller.termsAcceptedAt) {
      if (req.body?.termsAccepted === true) {
        seller.termsAcceptedAt = new Date();
        await seller.save();
      } else {
        return res.status(403).json({ code: "TERMS_NOT_ACCEPTED", message: "Please accept the Terms & Conditions before submitting a property listing" });
      }
    }
    const property = await Property.findOne({ _id: req.params.id, ownerId: req.user.id });
    if (!property) return res.status(404).json({ message: "Property not found" });
    if (!["draft", "correction_required"].includes(property.status)) return res.status(409).json({ message: "Property has already been submitted or cannot be resubmitted" });
    if (isAgent && property.status === "correction_required") {
      const lastCorrection = [...(property.verificationHistory || [])]
        .reverse()
        .find((entry: any) => entry?.toStatus === "correction_required");
      if (lastCorrection?.action === "moderated") {
        return res.status(403).json({
          code: "MODERATION_HOLD",
          message: "This listing was unpublished by Admin moderation and requires Admin review before republishing.",
        });
      }
    }
    if (!isMalikSe && req.body.consent !== true) return res.status(400).json({ message: "Accept the declaration before publishing or submitting" });
    const error = isMalikSe ? validateMalikSeListingBounds(property) : validateListing(property);
    if (error) return res.status(400).json({ message: error });
    if (!isMalikSe && !property.media?.photos?.length) return res.status(400).json({ message: "Upload at least one property photo before submitting" });

    // Direct publish for the official MalikSe account (bypasses Advisor/Verifier review and property validation)
    // and for KYC-verified Agents (bypasses review queue, never marked verified by MalikSe).
    if (isAgent || isMalikSe) {
      const isFirstPublish = !property.firstPublishedAt;
      const source: "agent" | "malikse" = isMalikSe ? "malikse" : "agent";
      const missingRefCode = !property.referenceCode ? await generateUniquePropertyReferenceCode() : undefined;
      const now = new Date();
      const updated = await transition(
        property,
        {
          listingSource: source,
          ...(missingRefCode ? { referenceCode: missingRefCode } : {}),
          status: "verified",
          firstPublishedAt: property.firstPublishedAt || now,
          directPublishedAt: now,
          rejectionReason: "",
          badges: isMalikSe
            ? {
                identityVerified: true,
                documentsChecked: true,
                siteVisited: false,
                lawyerReviewed: false,
                fullyVerified: true,
              }
            : {
                identityVerified: true,
                documentsChecked: false,
                siteVisited: false,
                lawyerReviewed: false,
                fullyVerified: false,
              },
        },
        historyEvent(req.user, property.status, "verified", isMalikSe ? "direct_published_malikse" : "direct_published_agent", { consent: true, listingSource: source }),
      );
      if (!updated) return res.status(409).json({ message: "Property changed. Reload and try again" });
      if (isFirstPublish) {
        const propId = String(updated._id);
        const propName = Array.from(updated.title || "Your property").slice(0, 120).join("");
        void sendNotifications([
          {
            recipient: req.user.id,
            title: "Property published",
            body: `${propName} is now live.`,
            data: { kind: "property", id: propId },
          },
          {
            recipient: req.user.id,
            ...buildNewListingAlert(updated),
            data: { kind: "property", id: propId },
            listingBroadcast: true,
          },
        ]).catch(() => {});
      }
      return res.status(200).json({ ...updated.toObject(), directPublished: true });
    }

    const requested = req.body?.requestedAdvisorCode || property.requestedAdvisorCode || property.requestedAdvisorId;
    if (requested) {
      const raw = typeof requested === "string" ? requested : String(requested);
      const normalized = normalizeAdvisorCode(raw);
      const isObjectId = isValidObjectId(raw);
      const advisor = await User.findOne({
        $or: [
          ...(normalized ? [{ advisorCode: normalized }] : []),
          ...(isObjectId ? [{ _id: raw }] : []),
        ],
        role: "advisor",
        ...activeStaffFilter,
      });
      if (!advisor) {
        return res.status(400).json({ message: "Advisor ID is invalid or unavailable. Correct it or leave it blank for automatic assignment." });
      }
      if (normalized && property.requestedAdvisorCode !== normalized) {
        property.requestedAdvisorCode = normalized;
        await property.save();
      }
    }
    const missingRefCode = !property.referenceCode ? await generateUniquePropertyReferenceCode() : undefined;
    const result = await enqueueSubmission(property, req.user, missingRefCode);
    if (!result) return res.status(409).json({ message: "Property changed. Reload and try again" });
    res.status(202).json(result);
  } catch (error: any) { res.status(400).json({ message: error.message }); }
});
router.post("/:id/photos", authGuard, roleGuard("user", "agent", "malikse"), uploadCapacity, async (req: any, res, next) => {
  try {
    if (req.user.role === "agent") {
      const agent = await User.findById(req.user.id).select("role isVerifiedIdentity kycStatus demoKycComplete").lean();
      if (!agent || !identityApproved(agent)) {
        return res.status(403).json({ message: "Active KYC approval is required for agents to upload photos" });
      }
    }
    const allowDirectLive = ["agent", "malikse"].includes(req.user.role);
    const property = await Property.findOne({
      _id: req.params.id,
      ownerId: req.user.id,
      ...editablePhotoStatusFilter(allowDirectLive),
    });
    if (!property) return res.status(403).json({ message: "Upload photos only to your draft, correction request, or live direct listing" });
    req.allowDirectLivePhotos = allowDirectLive;
    next();
  } catch { res.status(500).json({ message: "Could not check property access" }); }
}, (req: any, res) => {
  photoUpload.single("file")(req, res, async error => {
    if (error) return res.status(400).json({ message: "Choose one image under 25 MB" });
    let filename: string | undefined;
    let retained = false;
    try {
      if (!req.file) return res.status(400).json({ message: "Select a photo to upload" });
      const uploadId = req.body.uploadId;
      if (uploadId !== undefined && (typeof uploadId !== "string" || !/^[a-f0-9-]{36}$/i.test(uploadId))) return res.status(400).json({ message: "Invalid upload ID" });
      const receiptPath = uploadId ? `uploadReceipts.${uploadId}` : undefined;
      const previous = receiptPath && await Property.findById(req.params.id).select("+uploadReceipts");
      const previousUrl = previous && previous.uploadReceipts?.get(uploadId);
      const allowDirectLive = Boolean(req.allowDirectLivePhotos);
      if (previousUrl) {
        if (!await restoreUploadedPhoto(req.params.id, req.user.id, previousUrl, allowDirectLive)) return res.status(409).json({ message: "Property changed or photo limit reached" });
        return res.status(200).json({ url: previousUrl });
      }
      filename = await storePropertyPhoto(req.file.buffer, req.params.id);
      const origin = apiOrigin(req);
      const url = `${origin.replace(/\/$/, "")}/property-photos/${filename}`;
      const property = await Property.findOneAndUpdate({
        _id: req.params.id,
        ownerId: req.user.id,
        $and: [
          editablePhotoStatusFilter(allowDirectLive),
          { "media.photos.9": { $exists: false } },
          ...(receiptPath ? [{ [receiptPath]: { $exists: false } }] : []),
        ],
      }, { ...(receiptPath ? { $set: { [receiptPath]: url } } : {}), $push: { "media.photos": url }, $inc: { __v: 1 } }, { returnDocument: "after" });
      if (!property) {
        const saved = receiptPath && await Property.findById(req.params.id).select("+uploadReceipts");
        const savedUrl = saved && saved.uploadReceipts?.get(uploadId);
        if (savedUrl && await restoreUploadedPhoto(req.params.id, req.user.id, savedUrl, allowDirectLive)) return res.status(200).json({ url: savedUrl });
        return res.status(409).json({ message: "Property changed or already has 10 photos. Reload and try again." });
      }
      retained = true;
      res.status(201).json({ url });
    } catch (cause: any) { res.status(400).json({ message: cause.message || "Could not upload photo" }); }
    finally {
      if (filename && !retained) {
        // A lost DB acknowledgement may still have committed the attachment.
        // Preserve the file if that check fails; never delete a possibly saved photo.
        try {
          const attached = await Property.exists({ _id: req.params.id, "media.photos": { $regex: `/${filename.replace(/\./g, "\\.")}$` } });
          if (!attached) await discardPropertyPhoto(filename);
        } catch { /* Leave uncertain files intact for recovery. */ }
      }
    }
  });
});
router.put("/:id/photos/:index", authGuard, roleGuard("user", "agent", "malikse"), uploadCapacity, async (req: any, res, next) => {
  try {
    const index = Number(req.params.index);
    if (!Number.isInteger(index) || index < 0 || index > 9 || String(index) !== String(req.params.index)) {
      return res.status(400).json({ message: "Invalid photo index" });
    }
    if (req.user.role === "agent") {
      const agent = await User.findById(req.user.id).select("role isVerifiedIdentity kycStatus demoKycComplete").lean();
      if (!agent || !identityApproved(agent)) {
        return res.status(403).json({ message: "Active KYC approval is required for agents to replace photos" });
      }
    }
    const property = await Property.findOne({ _id: req.params.id, ownerId: req.user.id });
    if (!property) return res.status(404).json({ message: "Property not found" });
    const editState = photoEditState(property, req.user.role);
    if (!editState.canReplacePhotos) {
      return res.status(409).json({
        code: "PHOTO_REPLACE_LOCKED",
        claimed: editState.claimed,
        message: editState.lockReason || "Photo replacement is locked for this listing",
      });
    }
    const currentUrl = property.media?.photos?.[index];
    if (!currentUrl) return res.status(404).json({ message: "Photo not found at that position" });
    req.replacePhotoContext = { index, property, currentUrl };
    next();
  } catch {
    res.status(500).json({ message: "Could not check property access" });
  }
}, (req: any, res) => {
  photoUpload.single("file")(req, res, async error => {
    if (error) return res.status(400).json({ message: "Choose one image under 25 MB" });
    const { index, property, currentUrl } = req.replacePhotoContext as { index: number; property: any; currentUrl: string };
    let filename: string | undefined;
    let retained = false;
    try {
      if (!req.file) return res.status(400).json({ message: "Select a replacement image to upload" });
      const expectedUrl = typeof req.body?.expectedUrl === "string" ? req.body.expectedUrl.trim() : "";
      if (expectedUrl && expectedUrl !== currentUrl) {
        return res.status(409).json({ message: "Photos changed. Reload this page and try again." });
      }
      filename = await storePropertyPhoto(req.file.buffer, req.params.id);
      const origin = apiOrigin(req);
      const newUrl = `${origin.replace(/\/$/, "")}/property-photos/${filename}`;
      const fieldPath = `media.photos.${index}`;
      const updated = await Property.findOneAndUpdate(
        {
          _id: property._id,
          ownerId: req.user.id,
          __v: property.__v,
          status: property.status,
          [fieldPath]: currentUrl,
        },
        {
          $set: { [fieldPath]: newUrl },
          $inc: { __v: 1 },
          $push: {
            verificationHistory: historyEvent(req.user, property.status, property.status, "photo_replaced", { photoIndex: index }),
          },
        },
        { returnDocument: "after" }
      );
      if (!updated) {
        return res.status(409).json({
          code: "PHOTO_REPLACE_LOCKED",
          message: "This listing was updated or claimed by a reviewer. Reload and check status before trying again.",
        });
      }
      retained = true;

      // Safely discard the replaced file only if no other listing still references it.
      const oldMatch = String(currentUrl).match(/\/property-photos\/([a-f0-9-]+\.(?:jpg|png|webp))(?:\?|$)/i);
      if (oldMatch?.[1]) {
        const oldName = oldMatch[1];
        void (async () => {
          try {
            const stillReferenced = await Property.exists({
              "media.photos": { $regex: `/property-photos/${oldName.replace(/\./g, "\\.")}(?:\\?|$)` },
            });
            if (!stillReferenced) await discardPropertyPhoto(oldName);
          } catch {
            // Keep file intact if reference check fails.
          }
        })();
      }

      res.status(200).json({
        url: newUrl,
        index,
        photos: updated.media?.photos || [],
        photoEditState: photoEditState(updated, req.user.role),
      });
    } catch (cause: any) {
      res.status(400).json({ message: cause.message || "Could not replace photo" });
    } finally {
      if (filename && !retained) {
        try {
          const attached = await Property.exists({
            _id: req.params.id,
            "media.photos": { $regex: `/${filename.replace(/\./g, "\\.")}$` },
          });
          if (!attached) await discardPropertyPhoto(filename);
        } catch {
          // Leave uncertain files intact for recovery.
        }
      }
    }
  });
});

export default router;
