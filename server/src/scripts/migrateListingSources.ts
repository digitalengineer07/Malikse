import "../config/loadEnv";
import mongoose from "mongoose";
import { Property } from "../models/Property.model";
import { createRequiredIndexes } from "../services/requiredIndexes";

/**
 * Idempotent migration script:
 * 1. Stamps listingSource: "owner" on any legacy Property missing listingSource.
 * 2. Ensures all required indexes exist (including user_single_malikse and source partial indexes).
 */
async function main() {
  const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!mongoUri) {
    throw new Error("MONGODB_URI is required");
  }
  await mongoose.connect(mongoUri);
  try {
    const result = await Property.updateMany(
      {
        $or: [
          { listingSource: { $exists: false } },
          { listingSource: null },
        ],
      },
      { $set: { listingSource: "owner" } }
    );
    console.log(
      `[migrateListingSources] Backfilled ${result.modifiedCount} legacy properties to listingSource="owner"`
    );
    await createRequiredIndexes();
    console.log("[migrateListingSources] Required indexes verified/created.");
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error("[migrateListingSources] Failed:", err?.message || err);
  process.exit(1);
});
