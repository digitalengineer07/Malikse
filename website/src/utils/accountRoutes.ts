import type { UserRole } from "../types/auth.types";

export const dashboardRoutes = {
  user: "/dashboard",
  agent: "/dashboard",
  malikse: "/dashboard",
  advisor: "/advisor/dashboard",
  verifier: "/verifier/dashboard",
  admin: "/admin/dashboard",
} as const satisfies Record<UserRole, string>;

export const roleLabels: Record<UserRole, string> = {
  user: "Client",
  agent: "Agent",
  malikse: "MalikSe Team",
  advisor: "Advisor",
  verifier: "Verifier",
  admin: "Admin",
};

function matchesPrefix(cleanPath: string, prefix: string): boolean {
  return cleanPath === prefix || cleanPath.startsWith(prefix + "/");
}

/** True when the current path belongs to the signed-in role's dashboard workspace. */
export function isDashboardRouteActive(pathname: string | null | undefined, role?: UserRole): boolean {
  const cleanPath = (pathname || "/").replace(/\/+$/, "") || "/";
  const dashboardPath = role ? dashboardRoutes[role] : "/dashboard";
  if (matchesPrefix(cleanPath, dashboardPath)) return true;

  if (role === "advisor") {
    return (
      matchesPrefix(cleanPath, "/advisor") ||
      matchesPrefix(cleanPath, "/verification") ||
      matchesPrefix(cleanPath, "/visits")
    );
  }
  if (role === "verifier") {
    return (
      matchesPrefix(cleanPath, "/verifier") ||
      matchesPrefix(cleanPath, "/verification") ||
      matchesPrefix(cleanPath, "/visits")
    );
  }
  if (role === "admin") {
    return (
      matchesPrefix(cleanPath, "/admin") ||
      matchesPrefix(cleanPath, "/verification") ||
      matchesPrefix(cleanPath, "/visits")
    );
  }
  return matchesPrefix(cleanPath, "/visits");
}
