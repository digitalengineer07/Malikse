import type { Notification } from "../models/Notification.model";
import { runListingBroadcastBatch } from "./listingBroadcast";

export async function expandListingBroadcast(job: InstanceType<typeof Notification>) {
  await runListingBroadcastBatch(job);
}
