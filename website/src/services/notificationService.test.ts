import { afterEach, describe, expect, it, vi } from "vitest";
import api from "./authService";
import {
  formatNotificationTime,
  notificationInitials,
  notificationService,
  resolveNotificationRoute,
} from "./notificationService";

describe("notificationService helpers", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  it("maps every notification target kind to the matching website route", () => {
    expect(resolveNotificationRoute({ kind: "inquiry", id: "inq123" }, "user")).toBe(
      "/messages?inquiryId=inq123"
    );
    expect(resolveNotificationRoute({ kind: "deal", id: "deal456" }, "user")).toBe(
      "/deal/deal456"
    );
    expect(resolveNotificationRoute({ kind: "property", id: "prop789" }, "user")).toBe(
      "/property/prop789"
    );
    expect(resolveNotificationRoute({ kind: "property", id: "prop789" }, "advisor")).toBe(
      "/verification/prop789"
    );
    expect(resolveNotificationRoute({ kind: "property", id: "prop789" }, "verifier")).toBe(
      "/verification/prop789"
    );
    expect(resolveNotificationRoute({ kind: "property", id: "prop789" }, "admin")).toBe(
      "/verification/prop789"
    );
    expect(resolveNotificationRoute({ kind: "kyc", id: "u001" }, "user")).toBe("/kyc");
    expect(resolveNotificationRoute({ kind: "verifier_kyc", id: "u001" }, "verifier")).toBe(
      "/verifier/kyc"
    );
    expect(resolveNotificationRoute({ kind: "verifier_kyc", id: "u001" }, "admin")).toBe(
      "/verifier/kyc"
    );
    expect(resolveNotificationRoute({ kind: "verifier_kyc", id: "u001" }, "user")).toBe("/kyc");
    expect(resolveNotificationRoute({ kind: "site_visit", id: "vis001" }, "advisor")).toBe(
      "/visits/vis001"
    );
    expect(resolveNotificationRoute({ kind: "listings", id: "lst002" }, "user")).toBe(
      "/my-properties"
    );
    expect(resolveNotificationRoute({ kind: "listings", id: "lst002" }, "advisor")).toBe(
      "/verification/lst002"
    );
    expect(resolveNotificationRoute({ kind: "listings", id: "lst002" }, "verifier")).toBe(
      "/verification/lst002"
    );
    expect(resolveNotificationRoute({ kind: "listings", id: "lst002" }, "admin")).toBe(
      "/verification/lst002"
    );
    expect(resolveNotificationRoute(null, "user")).toBeNull();
  });

  it("extracts up to two uppercase initials", () => {
    expect(notificationInitials("Ravi Verma")).toBe("RV");
    expect(notificationInitials("Anita")).toBe("A");
    expect(notificationInitials("  Suresh   Kumar  Patel ")).toBe("SK");
    expect(notificationInitials("")).toBe("");
    expect(notificationInitials(undefined)).toBe("");
  });

  it("formats recent timestamps in English and Hindi", () => {
    const now = Date.UTC(2026, 11, 19, 10, 0, 0);
    expect(formatNotificationTime(new Date(now - 20_000).toISOString(), "en", now)).toBe(
      "Just now"
    );
    expect(formatNotificationTime(new Date(now - 20_000).toISOString(), "hi", now)).toBe(
      "अभी"
    );
    expect(formatNotificationTime(new Date(now - 5 * 60_000).toISOString(), "en", now)).toMatch(
      /5/
    );
    expect(formatNotificationTime(new Date(now - 2 * 60 * 60_000).toISOString(), "en", now)).toMatch(
      /2/
    );
    expect(formatNotificationTime("not-a-date", "en", now)).toBe("");
  });

  it("chunks markAllRead payloads into batches of at most 200 IDs", async () => {
    const patchSpy = vi
      .spyOn(api, "patch")
      .mockImplementation(async (_url, body: any) => ({
        data: { modifiedCount: Array.isArray(body?.ids) ? body.ids.length : 0 },
      }) as any);

    expect(await notificationService.markAllRead([])).toBe(0);
    expect(patchSpy).not.toHaveBeenCalled();

    const ids = Array.from({ length: 450 }, (_, i) => `id-${i}`);
    const total = await notificationService.markAllRead(ids);
    expect(total).toBe(450);
    expect(patchSpy).toHaveBeenCalledTimes(3);
    expect((patchSpy.mock.calls[0][1] as { ids: string[] }).ids).toHaveLength(200);
    expect((patchSpy.mock.calls[1][1] as { ids: string[] }).ids).toHaveLength(200);
    expect((patchSpy.mock.calls[2][1] as { ids: string[] }).ids).toHaveLength(50);

    // Partial chunk failure: reports first chunk immediately via onChunkSuccess before throwing on chunk 2.
    patchSpy.mockReset();
    patchSpy
      .mockResolvedValueOnce({ data: { modifiedCount: 200 } } as any)
      .mockRejectedValueOnce(new Error("batch 2 failed"));
    const confirmed: string[] = [];
    await expect(
      notificationService.markAllRead(ids, {
        onChunkSuccess: (chunkIds) => confirmed.push(...chunkIds),
      })
    ).rejects.toThrow("batch 2 failed");
    expect(confirmed).toHaveLength(200);
    expect(confirmed[0]).toBe("id-0");
    expect(confirmed[199]).toBe("id-199");
  });
});
