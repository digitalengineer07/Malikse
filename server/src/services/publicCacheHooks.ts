import mongoose, { type Schema } from "mongoose";
import { beginPublicMutation } from "./publicCacheGeneration";

// Covers writes through the shared models, including jobs and test fixtures.
// External Mongo writers require maintenance mode/restart (see deployment notes).
export function publicCacheHooks(schema: Schema, options: { account?: boolean } = {}) {
  const pending = new WeakMap<object, () => void>();
  function relevant(context: any, op: string) {
    if (!options.account) {
      // Polling an unpublished job must not invalidate the whole catalogue.
      const status = context.getFilter?.().status;
      const update = context.getUpdate?.();
      const unpublished = ["draft", "queued", "pending", "advisor_verified", "correction_required", "rejected"];
      if (/^(updateOne|updateMany|findOneAndUpdate)$/.test(op) && unpublished.includes(status) && update && !Array.isArray(update)
        && Object.keys(update).every(key => ["$set", "$unset", "$inc", "$push", "$pull", "$setOnInsert"].includes(key))
        && update.$set?.status !== "verified" && !update.$unset?.status && update.$setOnInsert?.status !== "verified") return false;
      return true;
    }
    if (/delete|replace|insert|bulk/i.test(op)) return true;
    if (op === "save") return context.isNew || ["isSuspended", "isActive", "isVerifiedIdentity", "demoKycComplete"].some(field => context.isModified(field));
    const update = context.getUpdate?.();
    return Array.isArray(update) || /"(?:isSuspended|isActive|isVerifiedIdentity|demoKycComplete)(?:\.[^"]*)?"/.test(JSON.stringify(update || {}));
  }
  // insertMany/bulkWrite validate before Mongoose 9 invokes post middleware;
  // wrap the model statics directly so failed validation always releases the barrier.
  for (const op of ["save", "updateOne", "updateMany", "findOneAndUpdate", "replaceOne", "findOneAndReplace", "deleteOne", "deleteMany", "findOneAndDelete"] as const) {
    (schema as any).pre(op, async function(this: any) {
      if (relevant(this, op)) pending.set(this, beginPublicMutation());
    });
    (schema as any).post(op, async function(this: any) { pending.get(this)?.(); pending.delete(this); });
    (schema as any).post(op, function(this: any, error: Error, _result: unknown, next: (e: Error) => void) { pending.get(this)?.(); pending.delete(this); next(error); });
  }
  for (const op of ["insertMany", "bulkWrite"] as const) {
    schema.statics[op] = async function(this: any, ...args: any[]) {
      const end = beginPublicMutation();
      try {
        return await (mongoose.Model as any)[op].apply(this, args);
      } finally {
        end();
      }
    };
  }
}
