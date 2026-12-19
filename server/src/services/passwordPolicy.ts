export const STAFF_PASSWORD_ROLES = new Set(["admin", "advisor", "verifier"]);

export const USER_MIN_PASSWORD_LENGTH = 6;
export const STAFF_MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_BYTES = 72;

export function isStaffRole(role?: unknown): boolean {
  return typeof role === "string" && STAFF_PASSWORD_ROLES.has(role);
}

export function minPasswordLengthForRole(role?: unknown): number {
  return isStaffRole(role) ? STAFF_MIN_PASSWORD_LENGTH : USER_MIN_PASSWORD_LENGTH;
}

export function validateNewPassword(password: unknown, role?: unknown): string | null {
  const minLength = minPasswordLengthForRole(role);
  if (typeof password !== "string" || password.length < minLength || Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES) {
    return isStaffRole(role)
      ? `Staff passwords must contain at least ${STAFF_MIN_PASSWORD_LENGTH} characters and at most ${MAX_PASSWORD_BYTES} UTF-8 bytes.`
      : `New password must contain at least ${USER_MIN_PASSWORD_LENGTH} characters and at most ${MAX_PASSWORD_BYTES} UTF-8 bytes.`;
  }
  return null;
}
