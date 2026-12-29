/**
 * MalikSe — Auth Types
 */

export type UserRole = "user" | "agent" | "advisor" | "verifier" | "admin" | "malikse";

export interface AgentProfile {
  agencyName?: string;
  reraNumber?: string;
  operatingDistricts?: string[];
  experienceYears?: number;
}

export interface UserProfile {
  id: string;
  name: string;
  mobile: string;
  email?: string;
  role: UserRole;
  agentProfile?: AgentProfile;
  advisorCode?: string;
  assignedDistricts?: string[];
  isVerifiedIdentity: boolean;
  demoKycComplete?: boolean;
  kycStatus?: string;
  identityVerificationMode?: "staff" | "demo";
  kycDocuments?: string[];
  createdAt: string;
  hasPassword?: boolean;
  isGoogleUser?: boolean;
  blockedUserIds?: string[];
  termsAcceptedAt?: string | null;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}
