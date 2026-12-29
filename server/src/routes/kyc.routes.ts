import { sharePending } from "../services/sharePending";
import { sendNotifications } from "../services/transientNotifications";
import { scanDocumentBytes } from "../services/documentScanner";
import { FileCleanup } from "../models/FileCleanup.model";
import { uploadCapacity } from "../middleware/uploadCapacity";
import { rateLimit } from "express-rate-limit";
import { Router } from "express";
import multer from "multer";
import mongoose from "mongoose";
import sharp from "sharp";
import { authGuard, roleGuard } from "../middleware/auth.middleware";
import { User } from "../models/User.model";
import { randomBytes } from "crypto";
import { DocumentDownload } from "../models/DocumentDownload.model";
import { accountEnabled, apiOrigin, tokenDigest, kycDemoMode } from "../services/security";
import { KYC_UPLOAD_POLICY, parseAndValidateKycDetails } from "../services/kycWorkflow";

const router = Router();
const documentReadLimit = rateLimit({
  windowMs: 60_000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (req: any) => String(req.user?.id || "anon"),
  message: { message: "Too many document access attempts. Please wait a moment." },
});

const extensionForMime = (mime?: string) =>
  mime === "application/pdf" ? "pdf" : mime === "image/png" ? "png" : "jpg";

async function canAccessKycFile(actor: { id: string; role: string }, file: any, fileId: string): Promise<boolean> {
  if (!file) return false;

  if (["user", "agent"].includes(actor.role) && file.metadata?.ownerId === actor.id) {
    return Boolean(
      await User.exists({
        _id: actor.id,
        kycDocuments: fileId,
        isActive: { $ne: false },
        isSuspended: { $ne: true },
        deletionRequestedAt: { $exists: false },
      })
    );
  }
  if (actor.role === "verifier" || actor.role === "admin") {
    return Boolean(
      await User.exists({
        role: { $in: ["user", "agent"] },
        kycStatus: "pending",
        kycAssignedVerifierId: actor.id,
        kycDocuments: fileId,
        isActive: { $ne: false },
        isSuspended: { $ne: true },
        deletionRequestedAt: { $exists: false },
      })
    );
  }
  return false;
}

router.use(async (req: any, res, next) => {
  if (req.method !== "GET" || req.query.download === undefined) return authGuard(req, res, next);
  try {
    const fileId = req.path.slice(1);
    if (!mongoose.isValidObjectId(fileId) || typeof req.query.download !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(req.query.download)) return res.sendStatus(403);
    const ticket = await DocumentDownload.findOneAndDelete({ _id: tokenDigest(req.query.download), documentId: fileId, expiresAt: { $gt: new Date() } });
    const actor = ticket && await User.findById(ticket.actorId);
    if (!actor || !accountEnabled(actor) || actor.deletionRequestedAt) return res.sendStatus(403);
    req.user = { id: String(actor._id), role: actor.role };
    req.kycTicketDownload = true;
    res.setHeader("Referrer-Policy", "no-referrer");
    next();
  } catch { res.sendStatus(503); }
});

router.post("/:fileId/download", documentReadLimit, async (req: any, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.fileId)) return res.sendStatus(400);
    const bucket = new mongoose.mongo.GridFSBucket(mongoose.connection.db!, { bucketName: "kyc" });
    const file = await bucket.find({ _id: new mongoose.Types.ObjectId(req.params.fileId) }).next();
    if (!(await canAccessKycFile(req.user, file, req.params.fileId))) return res.sendStatus(404);
    const nonce = randomBytes(32).toString("base64url");
    await DocumentDownload.create({ _id: tokenDigest(nonce), documentId: file!._id, actorId: req.user.id, expiresAt: new Date(Date.now() + 60000) });
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Pragma", "no-cache");
    res.json({ url: `${apiOrigin(req)}/users/kyc/${file!._id}?download=${nonce}`, expiresInSeconds: 60 });
  } catch { res.sendStatus(503); }
});

const sanitizeKycFileName = (name?: string, mime?: string) => {
  const cleaned = String(name || "")
    .replace(/[^\w.\-() ]+/g, "_")
    .trim()
    .slice(0, 120);
  if (cleaned) return cleaned;
  return `identity-document.${extensionForMime(mime)}`;
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: KYC_UPLOAD_POLICY.maxFileSizeBytes,
    files: KYC_UPLOAD_POLICY.maxFiles,
    fields: 14,
    parts: 20,
  },
});

const kycSnapshot = sharePending<Awaited<ReturnType<typeof readKyc>>>();

function readKyc(id: string) {
  return User.findById(id).select(
    "kycStatus kycDocuments kycDocumentMeta kycDetails kycSubmittedAt kycAssignedVerifierId kycDecision identityReview isVerifiedIdentity demoKycComplete",
  ).exec();
}

router.get("/", async (req: any, res) => {
  try {
    const user = await kycSnapshot(req.user.id, () => readKyc(req.user.id));
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Pragma", "no-cache");
    if (!user) return res.sendStatus(404);
    const demoComplete = kycDemoMode() && user.demoKycComplete;
    const raw = user.toObject();
    const isClaimedByVerifier = Boolean(raw.kycAssignedVerifierId && raw.kycStatus === "pending");
    delete (raw as any).kycAssignedVerifierId;
    if (raw.kycStatus !== "pending" && raw.kycStatus !== "approved" && raw.kycStatus !== "correction_required") {
      delete (raw as any).kycDetails;
      delete (raw as any).kycDocumentMeta;
    }
    if (raw.identityReview) {
      raw.identityReview = {
        reviewedAt: raw.identityReview.reviewedAt,
        notes: raw.identityReview.notes,
        checklist: raw.identityReview.checklist,
      } as any;
    }
    res.json({
      ...raw,
      isClaimedByVerifier,
      ...(demoComplete
        ? {
          isVerifiedIdentity: true,
          kycStatus: "approved",
          identityReview: {
            notes: "Demo KYC complete. Identity has not been verified; demo uploads are not retained.",
          },
        }
        : {}),
      demoOnly: demoComplete,
      identityVerificationMode: kycDemoMode() ? "demo" : "staff",
      uploadPolicy: KYC_UPLOAD_POLICY,
    });
  } catch {
    res.status(503).json({ message: "KYC status unavailable" });
  }
});

router.post("/", roleGuard("user", "agent"), rateLimit({ windowMs: 60000, limit: 5, keyGenerator: (req: any) => req.user!.id }), uploadCapacity, async (req: any, res) => {
  const demoMode = kycDemoMode();
  if (!demoMode && process.env.NODE_ENV === "production" && process.env.KYC_UPLOADS_ENABLED !== "true") {
    return res.status(403).json({ message: "KYC uploads are not enabled. Contact support." });
  }
  const current = await User.findById(req.user.id).select("isVerifiedIdentity kycStatus").catch(() => null);
  if (!current || current.isVerifiedIdentity || (!demoMode && current.kycStatus === "pending")) {
    return res.status(409).json({ message: "KYC is unavailable or already under review" });
  }
  upload.array("files", KYC_UPLOAD_POLICY.maxFiles)(req, res, async (error) => {
    if (error) {
      const msg =
        error?.code === "LIMIT_FILE_SIZE"
          ? `Each KYC file must be ${KYC_UPLOAD_POLICY.maxFileSizeMb} MB or smaller (up to ${KYC_UPLOAD_POLICY.maxFiles} files).`
          : `Upload up to ${KYC_UPLOAD_POLICY.maxFiles} files, maximum ${KYC_UPLOAD_POLICY.maxFileSizeMb} MB each`;
      return res.status(400).json({ message: msg });
    }
    const ids: string[] = [];
    const docMeta: {
      fileId: string;
      fileName: string;
      mimeType: string;
      fileSize: number;
      uploadedAt: Date;
    }[] = [];
    const bucket = new mongoose.mongo.GridFSBucket(mongoose.connection.db!, {
      bucketName: "kyc",
    });
    try {
      const user = await User.findById(req.user.id);
      if (!user || user.isVerifiedIdentity || (!demoMode && user.kycStatus === "pending")) {
        return res.status(409).json({ message: "KYC is already approved or under review" });
      }
      const files = req.files as Express.Multer.File[];
      if (!files?.length) {
        return res.status(400).json({ message: "Upload your identity document" });
      }

      const kycDetails = demoMode ? undefined : parseAndValidateKycDetails(req.body);

      for (const file of files) {
        const b = file.buffer;
        const detectedMime =
          b.subarray(0, 5).toString() === "%PDF-"
            ? "application/pdf"
            : b[0] === 255 && b[1] === 216 && b[2] === 255
              ? "image/jpeg"
              : b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
                ? "image/png"
                : b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP"
                  ? "image/webp"
                  : null;
        if (!detectedMime) throw new Error("Use a valid PDF, JPG, PNG, or WebP document");
        if (demoMode) continue; // Validate the upload, then discard bytes without storing identity documents.
        await scanDocumentBytes(new Uint8Array(b));
        let cleanBuffer = b;
        let mime = detectedMime;
        if (detectedMime === "image/jpeg" || detectedMime === "image/png" || detectedMime === "image/webp") {
          try {
            const pipeline = sharp(b, { limitInputPixels: 64_000_000 })
              .rotate()
              .resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true });
            if (detectedMime === "image/png") {
              cleanBuffer = await pipeline.png({ compressionLevel: 8 }).toBuffer();
            } else {
              mime = "image/jpeg";
              cleanBuffer = await pipeline.jpeg({ quality: 88 }).toBuffer();
            }
          } catch {
            throw new Error("Invalid or unreadable KYC image file. Upload a clear JPG, PNG, or WebP photo.");
          }
        }
        const safeName = sanitizeKycFileName(file.originalname, mime);
        const stream = bucket.openUploadStream(safeName, {
          metadata: {
            ownerId: req.user.id,
            mime,
            originalName: safeName,
            fileSize: cleanBuffer.length,
            ...(kycDetails?.documentType ? { documentType: kycDetails.documentType } : {}),
          },
        });
        const uploadedId = String(stream.id);
        ids.push(uploadedId);
        docMeta.push({
          fileId: uploadedId,
          fileName: safeName,
          mimeType: mime,
          fileSize: cleanBuffer.length,
          uploadedAt: new Date(),
        });
        await FileCleanup.create({
          _id: `kyc:${stream.id}`,
          bucket: "kyc",
          fileId: stream.id,
          nextAttemptAt: new Date(Date.now() + 3600000),
        });
        await new Promise<void>((resolve, reject) => {
          stream.on("finish", resolve);
          stream.on("error", reject);
          stream.end(cleanBuffer);
        });
      }

      if (demoMode) {
        const saved = await User.findOneAndUpdate(
          {
            _id: req.user.id,
            isVerifiedIdentity: false,
            isActive: { $ne: false },
            isSuspended: { $ne: true },
            deletionRequestedAt: { $exists: false },
          },
          { $set: { demoKycComplete: true } },
          { returnDocument: "after" }
        );
        if (!saved) return res.status(409).json({ message: "Account changed; refresh and retry" });
        return res.status(200).json({
          status: "approved",
          demoOnly: true,
          demoKycComplete: true,
          message: "Demo KYC complete. Your uploaded documents were not retained.",
        });
      }

      const oldDocObjectIds = (user.kycDocuments || [])
        .filter((id) => mongoose.isValidObjectId(id))
        .map((id) => new mongoose.Types.ObjectId(id));
      if (oldDocObjectIds.length) {
        await DocumentDownload.deleteMany({ documentId: { $in: oldDocObjectIds } }).catch(() => {});
      }
      for (const oldId of user.kycDocuments) {
        if (!mongoose.isValidObjectId(oldId)) continue;
        await FileCleanup.updateOne(
          { _id: `kyc:${oldId}` },
          {
            $set: {
              bucket: "kyc",
              fileId: new mongoose.Types.ObjectId(oldId),
              nextAttemptAt: new Date(Date.now() + 300000),
            },
          },
          { upsert: true }
        );
      }

      const now = new Date();
      const saved = await User.findOneAndUpdate(
        {
          _id: req.user.id,
          isVerifiedIdentity: false,
          kycStatus: { $ne: "pending" },
          isActive: { $ne: false },
          isSuspended: { $ne: true },
          deletionRequestedAt: { $exists: false },
        },
        {
          $set: {
            kycStatus: "pending",
            kycSubmittedAt: now,
            kycDocuments: ids,
            kycDocumentMeta: docMeta,
            isVerifiedIdentity: false,
            demoKycComplete: false,
            kycAssignedVerifierId: null,
            kycAssignedAt: null,
            ...(kycDetails ? { kycDetails } : {}),
          },
          $unset: { kycDecision: 1, identityReview: 1 },
          $inc: { kycRevision: 1 },
          $push: {
            kycHistory: {
              actorId: String(req.user.id),
              actorRole: req.user.role === "agent" ? "agent" : "user",
              action: "submitted",
              documentType: kycDetails?.documentType,
              notes: kycDetails
                ? `Submitted ${kycDetails.documentType.toUpperCase()} (${kycDetails.documentNumberMasked})`
                : "Submitted identity documents",
              at: now,
            },
          },
        },
        { returnDocument: "after" }
      );
      if (!saved) throw new Error("KYC changed; refresh and retry");

      try {
        const verifiers = await User.find({
          role: "verifier",
          isActive: { $ne: false },
          isSuspended: { $ne: true },
          deletionRequestedAt: { $exists: false },
        })
          .select("_id")
          .limit(50)
          .lean();
        if (verifiers.length > 0) {
          const applicantName = (kycDetails?.fullName || saved.name || "Member").slice(0, 60);
          const applicantTag = saved.role === "agent" ? "Agent" : "Client";
          void sendNotifications(
            verifiers.map((v) => ({
              recipient: v._id,
              title: `New ${applicantTag} KYC Request`,
              body: `${applicantName} (${applicantTag}) submitted identity details for verifier review.`,
              data: { kind: "verifier_kyc", id: String(saved._id) },
            })),
          ).catch(() => {});
        }
      } catch {}

      res.status(202).json({
        status: "pending",
        kycSubmittedAt: saved.kycSubmittedAt,
        kycDetails: saved.kycDetails,
      });
    } catch (e: any) {
      await Promise.all(
        ids.map((id) => bucket.delete(new mongoose.Types.ObjectId(id)).catch(() => {}))
      );
      res.status(400).json({ message: e.message || "Upload failed" });
    }
  });
});

router.get("/:fileId", documentReadLimit, async (req: any, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.fileId)) return res.sendStatus(400);
    const bucket = new mongoose.mongo.GridFSBucket(mongoose.connection.db!, {
      bucketName: "kyc",
    });
    const file = await bucket.find({ _id: new mongoose.Types.ObjectId(req.params.fileId) }).next();
    if (!(await canAccessKycFile(req.user, file, req.params.fileId))) return res.sendStatus(404);
    const mime = file!.metadata!.mime as string;
    res.setHeader("Cache-Control", "private, no-store, no-cache, must-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; sandbox; script-src 'none'; style-src 'none'; object-src 'none'; frame-ancestors 'none'"
    );
    if (req.kycTicketDownload) {
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="kyc-document.${extensionForMime(mime)}"`
      );
      res.type("application/octet-stream");
    } else {
      res.type(mime);
    }
    const stream = bucket.openDownloadStream(file!._id);
    stream.on("error", () => res.destroy());
    res.on("close", () => stream.destroy());
    stream.pipe(res);
  } catch {
    if (!res.headersSent) res.status(503).json({ message: "Document unavailable" });
  }
});

export default router;
