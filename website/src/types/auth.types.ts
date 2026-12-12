/**
 * MalikSe — Auth Types
 */

export type UserRole = "user" | "advisor" | "verifier" | "admin";

export interface UserProfile {
  id: string;
  name: string;
  mobile: string;
  email?: string;
  role: UserRole;
  isVerifiedIdentity: boolean;
  demoKycComplete?: boolean;
  kycStatus?: string;
  identityVerificationMode?: "staff" | "demo";
  kycDocuments?: string[];
  createdAt: string;
  hasPassword?: boolean;
  isGoogleUser?: boolean;
  advisorCode?: string;
  assignedDistricts?: string[];
  blockedUserIds?: string[];
  termsAcceptedAt?: string | null;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}
