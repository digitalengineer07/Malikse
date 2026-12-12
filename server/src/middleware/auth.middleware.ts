import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { User } from "../models/User.model";
import { performanceMetrics } from "../services/performanceMetrics";

export interface AuthRequest extends Request {
  user?: { id: string; role: string };
  wishlistIds?: string[];
  account?: ReturnType<typeof publicUser>;
  sessionVersion?: number;
}

import { ACCESS_SECRET, publicUser } from "../services/security";
import { generateUniqueAdvisorCode } from "../services/advisorCodeService";

// Concurrent requests from one session share the account read. The entry is
// removed as soon as the query settles, so account changes take effect on the
// next request without a stale authorization cache.
const accountLookups = new Map<string, Promise<any>>();
function accountForSession(id: string, includeWishlist: boolean): Promise<any> {
  // Share reads only when callers need the same fields.
  const key = includeWishlist ? id + ":wishlist" : id;
  const pending = accountLookups.get(key);
  if (pending) return pending;
  const lookup = User.findById(id).select("sessionVersion role passwordHash googleId isSuspended isActive name mobile email advisorCode assignedDistricts isVerifiedIdentity kycStatus demoKycComplete createdAt blockedUsers termsAcceptedAt" + (includeWishlist ? " wishlist" : "")).lean().exec();
  accountLookups.set(key, lookup);
  void lookup.finally(() => { if (accountLookups.get(key) === lookup) accountLookups.delete(key); }).catch(() => {});
  return lookup;
}

/**
 * Verifies the Bearer JWT in the Authorization header.
 * Attaches `req.user` on success.
 */
export async function authenticateRequest(header: string | undefined, requestId?: string, includeWishlist = false) {
  if (!header || !header.startsWith("Bearer ")) {
    return { status: 401, message: "Authentication required. Please sign in as a verified owner to continue." };
  }
  const token = header.slice(7);

  let decoded: { id: string; role: string; sessionVersion?: number };
  try {
    decoded = jwt.verify(token, ACCESS_SECRET, { algorithms: ["HS256"] }) as { id: string; role: string };
    if (typeof decoded.id !== "string" || !/^[a-f0-9]{24}$/i.test(decoded.id)) {
      return { status: 401, message: "Invalid account session" };
    }
  } catch {
    return { status: 401, message: "Session expired or invalid. Please sign in again." };
  }
  try {
    const user = await accountForSession(decoded.id, includeWishlist);
    if (!user) {
      return { status: 401, message: "Account session not found. Please sign in again." };
    }
    if (!user.passwordHash && !user.googleId) {
      return { status: 401, message: "Please sign in with your account credentials" };
    }
    if (decoded.sessionVersion !== (user.sessionVersion ?? 0)) return { status: 401, message: "Session revoked. Please sign in again." };
    if (user.isSuspended) {
      return { status: 403, message: "Your account has been suspended by the administrator." };
    }
    if (user.isActive === false) {
      return { status: 403, message: "Your staff account has been deactivated." };
    }
    if (user.role === "advisor" && !user.advisorCode) {
      try {
        const code = await generateUniqueAdvisorCode();
        await User.updateOne({ _id: user._id }, { $set: { advisorCode: code } });
        (user as any).advisorCode = code;
      } catch (err: any) {
        console.warn("[auth.middleware] Auto-generating advisor code warning:", err?.message);
      }
    }
    return { user: { id: user._id.toString(), role: user.role }, wishlistIds: includeWishlist ? (user.wishlist ?? []).map(String) as string[] : undefined, account: publicUser(user), sessionVersion: user.sessionVersion ?? 0 };
  } catch (error) {
    const cause = error as { name?: string; code?: string | number };
    console.warn(JSON.stringify({
      event: "account_lookup_failed", requestId, errorName: cause?.name, code: cause?.code,
      poolCheckedOut: performanceMetrics.poolCheckedOut, poolFailures: performanceMetrics.poolFailures,
    }));
    return { status: 503, message: "Account service is temporarily unavailable. Please try again." };
  }
}

export async function optionalAuthActor(header: string | undefined, requestId?: string) {
  if (!header || !header.startsWith("Bearer ")) return null;
  const result = await authenticateRequest(header, requestId, false);
  return result.user ?? null;
}

export const authGuard = createAuthGuard(false);
export const wishlistAuthGuard = createAuthGuard(true);

function createAuthGuard(includeWishlist: boolean) {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    const started = performance.now();
    const result = await authenticateRequest(req.headers.authorization, res.locals.requestId, includeWishlist);
    res.locals.authMs = Math.round((performance.now() - started) * 10) / 10;
    if (result.status === 503) res.setHeader("Retry-After", "2");
    if (result.status) return res.status(result.status).json({ message: result.message });
    req.user = result.user;
    req.wishlistIds = result.wishlistIds;
    req.account = result.account;
    req.sessionVersion = result.sessionVersion;
    next();
  };
}

/**
 * RBAC guard — call after authGuard.
 * Usage: roleGuard("admin", "advisor")
 */
export function roleGuard(...roles: string[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ message: "Forbidden: insufficient role" });
    }
    next();
  };
}
