import { Notification } from "../models/Notification.model";
import { isObjectIdOrHexString, Types } from "mongoose";
import { Inquiry } from "../models/Inquiry.model";

export const genericChatTitle = "New message";

export function chatNotificationTitle(displayName?: string) {
  const name = displayName?.replace(/[\s\u202a-\u202e\u2066-\u2069]+/gu, " ").trim();
  return name ? Array.from(name).slice(0, 60).join("") : genericChatTitle;
}

export async function findNotificationMessage(
  recipient: string,
  data: { kind?: unknown; id?: unknown } | undefined,
  messageId: Types.ObjectId | null | undefined,
) {
  if (data?.kind !== "inquiry" || !isObjectIdOrHexString(data.id) || !messageId) return;
  const inquiry = await Inquiry.findOne({
    _id: data.id,
    $or: [{ buyerId: recipient }, { staffId: recipient }],
  }, { messages: { $elemMatch: { _id: messageId } } }).lean();
  return inquiry?.messages?.[0];
}

export function createNotification(recipient: string, title: string, body: string, data: { kind: string; id: string }) {
  void Notification.create({ recipient, title, body, data }).catch(() => console.error("[Notifications] Could not save notification"));
}

export async function deviceAlertContent(job: InstanceType<typeof Notification>) {
  if (!job.messageId) return { title: job.title || "MalikSe property update", body: job.body || "Open MalikSe to view the update." };
  const message = await findNotificationMessage(String(job.recipient), job.data, job.messageId);
  if (!message) return;
  const text = message.text.trim();
  const chars = Array.from(text);
  return {
    title: chatNotificationTitle(job.title ?? undefined),
    body: chars.length > 500 ? chars.slice(0, 500).join("") + "…" : text,
  };
}