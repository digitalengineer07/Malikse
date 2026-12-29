import AsyncStorage from "@react-native-async-storage/async-storage";
import { isRunningInExpoGo } from "expo";
import Constants from "expo-constants";
import { Platform } from "react-native";

let registration: { userId: string; token: string } | undefined;
let handlerInstalled = false;
let registrationQueue: Promise<boolean | void> = Promise.resolve();
let channelSetup: Promise<void> | undefined;

async function notificationsModule() {
  if (Platform.OS !== "android" || isRunningInExpoGo()
    || !Constants.expoConfig?.extra?.androidDeviceAlertsConfigured) return null;
  const Notifications = await import("expo-notifications");
  if (!handlerInstalled) {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
    handlerInstalled = true;
  }
  return Notifications;
}

async function syncDeviceToken(userId: string, token: string, rotated: boolean) {
  const { useAuthStore } = await import("../store/authStore");
  const session = useAuthStore.getState();
  if (session.user?.id !== userId || !session.accessToken) return;
  if (rotated && registration?.userId === userId && registration.token === token) return;

  const replacesToken = registration?.userId === userId
    ? registration.token
    : await AsyncStorage.getItem("push-device-token").catch(() => null);
  const authorization = { Authorization: `Bearer ${session.accessToken}` };
  const { default: api } = await import("./authService");
  if (useAuthStore.getState().user?.id !== userId) return;
  await api.post("/push/devices", { token, platform: "android", provider: "fcm", replacesToken },
    { headers: authorization, timeout: 5000 });
  if (useAuthStore.getState().user?.id !== userId) {
    await api.delete("/push/devices", { data: { token }, headers: authorization, timeout: 3000 });
    return;
  }
  registration = { userId, token };
  await AsyncStorage.setItem("push-device-token", token).catch(() => {});
  return true;
}

function queueDeviceSync(userId: string, token: string, rotated = false) {
  registrationQueue = registrationQueue.then(() => syncDeviceToken(userId, token, rotated)).catch((error: unknown) => {
    const status = (error as { response?: { status?: number } } | null)?.response?.status;
    console.warn("[Device alerts] Server registration failed", status ?? "request failed");
  });
  return registrationQueue;
}

export function initializeAndroidNotificationChannels() {
  channelSetup ??= notificationsModule().then(async Notifications => {
    if (!Notifications) return;
    await Notifications.setNotificationChannelAsync("chat", {
      name: "Chat messages",
      description: "New messages and replies in MalikSe conversations.",
      importance: Notifications.AndroidImportance.HIGH,
    });
    await Notifications.setNotificationChannelAsync("updates", {
      name: "Property and deal updates",
      description: "Updates about inquiries, offers, listings and deals.",
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }).catch(error => {
    channelSetup = undefined;
    throw error;
  });
  return channelSetup;
}

export async function registerPushDevice(userId: string, requestPermission = true) {
  try {
    const Notifications = await notificationsModule();
    if (!Notifications) return;
    await initializeAndroidNotificationChannels();
    let permission = await Notifications.getPermissionsAsync();
    if (!permission.granted && requestPermission && permission.canAskAgain) permission = await Notifications.requestPermissionsAsync();
    if (!permission.granted) return;
    const token = await Notifications.getDevicePushTokenAsync();
    if (token.type === "android" && typeof token.data === "string" && token.data) {
      return await queueDeviceSync(userId, token.data);
    }
  } catch {
    console.warn("[Device alerts] Android notification setup or token retrieval failed");
  }
}

export async function unregisterPushDevice(userId: string) {
  if (registration?.userId !== userId) return;
  const { token } = registration;
  registration = undefined;
  const { default: api } = await import("./authService");
  await api.delete("/push/devices", { data: { token }, timeout: 3000 });
}

export async function observePushOpens(onOpen: (kind: "inquiry" | "deal" | "property" | "listings" | "site_visit" | "kyc" | "verifier_kyc", id: string, listingAnnouncement?: boolean) => void, onReceipt: (kind: unknown) => void) {
  const Notifications = await notificationsModule();
  if (!Notifications) return () => {};
  const open = (response: import("expo-notifications").NotificationResponse) => {
    if (response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const { kind, id, listingAnnouncement } = response.notification.request.content.data || {};
    onReceipt(kind);
    const isAnnouncement = listingAnnouncement === true || listingAnnouncement === "true";
    if ((kind === "inquiry" || kind === "deal" || kind === "property" || kind === "listings" || kind === "site_visit" || kind === "kyc" || kind === "verifier_kyc")
      && typeof id === "string" && /^[0-9a-f]{24}$/i.test(id)) onOpen(kind, id, isAnnouncement);
  };
  const rotation = Notifications.addPushTokenListener(token => {
    // Android emits this event during a token read too. Use the supplied token directly.
    if (registration && token.type === "android" && typeof token.data === "string" && token.data) {
      void queueDeviceSync(registration.userId, token.data, true);
    }
  });
  const subscription = Notifications.addNotificationResponseReceivedListener(open);
  const receipts = Notifications.addNotificationReceivedListener(notification => onReceipt(notification.request.content.data?.kind));
  const last = Notifications.getLastNotificationResponse();
  if (last) {
    open(last);
    void Notifications.clearLastNotificationResponseAsync().catch(() => {});
  }
  return () => { rotation.remove(); subscription.remove(); receipts.remove(); };
}
