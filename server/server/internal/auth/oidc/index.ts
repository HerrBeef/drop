import { createHash, randomBytes, randomUUID } from "crypto";
import prisma from "../../db/database";
import type { UserModel } from "~/prisma/client/models";
import { AuthMec } from "~/prisma/client/enums";
import objectHandler from "../../objects";
import type { Readable } from "stream";
import * as jdenticon from "jdenticon";
import { systemConfig } from "../../config/sys-conf";
import { logger } from "~/server/internal/logging";
import { type } from "arktype";
import * as jose from "jose";
// import { inspect } from "util";
import sessionHandler from "../../session";
import type { SessionSearchTerms } from "../../session/types";
import { queryParamBuilder } from "../../utils/query";
import { encryptToken, decryptToken } from "./token-crypto";

// Schema for OIDC well-known configuration
const OIDCWellKnownV1 = type({
  issuer: "string",
  authorization_endpoint: "string.url.parse",
  token_endpoint: "string.url.parse",
  userinfo_endpoint: "string.url.parse",
  jwks_uri: "string.url.parse",
  scopes_supported: "string[]",
  "registration_endpoint?": "string.url.parse",
});

// Represents required OIDC configuration
type OIDCConfiguration = typeof OIDCWellKnownV1.infer;

const OIDCRegistrationResponseV1 = type({
  client_id: "string",
  client_secret: "string",
  "token_endpoint_auth_method?": "string",
});

async function registerOIDCClient(
  registrationEndpoint: URL,
  redirectUrl: URL,
  registrationToken: string,
) {
  const response = await $fetch<unknown>(registrationEndpoint.toString(), {
    method: "POST",
    headers: { Authorization: `Bearer ${registrationToken}` },
    body: {
      client_name: "Headwater",
      redirect_uris: [redirectUrl.toString()],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "client_secret_post",
    },
  });
  const registration = OIDCRegistrationResponseV1(response);
  if (registration instanceof type.errors) {
    throw new Error(
      `Failed to parse OIDC registration response: ${registration.summary}`,
    );
  }
  if (
    registration.token_endpoint_auth_method &&
    registration.token_endpoint_auth_method !== "client_secret_post"
  ) {
    throw new Error(
      "OIDC dynamic registration must use client_secret_post authentication",
    );
  }

  return {
    clientId: registration.client_id,
    clientSecret: registration.client_secret,
  };
}

interface OIDCAuthSessionOptions {
  redirect: string | undefined;
}

interface OIDCAuthSessionClaims {
  iss: string;
  sub?: string;
  sid?: string;
  /** Encrypted refresh token for token renewal */
  refreshToken?: string;
  /** Unix timestamp (ms) when the access token expires */
  accessTokenExpiry?: number;
}

interface OIDCAuthSession {
  redirectUrl: string;
  callbackUrl: string;
  state: string;
  codeVerifier: string | undefined;
  options: OIDCAuthSessionOptions;
  claims: OIDCAuthSessionClaims;
}

interface OIDCUserInfo {
  sub: string;
  name?: string;
  preferred_username?: string;
  picture?: string;
  email?: string;
  groups?: Array<string>;
}

type OIDCUrlKey = Exclude<
  keyof OIDCConfiguration,
  "scopes_supported" | "registration_endpoint"
>;

/**
 * @see https://openid.net/specs/openid-connect-core-1_0.html#TokenResponse
 * @see https://www.rfc-editor.org/rfc/rfc6749.html#section-5.1
 */
const OIDCTokenResponseV1 = type({
  access_token: "string",
  token_type: "string",
  expires_in: "number?",
  refresh_token: "string?",
  scope: "string?",
  id_token: "string",
});

/**
 * @see https://openid.net/specs/openid-connect-core-1_0.html#IDToken
 */
const OIDCIDTokenV1 = type({
  iss: "string",
  sub: "string",
  aud: "string | string[]",
  exp: "number",
  iat: "number",

  auth_time: "number?",
  nonce: "string?",
  acr: "string?",
  amr: "string[]?",
  azp: "string?",

  // see: https://openid.net/specs/openid-connect-backchannel-1_0.html#BCSupport
  // and: https://openid.net/specs/openid-connect-rpinitiated-1_0.html#RPLogout
  sid: "string?", // session ID
});

/**
 * @see https://openid.net/specs/openid-connect-backchannel-1_0-final.html#LogoutToken
 */
const OIDCLogoutTokenV1 = type({
  iss: "string",
  sub: "string?",
  aud: "string | string[]",
  iat: "number",
  jti: "string",
  events: type({
    "http://schemas.openid.net/event/backchannel-logout": "object",
  }),
  sid: "string?", // session ID
});

export interface OIDCAuthMekCredentialsV1 {
  // only optional for compatibility with older versions
  iss?: string;
  sub: string;
}

export class OIDCManager {
  private oidcConfiguration: OIDCConfiguration;
  private clientId: string;
  private clientSecret: string;
  private externalUrl: URL;
  private redirectUrl: URL;

  private userGroup?: string = process.env.OIDC_USER_GROUP;
  private adminGroup?: string = process.env.OIDC_ADMIN_GROUP;
  private usernameClaim: keyof OIDCUserInfo =
    (process.env.OIDC_USERNAME_CLAIM as keyof OIDCUserInfo) ??
    "preferred_username";

  private signinStateTable: { [key: string]: OIDCAuthSession } = {};

  /**
   * Util to fetch JWKS for verifying tokens
   * @see https://github.com/panva/jose/blob/main/docs/jwks/remote/functions/createRemoteJWKSet.md
   */
  private JWKS: ReturnType<typeof jose.createRemoteJWKSet>;

  private constructor(
    oidcConfiguration: OIDCConfiguration,
    clientId: string,
    clientSecret: string,
    externalUrl: URL,
  ) {
    this.oidcConfiguration = oidcConfiguration;
    this.clientId = clientId;
    this.clientSecret = clientSecret;
    this.externalUrl = externalUrl;

    this.JWKS = jose.createRemoteJWKSet(this.oidcConfiguration.jwks_uri);
    this.redirectUrl = new URL(
      `${this.externalUrl.toString()}api/v1/auth/oidc/callback`,
    );
  }

  static async create() {
    if (!systemConfig.shouldOidcRequireHttps()) {
      logger.warn(
        "Disabling HTTPS requirement for OIDC provider, not recommened in production enviroments",
      );
    }

    const wellKnownUrlString = process.env.OIDC_WELLKNOWN as string | undefined;
    const scopes = process.env.OIDC_SCOPES as string | undefined;
    let configuration: OIDCConfiguration;
    if (wellKnownUrlString) {
      const wellKnownUrl = new URL(wellKnownUrlString);
      if (systemConfig.shouldOidcRequireHttps() && !isHttps(wellKnownUrl)) {
        throw new Error("OIDC_WELLKNOWN URL must use HTTPS");
      }

      const response = await $fetch<unknown>(wellKnownUrl.toString());
      const wellKnown = OIDCWellKnownV1(response);
      if (wellKnown instanceof type.errors) {
        throw new Error(
          `Failed to parse OIDC well-known configuration: ${wellKnown.summary}`,
        );
      }

      if (scopes) {
        wellKnown.scopes_supported = scopes.split(",");
      } else if (!wellKnown.scopes_supported) {
        throw new Error(
          "OIDC_SCOPES environment variable required if not provided by well-known configuration",
        );
      }

      if (!wellKnown.userinfo_endpoint) {
        throw new Error(
          "OIDC_USERINFO environment variable required if not provided by well-known configuration",
        );
      }

      configuration = {
        authorization_endpoint: wellKnown.authorization_endpoint,
        token_endpoint: wellKnown.token_endpoint,
        userinfo_endpoint: wellKnown.userinfo_endpoint,
        scopes_supported: wellKnown.scopes_supported,
        issuer: wellKnown.issuer,
        jwks_uri: wellKnown.jwks_uri,
        registration_endpoint: wellKnown.registration_endpoint,
      };
    } else {
      const authorizationEndpoint = process.env.OIDC_AUTHORIZATION as
        | string
        | undefined;
      const tokenEndpoint = process.env.OIDC_TOKEN as string | undefined;
      const userinfoEndpoint = process.env.OIDC_USERINFO as string | undefined;
      const issuer = process.env.OIDC_ISSUER as string | undefined;
      const jwksEndpoint = process.env.OIDC_JWKS as string | undefined;

      if (
        !authorizationEndpoint ||
        !tokenEndpoint ||
        !userinfoEndpoint ||
        !scopes ||
        !issuer ||
        !jwksEndpoint
      ) {
        const debugObject = {
          OIDC_AUTHORIZATION: authorizationEndpoint,
          OIDC_TOKEN: tokenEndpoint,
          OIDC_USERINFO: userinfoEndpoint,
          OIDC_SCOPES: scopes,
          OIDC_ISSUER: issuer,
          OIDC_JWKS: jwksEndpoint,
        };
        throw new Error(
          "Missing all necessary OIDC configuration: \n" +
            Object.entries(debugObject)
              .map(([k, v]) => `  ${k}: ${v}`)
              .join("\n"),
        );
      }

      configuration = {
        authorization_endpoint: new URL(authorizationEndpoint),
        token_endpoint: new URL(tokenEndpoint),
        userinfo_endpoint: new URL(userinfoEndpoint),
        scopes_supported: scopes.split(","),
        issuer: issuer,
        jwks_uri: new URL(jwksEndpoint),
      };
    }

    if (!configuration)
      throw new Error("OIDC try to init without configuration");

    if (systemConfig.shouldOidcRequireHttps()) {
      const endpoints: OIDCUrlKey[] = [
        "authorization_endpoint",
        "token_endpoint",
        "userinfo_endpoint",
        "issuer",
        "jwks_uri",
      ];

      for (const endpoint of endpoints) {
        if (!isHttps(configuration[endpoint])) {
          throw new Error(`OIDC ${endpoint} is not using HTTPS`);
        }
      }
      if (
        configuration.registration_endpoint &&
        !isHttps(configuration.registration_endpoint)
      ) {
        throw new Error("OIDC registration_endpoint is not using HTTPS");
      }
    }

    const configuredClientId = process.env.OIDC_CLIENT_ID as string | undefined;
    const configuredClientSecret = process.env.OIDC_CLIENT_SECRET as
      | string
      | undefined;
    const externalUrl = new URL(systemConfig.getExternalUrl());

    let credentials: { clientId: string; clientSecret: string };
    if (configuredClientId && configuredClientSecret) {
      credentials = {
        clientId: configuredClientId,
        clientSecret: configuredClientSecret,
      };
    } else {
      if (configuredClientId || configuredClientSecret) {
        throw new Error(
          "OIDC_CLIENT_ID and OIDC_CLIENT_SECRET must be provided together",
        );
      }

      const registrationEndpoint = configuration.registration_endpoint;
      const registrationToken = process.env.OIDC_REGISTRATION_TOKEN;
      if (!registrationEndpoint || !registrationToken) {
        throw new Error(
          "Missing client ID or secret for OIDC; set OIDC_REGISTRATION_TOKEN to use dynamic registration",
        );
      }

      const redirectUrl = new URL(
        `${externalUrl.toString()}api/v1/auth/oidc/callback`,
      );
      credentials = await registerOIDCClient(
        registrationEndpoint,
        redirectUrl,
        registrationToken,
      );
    }

    return new OIDCManager(
      configuration,
      credentials.clientId,
      credentials.clientSecret,
      externalUrl,
    );
  }

  generateConfiguration() {
    return {
      authorizationUrl: this.oidcConfiguration.authorization_endpoint,
      scopes: this.oidcConfiguration.scopes_supported.join(", "),
      adminGroup: this.adminGroup,
      usernameClaim: this.usernameClaim,
      externalUrl: this.externalUrl,
    };
  }

  generateAuthSession(options?: OIDCAuthSessionOptions): OIDCAuthSession {
    const stateKey = randomUUID();
    let codeVerifier: string | undefined;
    let codeChallenge: string | undefined;
    if (systemConfig.shouldOidcUsePkce()) {
      codeVerifier = randomBytes(32).toString("base64url");
      codeChallenge = createHash("sha256")
        .update(codeVerifier)
        .digest("base64url");
    }

    const normalisedUrl = new URL(
      this.oidcConfiguration.authorization_endpoint,
    ).toString();

    const authParams: { [key: string]: string | undefined } = {
      client_id: this.clientId,
      redirect_uri: this.redirectUrl.toString(),
      state: stateKey,
      response_type: "code",
      scope: this.oidcConfiguration.scopes_supported.join(" "),
      code_challenge: codeChallenge,
      code_challenge_method: codeChallenge && "S256",
    };
    const queryParams = queryParamBuilder(authParams);

    const finalUrl = `${normalisedUrl}?${queryParams}`;

    const session: OIDCAuthSession = {
      redirectUrl: finalUrl,
      callbackUrl: this.redirectUrl.toString(),
      state: stateKey,
      codeVerifier,
      options: options ?? { redirect: undefined },
      claims: {
        iss: this.oidcConfiguration.issuer.toString(),
      },
    };
    this.signinStateTable[stateKey] = session;
    return session;
  }

  async authorize(
    code: string,
    state: string,
  ): Promise<
    | {
        user: UserModel;
        options: OIDCAuthSessionOptions;
        claims: OIDCAuthSessionClaims;
      }
    | string
  > {
    const session = this.signinStateTable[state];
    if (!session) return "Invalid state parameter";

    const tokenEndpoint = this.oidcConfiguration.token_endpoint.toString();
    const userinfoEndpoint =
      this.oidcConfiguration.userinfo_endpoint.toString();

    const requestBody = new URLSearchParams(
      queryParamBuilder({
        client_id: this.clientId,
        client_secret: this.clientSecret,
        grant_type: "authorization_code",
        code: code,
        redirect_uri: session.callbackUrl,
        scope: this.oidcConfiguration.scopes_supported.join(","),
        code_verifier: session.codeVerifier,
      }),
    );

    try {
      const rawTokenResponse = await $fetch<unknown>(tokenEndpoint, {
        body: requestBody,
        method: "POST",
      });
      const tokenResponse = OIDCTokenResponseV1(rawTokenResponse);
      if (tokenResponse instanceof type.errors) {
        logger.error(`Invalid OIDC token response: ${tokenResponse.summary}`);
        return "Invalid token response from identity provider.";
      }

      const idTokenRaw = await jose.jwtVerify(
        tokenResponse.id_token,
        this.JWKS,
        {
          audience: this.clientId,
          issuer: this.oidcConfiguration.issuer.toString(),
        },
      );
      const idToken = OIDCIDTokenV1(idTokenRaw.payload);
      if (idToken instanceof type.errors) {
        logger.error(`Invalid OIDC ID token: ${idToken.summary}`);
        return "Invalid ID token from identity provider.";
      }

      const userinfo = await $fetch<OIDCUserInfo>(userinfoEndpoint, {
        headers: {
          Authorization: `${tokenResponse.token_type} ${tokenResponse.access_token}`,
        },
      });

      const userOrError = await this.fetchOrCreateUser(userinfo);

      if (typeof userOrError === "string") return userOrError;

      const claims: OIDCAuthSessionClaims = {
        iss: idToken.iss,
      };
      if (idToken.sub) claims.sub = idToken.sub;
      if (idToken.sid) claims.sid = idToken.sid;

      // Store refresh token (encrypted) and access token expiry for future renewal
      if (tokenResponse.refresh_token) {
        claims.refreshToken = encryptToken(tokenResponse.refresh_token);
      }
      if (tokenResponse.expires_in) {
        claims.accessTokenExpiry = Date.now() + tokenResponse.expires_in * 1000;
      }

      return {
        user: userOrError,
        options: session.options,
        claims,
      };
    } catch (e) {
      logger.error(e);
      return `Request to identity provider failed: ${e}`;
    }
  }

  /**
   * Refreshes an OIDC access token using a refresh token.
   * Returns the new token response or undefined if refresh fails.
   *
   * @param encryptedRefreshToken - AES-256-GCM encrypted refresh token
   * @returns New token response with access_token, refresh_token, expires_in
   */
  async refreshTokens(
    encryptedRefreshToken: string,
  ): Promise<typeof OIDCTokenResponseV1.infer | undefined> {
    const refreshToken = decryptToken(encryptedRefreshToken);
    if (!refreshToken) {
      logger.warn("Failed to decrypt refresh token");
      return undefined;
    }

    const tokenEndpoint = this.oidcConfiguration.token_endpoint.toString();

    const requestBody = new URLSearchParams(
      queryParamBuilder({
        client_id: this.clientId,
        client_secret: this.clientSecret,
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        scope: this.oidcConfiguration.scopes_supported.join(","),
      }),
    );

    try {
      const rawTokenResponse = await $fetch<unknown>(tokenEndpoint, {
        body: requestBody,
        method: "POST",
      });
      const tokenResponse = OIDCTokenResponseV1(rawTokenResponse);
      if (tokenResponse instanceof type.errors) {
        logger.error(
          `Invalid OIDC refresh token response: ${tokenResponse.summary}`,
        );
        return undefined;
      }

      return tokenResponse;
    } catch (e) {
      logger.error({ err: e }, "OIDC token refresh failed");
      return undefined;
    }
  }

  /**
   * Checks if an OIDC session's access token is expired or expiring soon.
   * @param accessTokenExpiry - Unix timestamp (ms) of token expiry
   * @param bufferMs - Refresh this many ms before expiry (default: 5 minutes)
   */
  isTokenExpiring(
    accessTokenExpiry: number,
    bufferMs = 5 * 60 * 1000,
  ): boolean {
    return Date.now() >= accessTokenExpiry - bufferMs;
  }

  async fetchOrCreateUser(userinfo: OIDCUserInfo) {
    const existingAuthMek = await prisma.linkedAuthMec.findFirst({
      where: {
        mec: AuthMec.OpenID,
        version: 1,
        credentials: {
          path: ["sub"],
          equals: userinfo.sub,
        },
      },
      include: {
        user: true,
      },
    });

    if (existingAuthMek) {
      await this.syncUserGroups(existingAuthMek.user.id, userinfo.groups);
      return existingAuthMek.user;
    }

    const username = userinfo[this.usernameClaim]?.toString();
    if (!username)
      return "Invalid username claim in OIDC response: " + this.usernameClaim;

    const isAdmin =
      userinfo.groups !== undefined &&
      this.adminGroup !== undefined &&
      userinfo.groups.includes(this.adminGroup);

    const isUser = this.userGroup
      ? userinfo.groups !== undefined &&
        userinfo.groups.includes(this.userGroup)
      : true;

    if (!(isAdmin || isUser))
      return "Not authorized to access this application.";

    /*
    const takenUsername = await prisma.user.count({
      where: {
        username,
      },
    });

    if (takenUsername > 0)
      return "Username already taken. Please contact your server admin.";
    */

    const creds: OIDCAuthMekCredentialsV1 = {
      iss: this.oidcConfiguration.issuer.toString(),
      sub: userinfo.sub,
    };

    const userId = randomUUID();
    const profilePictureId = randomUUID();

    const picture = userinfo.picture;
    if (picture) {
      await objectHandler.createFromSource(
        profilePictureId,
        async () =>
          await $fetch<Readable>(picture, {
            responseType: "stream",
          }),
        {},
        [`internal:read`, `${userId}:read`],
      );
    } else {
      await objectHandler.createFromSource(
        profilePictureId,
        async () => jdenticon.toPng(userinfo.sub, 256),
        {},
        [`internal:read`, `${userId}:read`],
      );
    }

    const created = await prisma.linkedAuthMec.create({
      data: {
        mec: AuthMec.OpenID,
        version: 1,
        user: {
          connectOrCreate: {
            where: {
              username,
            },
            create: {
              id: userId,
              username,
              email: userinfo.email ?? "",
              displayName: userinfo.name ?? username,
              profilePictureObjectId: profilePictureId,
              admin: isAdmin,
            },
          },
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        credentials: creds as any, // Prisma converts this to the Json type for us
      },
      include: {
        user: true,
      },
    });

    await this.syncUserGroups(created.user.id, userinfo.groups);
    return created.user;
  }

  private async syncUserGroups(
    userId: string,
    oidcGroups: string[] | undefined,
  ) {
    // If the IdP didn't include the groups claim, don't touch membership
    if (oidcGroups === undefined) return;

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return;

    const groupsToSet =
      oidcGroups.length === 0
        ? []
        : (
            await prisma.userGroup.findMany({
              where: { name: { in: oidcGroups } },
              select: { id: true },
            })
          ).map((group: { id: string }) => ({ id: group.id }));

    const data = {
      groups: { set: groupsToSet },
      ...(this.adminGroup !== undefined && {
        admin: oidcGroups.includes(this.adminGroup),
      }),
    };

    // SAFETY: existence verified above via findUnique
    // eslint-disable-next-line drop/no-prisma-delete
    await prisma.user.update({
      where: { id: userId },
      data,
    });
  }

  /**
   * Handle OIDC backchannel logout token
   * @param logout_token
   * @returns
   *
   * @see https://openid.net/specs/openid-connect-backchannel-1_0-final.html#Validation
   */
  async handleLogout(logout_token: string): Promise<boolean> {
    let jwt: jose.JWTVerifyResult<jose.JWTPayload> & jose.ResolvedKey;
    try {
      jwt = await jose.jwtVerify(logout_token, this.JWKS, {
        audience: this.clientId,
        issuer: this.oidcConfiguration.issuer.toString(),
      });
    } catch (e) {
      logger.error({ err: e }, "Failed to verify OIDC logout token");
      return false;
    }

    const token = OIDCLogoutTokenV1(jwt.payload);
    if (token instanceof type.errors) {
      logger.error(
        { summary: token.summary },
        "Invalid OIDC logout token structure",
      );
      return false;
    } else if (!token.sid && !token.sub) {
      logger.error(
        "Invalid OIDC logout token: missing both 'sid' and 'sub' claims",
      );
      return false;
    }

    const searchTerm: SessionSearchTerms = {
      oidc: {
        iss: token.iss,
      },
    };
    if (searchTerm.oidc) {
      if (token.sub) {
        searchTerm.oidc.sub = token.sub;
      }
      if (token.sid) {
        searchTerm.oidc.sid = token.sid;
      }
    }

    const sessions = await sessionHandler.searchSessions(searchTerm);

    const taskQueue = [];
    for (const session of sessions) {
      taskQueue.push(sessionHandler.signoutByToken(session.token));
    }
    await Promise.all(taskQueue);

    return true;
  }
}

function isHttps(url: URL | string): boolean {
  const parsedUrl = typeof url === "string" ? new URL(url) : url;
  if (parsedUrl.protocol === "https:") return true;
  else return false;
}
