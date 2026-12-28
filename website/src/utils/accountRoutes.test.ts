import { describe, expect, it } from "vitest";
import { isDashboardRouteActive } from "./accountRoutes";

describe("isDashboardRouteActive", () => {
  it("highlights Dashboard for advisor across queue, tasks, verification, and visits", () => {
    expect(isDashboardRouteActive("/advisor/dashboard", "advisor")).toBe(true);
    expect(isDashboardRouteActive("/advisor/properties", "advisor")).toBe(true);
    expect(isDashboardRouteActive("/advisor/properties/", "advisor")).toBe(true);
    expect(isDashboardRouteActive("/advisor/tasks", "advisor")).toBe(true);
    expect(isDashboardRouteActive("/verification/abc123", "advisor")).toBe(true);
    expect(isDashboardRouteActive("/visits", "advisor")).toBe(true);
    expect(isDashboardRouteActive("/search", "advisor")).toBe(false);
    expect(isDashboardRouteActive("/admin/properties", "advisor")).toBe(false);
  });

  it("highlights Dashboard for verifier and admin sub-pages without matching unrelated routes", () => {
    expect(isDashboardRouteActive("/verifier/properties", "verifier")).toBe(true);
    expect(isDashboardRouteActive("/verifier/kyc", "verifier")).toBe(true);
    expect(isDashboardRouteActive("/verification/123", "verifier")).toBe(true);
    expect(isDashboardRouteActive("/admin/properties", "admin")).toBe(true);
    expect(isDashboardRouteActive("/admin/staff/1/history", "admin")).toBe(true);
    expect(isDashboardRouteActive("/messages", "admin")).toBe(false);
  });

  it("keeps user /verification under My Listings rather than Dashboard", () => {
    expect(isDashboardRouteActive("/dashboard", "user")).toBe(true);
    expect(isDashboardRouteActive("/visits/v1", "user")).toBe(true);
    expect(isDashboardRouteActive("/verification/123", "user")).toBe(false);
    expect(isDashboardRouteActive("/my-properties", "user")).toBe(false);
  });
});
