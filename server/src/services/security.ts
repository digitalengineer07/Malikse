import { createHash, randomUUID } from "crypto";
import jwt from "jsonwebtoken";
import type { Request } from "express";

function requiredSecret(name: string) {
  const value = process.env[name]?.trim();
  if (!value || Buffer.byteLength(value) < 32 || ["dev_access_secret", "dev_refresh_secret", "your_access_secret", "your_refresh_secret", "your_access_secret_here", "your_refresh_secret_here"].includes(value)) {
    throw new Error(`Configure ${name} with a private signing secret before starting the server`);
  }
  return value;
}

export const ACCESS_SECRET = requiredSecret("JWT_ACCESS_SECRET");
export const REFRESH_SECRET = requiredSecret("JWT_REFRESH_SECRET");
if (ACCESS_SECRET === REFRESH_SECRET) throw new Error("Access and refresh signing secrets must be different");
export const tokenDigest = (token: string) => createHash("sha256").update(token).digest("hex");
export const accountEnabled = (user: { isSuspended?: boolean; isActive?: boolean }) => !user.isSuspended && user.isActive !== false;
export const kycDemoMode = () => process.env.KYC_DEMO_MODE === "true";
export const identityApproved = (user: { isVerifiedIdentity?: boolean; demoKycComplete?: boolean }) =>
  user.isVerifiedIdentity === true || (kycDemoMode() && user.demoKycComplete === true);
export const refreshExpiry = (token: string) => {
  const payload = jwt.decode(token) as jwt.JwtPayload;
  if (!payload || typeof payload.exp !== "number") throw new Error("Refresh token expiry is required");
  return new Date(payload.exp * 1000);
};
export const publicUser = (user: any) => {
  const hasRealPassword = Boolean(
    user.passwordHash &&
    typeof user.passwordHash === "string" &&
    !user.passwordHash.startsWith("google_oauth") &&
    /^\$2[aby]\$/.test(user.passwordHash)
  );
  return {
    id: user._id.toString(), role: user.role, name: user.name, mobile: user.mobile,
    email: user.email, isVerifiedIdentity: user.isVerifiedIdentity || (kycDemoMode() && user.demoKycComplete === true),
    demoKycComplete: Boolean(kycDemoMode() && user.demoKycComplete),
    kycStatus: user.kycStatus || (user.isVerifiedIdentity ? "approved" : "not_submitted"),
    identityVerificationMode: kycDemoMode() ? "demo" : "staff", createdAt: user.createdAt,
    hasPassword: hasRealPassword,
    isGoogleUser: Boolean(user.googleId),
    advisorCode: user.advisorCode,
    assignedDistricts: user.assignedDistricts || [],
    ...(user.agentProfile ? { agentProfile: user.agentProfile } : {}),
    blockedUserIds: Array.isArray(user.blockedUsers) ? user.blockedUsers.map((id: any) => String(id)) : [],
    termsAcceptedAt: user.termsAcceptedAt || null,
  };
};
export function generateTokens(user: any) {
  const payload = { id: user._id.toString(), role: user.role, sessionVersion: user.sessionVersion ?? 0 };
  return {
    accessToken: jwt.sign(payload, ACCESS_SECRET, { expiresIn: (process.env.JWT_ACCESS_EXPIRES_IN || "15m") as any }),
    refreshToken: jwt.sign(payload, REFRESH_SECRET, { jwtid: randomUUID(), expiresIn: (process.env.JWT_REFRESH_EXPIRES_IN || "30d") as any }),
  };
}

// A configured origin is mandatory behind a production TLS-terminating proxy.
const configuredOrigin = process.env.PUBLIC_API_URL;
let publicOrigin: string | undefined;
if (configuredOrigin) {
  const url = new URL(configuredOrigin);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== '/') throw new Error("PUBLIC_API_URL must be an HTTP(S) origin without a path or credentials");
  if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:') throw new Error("PUBLIC_API_URL must use HTTPS in production");
  publicOrigin = url.origin;
} else if (process.env.NODE_ENV === 'production') {
  throw new Error("Configure PUBLIC_API_URL with the HTTPS API origin in production");
}
export const apiOrigin = (request: Request) => publicOrigin || `${request.protocol}://${request.get('host')}`;
