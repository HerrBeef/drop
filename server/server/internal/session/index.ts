import type { H3Event } from "h3";
import type {
  Session,
  SessionSearchTerms,
  SessionProvider,
  SessionWithToken,
} from "./types";
import { randomUUID } from "node:crypto";
import { parse as parseCookies } from "cookie-es";
import type { MinimumRequestObject } from "~/server/h3";
import type { DurationLike } from "luxon";
import { DateTime } from "luxon";
import prisma from "../db/database";
import { systemConfig } from "../config/sys-conf";
import createDBSessionHandler from "./db";
import {
  signSessionToken,
  verifySessionToken,
  isJwtToken,
  isUuidToken,
} from "./jwt";

/*
This implementation may need work.

It exposes an API that should stay static, but there are plenty of opportunities for optimisation/organisation under the hood
*/

// 10 minutes
const SUPERLEVEL_LENGTH = 10 * 60 * 1000;
const PASSWORD_RESET_LENGTH = 10 * 60 * 1000;

export const PASSWORD_RESET_SESSION_KEY = "passwordResetUserId";

const dropTokenCookieName = "headwater-token";
const normalSessionLength: DurationLike = {
  days: 31,
};
const extendedSessionLength: DurationLike = {
  year: 1,
};

type SigninResult = ["signin", "2fa", "fail"][number];
export interface SigninOptions {
  // default value: false
  rememberMe?: boolean;

  // set default session data
  data?: Session["data"];

  // set oidc session data
  oidc?: Session["oidc"];
}

export class SessionHandler {
  private sessionProvider: SessionProvider;

  constructor() {
    this.sessionProvider = createDBSessionHandler();
  }

  async signin(
    h3: H3Event,
    userId: string,
    options?: SigninOptions,
  ): Promise<SigninResult> {
    const mfaCount = await prisma.linkedMFAMec.count({
      where: { userId, enabled: true },
    });

    const rememberMe = options?.rememberMe ?? false;
    const data = options?.data ?? {};
    const oidcData = options?.oidc;

    const expiresAt = this.createExipreAt(rememberMe);

    const token =
      (await this.getSessionToken(h3)) ??
      (await this.createSessionCookie(h3, expiresAt));
    const defaultSession: Session = {
      expiresAt,
      data,
    };
    const session =
      (await this.sessionProvider.getSession(token)) ?? defaultSession;
    const wasAuthenticated = !!session.authenticated;

    // set authenticated session data
    session.authenticated = {
      userId,
      level: session.authenticated?.level ?? 10,
      requiredLevel: mfaCount > 0 ? 20 : 10,
      superleveledExpiry: undefined,
    };
    if (oidcData) session.oidc = oidcData;

    // handle superlevel expiry
    if (
      wasAuthenticated &&
      session.authenticated.level >= session.authenticated.requiredLevel
    ) {
      session.authenticated.superleveledExpiry = Date.now() + SUPERLEVEL_LENGTH;
    }
    const success = await this.sessionProvider.setSession(token, session);
    if (!success) return "fail";

    if (session.authenticated.level < session.authenticated.requiredLevel)
      return "2fa";
    return "signin";
  }

  async mfa(h3: H3Event, amount: number) {
    const token = await this.getSessionToken(h3);
    if (!token)
      throw createError({ statusCode: 403, message: "User not signed in" });
    const session = await this.sessionProvider.getSession(token);
    if (!session || !session.authenticated)
      throw createError({ statusCode: 403, message: "User not signed in" });

    session.authenticated.level += amount;
    await this.sessionProvider.setSession(token, session);
  }

  /**
   * Get a session associated with a request
   * @returns session
   */
  async getSession<T extends SessionWithToken>(request: MinimumRequestObject) {
    const token = await this.getSessionToken(request);
    if (!token) return undefined;

    const session = await this.sessionProvider.getSession<T>(token);
    if (!session) return undefined;

    // if expired session
    if (new Date(session.expiresAt).getTime() < Date.now()) {
      await this.sessionProvider.removeSession(token);
      // Clear the session cookie if we have a full H3Event (with response)
      if ("res" in request) {
        deleteCookie(request as H3Event, dropTokenCookieName);
      }
      return undefined;
    }
    return session;
  }

  async getSessionDataKey<T>(
    request: MinimumRequestObject,
    key: string,
  ): Promise<T | undefined> {
    const token = await this.getSessionToken(request);
    if (!token) return undefined;

    const session = await this.sessionProvider.getSession(token);
    if (!session) return undefined;
    return session.data[key] as T;
  }

  async setSessionDataKey<T>(request: H3Event, key: string, value: T) {
    const expiresAt = this.createExipreAt(true);

    const token =
      (await this.getSessionToken(request)) ??
      (await this.createSessionCookie(request, expiresAt));

    const defaultSession: Session = {
      expiresAt,
      data: {},
    };
    const session =
      (await this.sessionProvider.getSession(token)) ?? defaultSession;
    session.data[key] = value;
    await this.sessionProvider.setSession(token, session);
    return true;
  }

  async deleteSessionDataKey(request: MinimumRequestObject, key: string) {
    const token = await this.getSessionToken(request);
    if (!token) return false;

    const session = await this.sessionProvider.getSession(token);
    if (!session) return false;
    // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
    delete session.data[key];
    await this.sessionProvider.setSession(token, session);
    return true;
  }

  /**
   * Signout session associated with request and deauthenticates it
   * @param request
   * @returns
   */
  async signout(h3: H3Event) {
    const token = await this.getSessionToken(h3);
    if (!token) return false;
    if (!(await this.signoutByToken(token))) return false;
    deleteCookie(h3, dropTokenCookieName);
    return true;
  }

  async startPasswordReset(h3: H3Event, userId: string) {
    const existingToken = await this.getSessionToken(h3);
    if (existingToken && !(await this.signout(h3))) return false;

    const expiresAt = new Date(Date.now() + PASSWORD_RESET_LENGTH);
    const token = await this.createSessionCookie(h3, expiresAt);
    const session = await this.sessionProvider.setSession(token, {
      expiresAt,
      data: { [PASSWORD_RESET_SESSION_KEY]: userId },
    });
    return session !== undefined;
  }

  /**
   * Signout session by token
   * @Note Should only be used in special cases (eg OIDC logout)
   * @param token
   * @returns
   */
  async signoutByToken(token: string) {
    const res = await this.sessionProvider.removeSession(token);
    return res;
  }

  /**
   * Clean up expired sessions
   */
  async cleanupSessions() {
    await this.sessionProvider.cleanupSessions();
  }

  /**
   * Search sessions
   * @param terms search terms
   * @returns found sessions
   */
  async searchSessions(terms: SessionSearchTerms) {
    return await this.sessionProvider.findSessions(terms);
  }

  async getNumberActiveSessions() {
    return this.sessionProvider.getNumberActiveSessions();
  }

  /**
   * Update session info
   * @param token session token
   * @param data new session data
   * @returns success or not
   */
  private async updateSession(token: string, data: Session) {
    return await this.sessionProvider.updateSession(token, data);
  }

  // ---------------------- Private API Below ------------------------

  /**
   * Get session token on a request.
   * Supports both JWT tokens (signed) and legacy UUID tokens.
   * Returns the session ID extracted from the token.
   * @param request
   * @returns session ID or undefined
   */
  async getSessionToken(
    request: MinimumRequestObject | undefined,
  ): Promise<string | undefined> {
    if (!request) throw new Error("Native web request not available");
    const cookieHeader = request.headers.get("Cookie");
    if (!cookieHeader) return undefined;
    const cookies = parseCookies(cookieHeader);
    const cookie = cookies[dropTokenCookieName];
    if (!cookie) return undefined;

    // JWT token: verify signature and extract session ID
    if (isJwtToken(cookie)) {
      return await verifySessionToken(cookie);
    }

    // Legacy UUID token: accept as-is for backward compatibility
    if (isUuidToken(cookie)) {
      return cookie;
    }

    // Unknown token format
    return undefined;
  }

  private createExipreAt(rememberMe: boolean) {
    return DateTime.now()
      .plus(rememberMe ? extendedSessionLength : normalSessionLength)
      .toJSDate();
  }

  /**
   * Creates cookie that represents user session.
   * Issues a signed JWT containing the session ID.
   * @param h3
   * @param expiresAt
   * @returns session ID
   */
  private async createSessionCookie(
    h3: H3Event,
    expiresAt: Date,
  ): Promise<string> {
    const sessionId = randomUUID();
    const token = await signSessionToken(sessionId, expiresAt);
    const externalUrl = systemConfig.getExternalUrl();
    const secureCookie =
      process.env.COOKIE_SECURE !== undefined
        ? process.env.COOKIE_SECURE.toLowerCase() === "true"
        : externalUrl.startsWith("https://");
    setCookie(h3, dropTokenCookieName, token, {
      expires: expiresAt,
      httpOnly: true,
      sameSite: "lax",
      secure: secureCookie,
      path: "/",
    });
    return sessionId;
  }
}

export const sessionHandler = new SessionHandler();
export default sessionHandler;
