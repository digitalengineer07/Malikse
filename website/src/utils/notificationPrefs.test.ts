import { describe, expect, it } from "vitest";
import {
  DEFAULT_ALERT_PREFS,
  classifyNotificationCategory,
  isNotificationCategoryAllowed,
  isWithinNotificationWindow,
} from "./notificationPrefs";
import type { NotificationItem } from "../services/notificationService";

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
});
