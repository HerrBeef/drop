import * as jose from "jose";
import { systemConfig } from "../config/sys-conf";

const JWT_ALGORITHM = "HS256";
const JWT_ISSUER = "drop-session";

export interface SessionTokenPayload {
  sid: string;
}

function getSigningKey(): Uint8Array {
  const secret = systemConfig.getSessionSecret();
  return new TextEncoder().encode(secret);
}

/**
 * Signs a session ID into a JWT token.
 * The token contains only the session ID and standard claims (iss, exp, iat).
 * Session data remains server-side in the database.
 */
export async function signSessionToken(
  sessionId: string,
  expiresAt: Date,
): Promise<string> {
  const key = getSigningKey();
  return await new jose.SignJWT({ sid: sessionId })
    .setProtectedHeader({ alg: JWT_ALGORITHM })
    .setIssuer(JWT_ISSUER)
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(key);
}

/**
 * Verifies a JWT session token and returns the session ID.
 * Returns undefined if the token is invalid, expired, or tampered with.
 */
export async function verifySessionToken(
  token: string,
): Promise<string | undefined> {
  try {
    const key = getSigningKey();
    const { payload } = await jose.jwtVerify(token, key, {
      issuer: JWT_ISSUER,
      algorithms: [JWT_ALGORITHM],
    });

    const sid = (payload as unknown as SessionTokenPayload).sid;
    if (typeof sid !== "string" || sid.length === 0) {
      return undefined;
    }

    return sid;
  } catch {
    return undefined;
  }
}

/**
 * Checks if a token string looks like a JWT (has 3 dot-separated segments).
 * Used to distinguish JWT tokens from legacy UUID tokens.
 */
export function isJwtToken(token: string): boolean {
  return token.split(".").length === 3;
}

/**
 * Checks if a token string is a valid UUID format.
 * Used to identify legacy session tokens.
 */
export function isUuidToken(token: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    token,
  );
}
