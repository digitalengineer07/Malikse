import crypto from "node:crypto";
import { Property } from "../models/Property.model";

const REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function randomReferenceCode(): string {
  let body = "";
  for (let i = 0; i < 6; i++) {
    body += REF_ALPHABET[crypto.randomInt(0, REF_ALPHABET.length)];
  }
  return `MS-${body}`;
}

/**
 * Generates a unique, collision-free listing reference code (e.g. MS-7K4X9P)
 * persisted on the Property document in MongoDB.
 */
export async function generateUniquePropertyReferenceCode(): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const candidate = randomReferenceCode();
    const exists = await Property.exists({ referenceCode: candidate });
    if (!exists) return candidate;
  }
  throw new Error("Unable to allocate unique property reference code. Please retry.");
}

/**
 * Backfills missing referenceCode values on existing properties safely.
 */
export async function migratePropertyReferenceCodes(): Promise<{ updated: number }> {
  const missing = await Property.find({
    $or: [{ referenceCode: { $exists: false } }, { referenceCode: "" }, { referenceCode: null }],
  })
    .select("_id")
    .lean();

  let updated = 0;
  for (const row of missing) {
    try {
      const code = await generateUniquePropertyReferenceCode();
      const res = await Property.updateOne(
        {
          _id: row._id,
          $or: [{ referenceCode: { $exists: false } }, { referenceCode: "" }, { referenceCode: null }],
        },
        { $set: { referenceCode: code } }
      );
      if (res.modifiedCount > 0) updated++;
    } catch {
      // Skip transient duplicate/write error on background startup backfill.
    }
  }
  return { updated };
}
