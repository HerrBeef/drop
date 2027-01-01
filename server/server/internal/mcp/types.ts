import type { APITokenMode } from "~/prisma/client/enums";

/**
 * MCP tool profiles. System tokens map to "admin", User tokens map to "user".
 * Client tokens and browser sessions are always rejected for MCP.
 */
export type McpProfile = "admin" | "user";

/**
 * Risk classification for MCP tools. Determines whether human approval
 * is required before execution.
 */
export type McpRiskClass = "read" | "reversible-write" | "high-impact-write";

/**
 * Approval policy for a tool.
 */
export type McpApprovalPolicy = "none" | "required";

/**
 * An authenticated MCP principal, resolved from a dedicated API token.
 */
export interface McpPrincipal {
  /** The profile this principal maps to. */
  profile: McpProfile;
  /** The APIToken mode that was presented. */
  tokenMode: APITokenMode;
  /** The database ID of the token used to authenticate. */
  tokenId: string;
  /** The user ID for User-mode tokens; undefined for System tokens. */
  userId?: string;
  /** The ACLs granted to this token (without the user:/system: prefix). */
  acls: string[];
}

/**
 * Metadata recorded in the audit log for every MCP tool call.
 * Never contains raw tokens, secrets, or personal data.
 */
export interface McpAuditMetadata {
  principalType: McpProfile;
  tokenId: string;
  tool: string;
  requestId: string;
  outcome: "success" | "error" | "denied";
  /** Sanitized change metadata — never raw input or secret values. */
  changeMetadata?: Record<string, unknown>;
}

/**
 * Definition of a single MCP tool in the registry.
 */
export interface McpToolDefinition<TInput = unknown, TOutput = unknown> {
  /** Unique tool name, e.g. "instance_status". */
  name: string;
  /** Human-readable description shown to the LLM. */
  description: string;
  /** Which profile can discover and invoke this tool. */
  profile: McpProfile;
  /** ACL required on the token (without prefix), e.g. "mcp:access". */
  requiredAcl: string;
  /** Risk classification driving approval requirements. */
  riskClass: McpRiskClass;
  /** Whether explicit human approval is required before execution. */
  approvalPolicy: McpApprovalPolicy;
  /** Maximum calls per minute for this tool. */
  rateLimitPerMinute: number;
  /** Maximum result size in bytes. */
  maxResultBytes: number;
  /** Audit event name recorded on every invocation. */
  auditEvent: string;
  /** Input schema as an arktype definition. */
  inputSchema: unknown;
  /** The handler that executes the tool via shared domain services. */
  handler: (principal: McpPrincipal, input: TInput) => Promise<TOutput>;
}
