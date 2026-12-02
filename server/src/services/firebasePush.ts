import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { getMessaging } from "firebase-admin/messaging";
import { PushDevice } from "../models/PushDevice.model";
import { Notification } from "../models/Notification.model";

export async function sendFirebasePush(job: InstanceType<typeof Notification>, devices: Array<{ token: string; updatedAt: Date }>, ttl: number) {
  if (!devices.length) return;
  const app = getApps().find(app => app.name === "malikse-push") || initializeApp({
    credential: applicationDefault(), projectId: process.env.FIREBASE_PROJECT_ID,
  }, "malikse-push");
  const title = job.messageId ? "New message" : "MalikSe property update";
  const body = "Open MalikSe to view the update.";
  const data = { kind: String(job.data.kind), id: String(job.data.id), notificationId: String(job._id), version: "1" };
  const result = await getMessaging(app).sendEachForMulticast({
    tokens: devices.map(device => device.token),
    notification: { title, body },
    data,
    android: { priority: "high", ttl: ttl * 1000,
      notification: { channelId: job.messageId ? "chat" : "updates", sound: "default", tag: String(job._id) } },
  });
  const accepted: string[] = [];
  const permanent: string[] = [];
  let retry = false;
  for (let index = 0; index < result.responses.length; index++) {
    const response = result.responses[index];
    const device = devices[index];
    if (response.success) accepted.push(device.token);
    else if (["messaging/registration-token-not-registered", "messaging/invalid-registration-token"].includes(response.error?.code || "")) {
      permanent.push(device.token);
      await PushDevice.deleteOne({ token: device.token, updatedAt: device.updatedAt });
    } else {
      retry = true;
      console.warn("[FCM] Delivery deferred", { notificationId: String(job._id), code: response.error?.code });
    }
  }
  await Notification.updateOne({ _id: job._id }, { $addToSet: {
    acceptedTokens: { $each: accepted }, permanentTokens: { $each: permanent },
  } });
  if (retry) throw Error("FCM delivery deferred; inspect provider configuration and quotas");
}
