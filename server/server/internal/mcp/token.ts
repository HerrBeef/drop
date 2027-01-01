import { createHash, randomBytes } from "node:crypto";
import { APITokenMode } from "~/prisma/client/enums";
import prisma from "../db/database";
import { systemACLs, userACLs } from "../acls";

/**
 * Hash a raw MCP token for storage. Uses SHA-256 — tokens are high-entropy
 * random values, so a fast hash is sufficient and avoids bcrypt/argon2 cost
 * on every request.
 */
export function hashMcpToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

/**
 * Generate a new raw MCP token. Returned to the caller exactly once;
 * only the hash is persisted.
 */
export function generateMcpToken(): string {
  return `hw_mcp_${randomBytes(32).toString("base64url")}`;
}

/**
 * Token presets for MCP access. Each preset defines a named bundle of ACLs
 * that can be selected when provisioning a dedicated MCP token.
 */
export const MCP_TOKEN_PRESETS = {
  "admin-readonly": {
    mode: APITokenMode.System,
    description: "Read-only instance diagnostics and log access for MCP.",
    acls: [
      "mcp:access",
      "runtime-logs:read",
      "task:read",
      "audit:read",
      "maintenance:read",
      "settings:read",
      "game:read",
      "library:read",
      "user:read",
    ],
  },
  "admin-operator": {
    mode: APITokenMode.System,
    description:
      "Operator access for guided configuration and management writes via MCP.",
    acls: [
      "mcp:access",
      "runtime-logs:read",
      "task:read",
      "task:start",
      "audit:read",
      "maintenance:read",
      "settings:update",
      "settings:read",
      "game:read",
      "game:update",
      "library:read",
      "user:read",
    ],
  },
  "user-readonly": {
    mode: APITokenMode.User,
    description:
      "Read-only end-user profile, library, and notification access for MCP.",
    acls: [
      "mcp:access",
      "read",
      "store:read",
      "collections:read",
      "notifications:read",
      "clients:read",
      "sessions:read",
      "audit:read",
      "playtime:read",
    ],
  },
  "user-operator": {
    mode: APITokenMode.User,
    description:
      "End-user write access for preferences, collections, and notifications via MCP.",
    acls: [
      "mcp:access",
      "read",
      "store:read",
      "collections:read",
      "collections:new",
      "collections:delete",
      "collections:add",
      "collections:remove",
      "library:add",
      "library:remove",
      "notifications:read",
      "notifications:mark",
      "notifications:delete",
      "clients:read",
      "clients:revoke",
      "sessions:read",
      "sessions:revoke",
      "audit:read",
      "playtime:read",
      "settings:read",
    ],
  },
} as const;

export type McpTokenPresetName = keyof typeof MCP_TOKEN_PRESETS;

/**
 * Validate that all ACLs in a preset are recognised by the ACL system.
 */
export function validatePresetAcls(presetName: McpTokenPresetName): string[] {
  const preset = MCP_TOKEN_PRESETS[presetName];
  const validAcls = preset.mode === APITokenMode.System ? systemACLs : userACLs;
  const invalid = preset.acls.filter(
    (acl) => (validAcls as readonly string[]).indexOf(acl) === -1,
  );
  return invalid;
}

/**
 * Create a dedicated MCP token. The raw token is returned exactly once;
 * only its SHA-256 hash is persisted. Expiry is mandatory for MCP tokens.
 */
export async function createMcpToken(options: {
  name: string;
  preset: McpTokenPresetName;
  expiresAt: Date;
  userId?: string;
}): Promise<{ id: string; rawToken: string; expiresAt: Date }> {
  const preset = MCP_TOKEN_PRESETS[options.preset];

  const invalid = validatePresetAcls(options.preset);
  if (invalid.length > 0) {
    throw new Error(
      `Preset "${options.preset}" contains invalid ACLs: ${invalid.join(", ")}`,
    );
  }

  if (preset.mode === APITokenMode.User && !options.userId) {
    throw new Error("User-mode MCP tokens require a userId");
  }

  if (options.expiresAt.getTime() <= Date.now()) {
    throw new Error("MCP token expiry must be in the future");
  }

  const rawToken = generateMcpToken();
  const tokenHash = hashMcpToken(rawToken);

  const token = await prisma.aPIToken.create({
    data: {
      mode: preset.mode,
      name: options.name,
      userId: options.userId,
      acls: [...preset.acls],
      expiresAt: options.expiresAt,
      tokenHash,
    },
  });

  return { id: token.id, rawToken, expiresAt: options.expiresAt };
}

/**
 * Revoke an MCP token by its database ID.
 */
export async function revokeMcpToken(tokenId: string): Promise<boolean> {
  const result = await prisma.aPIToken.deleteMany({
    where: { id: tokenId, tokenHash: { not: null } },
  });
  return result.count > 0;
}
