import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_ALERT_PREFS,
  classifyNotificationCategory,
  isNotificationCategoryAllowed,
  isWithinNotificationWindow,
  normalizeAlertPrefs,
  useNotificationPrefsStore,
} from "./notificationPrefs";
import { notificationService, type NotificationItem } from "../services/notificationService";

function makeItem(overrides: Partial<NotificationItem>): NotificationItem {
  return {
    id: "n1",
    title: "Notification",
    body: "Body",
    createdAt: new Date().toISOString(),
    target: null,
    ...overrides,
  };
}

describe("notificationPrefs helpers", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    useNotificationPrefsStore.getState().resetForLogout();
  });

  it("classifies notifications into visits, messages, deals, and kyc", () => {
    expect(
      classifyNotificationCategory(
        makeItem({ title: "Site visit confirmed", target: { kind: "site_visit", id: "v1" } })
      )
    ).toBe("visits");
    expect(
      classifyNotificationCategory(
        makeItem({ title: "New message", target: { kind: "inquiry", id: "i1" } })
      )
    ).toBe("messages");
    expect(
      classifyNotificationCategory(
        makeItem({ title: "Counter offer received", target: { kind: "deal", id: "d1" } })
      )
    ).toBe("deals");
    expect(
      classifyNotificationCategory(
        makeItem({ title: "KYC approved", target: { kind: "listings", id: "l1" } })
      )
    ).toBe("kyc");
  });

  it("enforces per-category alert preferences accurately", () => {
    const visit = makeItem({ title: "Visit code verified", target: { kind: "site_visit", id: "v1" } });
    const msg = makeItem({ title: "New message", target: { kind: "inquiry", id: "i1" } });

    expect(isNotificationCategoryAllowed(visit, DEFAULT_ALERT_PREFS)).toBe(true);
    expect(isNotificationCategoryAllowed(visit, { ...DEFAULT_ALERT_PREFS, visits: false })).toBe(false);
    expect(isNotificationCategoryAllowed(msg, { ...DEFAULT_ALERT_PREFS, visits: false })).toBe(true);
    expect(isNotificationCategoryAllowed(msg, { ...DEFAULT_ALERT_PREFS, messages: false })).toBe(false);
  });

  it("filters notifications strictly to the last 5 days", () => {
    const now = Date.UTC(2026, 11, 19, 10, 0, 0);
    const fourDaysAgo = new Date(now - 4 * 24 * 60 * 60 * 1000).toISOString();
    const fiveDaysExact = new Date(now - 5 * 24 * 60 * 60 * 1000).toISOString();
    const sixDaysAgo = new Date(now - 6 * 24 * 60 * 60 * 1000).toISOString();

    expect(isWithinNotificationWindow(fourDaysAgo, now)).toBe(true);
    expect(isWithinNotificationWindow(fiveDaysExact, now)).toBe(true);
    expect(isWithinNotificationWindow(sixDaysAgo, now)).toBe(false);
    expect(isWithinNotificationWindow("invalid-date", now)).toBe(false);
  });

  it("normalizes partial or invalid preference objects to safe boolean defaults", () => {
    expect(normalizeAlertPrefs({ messages: false, push: "yes" as unknown as boolean })).toEqual({
      visits: true,
      messages: false,
      deals: true,
      kyc: true,
      push: true,
    });
  });

  it("hydrates preferences from backend, saves optimistically, and rolls back on failure", async () => {
    vi.spyOn(notificationService, "getPreferences").mockResolvedValue({
      visits: true,
      messages: false,
      deals: true,
      kyc: true,
      push: true,
    });

    await useNotificationPrefsStore.getState().hydrateFromServer("user-1");
    expect(useNotificationPrefsStore.getState().prefs.messages).toBe(false);
    expect(useNotificationPrefsStore.getState().hydratedForUser).toBe("user-1");

    const updateSpy = vi.spyOn(notificationService, "updatePreferences").mockResolvedValue({
      visits: true,
      messages: false,
      deals: false,
      kyc: true,
      push: true,
    });
    useNotificationPrefsStore.getState().setPref("deals", false);
    expect(useNotificationPrefsStore.getState().prefs.deals).toBe(false);
    await Promise.resolve();
    await Promise.resolve();
    expect(updateSpy).toHaveBeenCalledWith({ deals: false });

    updateSpy.mockRejectedValueOnce(new Error("network down"));
    useNotificationPrefsStore.getState().setPref("kyc", false);
    expect(useNotificationPrefsStore.getState().prefs.kyc).toBe(false);
    await new Promise((r) => setTimeout(r, 10));
    expect(useNotificationPrefsStore.getState().prefs.kyc).toBe(true);
    expect(useNotificationPrefsStore.getState().syncError).toBeTruthy();

    useNotificationPrefsStore.getState().resetForLogout();
    expect(useNotificationPrefsStore.getState().prefs).toEqual(DEFAULT_ALERT_PREFS);
    expect(useNotificationPrefsStore.getState().hydratedForUser).toBeUndefined();
  });
});
