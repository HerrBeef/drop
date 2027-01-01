import { APITokenMode } from "~/prisma/client/enums";
import type { MinimumRequestObject } from "~/server/h3";
import prisma from "../db/database";
import { hashMcpToken } from "./token";
import type { McpPrincipal, McpProfile } from "./types";

/**
 * MCP-specific authenticator.
 *
 * Accepts only dedicated System and User API tokens that:
 *   - were created for MCP use (tokenHash is set, raw secret never stored)
 *   - carry the "mcp:access" ACL
 *   - have a non-null expiry that has not passed
 *   - have not been revoked (row still exists)
 *
 * Client tokens and browser session cookies are always rejected.
 * Every request is authenticated independently — no session state is kept.
 */
class McpAuthenticator {
  private getBearerToken(request: MinimumRequestObject): string | undefined {
    const header = request.headers.get("Authorization");
    if (!header) return undefined;
    const [type, token] = header.split(" ");
    if (type !== "Bearer" || !token) return undefined;
    return token;
  }

  /**
   * Authenticate an MCP request. Returns the principal on success,
   * or undefined if authentication fails for any reason.
   */
  async authenticate(
    request: MinimumRequestObject | undefined,
  ): Promise<McpPrincipal | undefined> {
    if (!request) return undefined;

    // Reject browser session cookies outright — MCP uses Bearer tokens only.
    if (request.headers.get("Cookie")) return undefined;

    const rawToken = this.getBearerToken(request);
    if (!rawToken) return undefined;

    const tokenHash = hashMcpToken(rawToken);

    const token = await prisma.aPIToken.findUnique({
      where: { tokenHash },
    });
    if (!token) return undefined;

    // Reject client tokens — only System and User modes are valid for MCP.
    if (
      token.mode !== APITokenMode.System &&
      token.mode !== APITokenMode.User
    ) {
      return undefined;
    }

    // MCP tokens must have the mcp:access ACL.
    if (!token.acls.includes("mcp:access")) return undefined;

    // Expiry is mandatory for MCP tokens and validated on every request.
    if (!token.expiresAt) return undefined;
    if (token.expiresAt.getTime() <= Date.now()) return undefined;

    // User-mode tokens must reference a valid, enabled user.
    let userId: string | undefined;
    if (token.mode === APITokenMode.User) {
      if (!token.userId) return undefined;
      const user = await prisma.user.findUnique({
        where: { id: token.userId },
        select: { id: true, enabled: true },
      });
      if (!user || !user.enabled) return undefined;
      userId = user.id;
    }

    const profile: McpProfile =
      token.mode === APITokenMode.System ? "admin" : "user";

    return {
      profile,
      tokenMode: token.mode,
      tokenId: token.id,
      userId,
      acls: token.acls,
    };
  }

  /**
   * Check whether the principal's token grants a specific ACL.
   */
  hasAcl(principal: McpPrincipal, acl: string): boolean {
    return principal.acls.includes(acl);
  }

  /**
   * Check whether the principal matches the required profile and holds
   * the required ACL. Used to reauthorize every tool call.
   */
  authorize(
    principal: McpPrincipal,
    requiredProfile: McpProfile,
    requiredAcl: string,
  ): boolean {
    if (principal.profile !== requiredProfile) return false;
    return this.hasAcl(principal, requiredAcl);
  }
}

export const mcpAuthenticator = new McpAuthenticator();
export default mcpAuthenticator;
