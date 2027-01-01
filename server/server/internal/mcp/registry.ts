import { randomUUID } from "node:crypto";
import type { McpPrincipal, McpToolDefinition } from "./types";
import mcpAuthenticator from "./auth";
import auditHandler from "../audit";
import { AuditEvent } from "../audit/events";

/**
 * Registry of all MCP tools. Each entry declares its schema, profile,
 * required ACL, risk class, rate limits, approval policy, and audit metadata.
 *
 * Tools are registered here and become discoverable/invocable through the
 * MCP endpoint (added in a later phase). The registry is the single source
 * of truth for tool metadata — transport layers must not duplicate it.
 *
 * Every invocation is audited with the principal type, token ID, tool name,
 * request ID, and outcome. Raw tokens, secrets, and input values are never
 * recorded in audit metadata.
 */
export class McpToolRegistry {
  private tools = new Map<string, McpToolDefinition>();

  /**
   * Register a tool definition. Throws if a tool with the same name
   * is already registered.
   */
  register<TInput = unknown, TOutput = unknown>(
    definition: McpToolDefinition<TInput, TOutput>,
  ): void {
    if (this.tools.has(definition.name)) {
      throw new Error(`MCP tool "${definition.name}" is already registered`);
    }
    this.tools.set(definition.name, definition as McpToolDefinition);
  }

  /**
   * Get a tool definition by name.
   */
  get(name: string): McpToolDefinition | undefined {
    return this.tools.get(name);
  }

  /**
   * List all tool definitions visible to the given principal.
   * Filters by profile and ACL — tools the principal cannot access
   * are not advertised.
   */
  listForPrincipal(principal: McpPrincipal): McpToolDefinition[] {
    return Array.from(this.tools.values()).filter(
      (tool) =>
        tool.profile === principal.profile &&
        mcpAuthenticator.hasAcl(principal, tool.requiredAcl),
    );
  }

  /**
   * Reauthorize and invoke a tool. Every call is checked against the
   * principal's profile and ACLs, regardless of what was advertised
   * during discovery. Every call — allowed or denied — is audited.
   */
  async invoke(
    principal: McpPrincipal,
    name: string,
    input: unknown,
  ): Promise<unknown> {
    const requestId = randomUUID();
    const tool = this.tools.get(name);

    if (!tool) {
      // Do not record the caller-controlled tool name — it could contain
      // secrets or personal data. Record only that an unknown tool was tried.
      auditHandler.log(AuditEvent.McpToolDenied, {
        description: "MCP tool call denied: unknown tool.",
        success: false,
        userId: principal.userId,
        metadata: {
          principalType: principal.profile,
          tokenId: principal.tokenId,
          tool: "unknown",
          requestId,
          outcome: "denied",
        },
      });
      throw new Error(`Unknown MCP tool: ${name}`);
    }

    const allowed = mcpAuthenticator.authorize(
      principal,
      tool.profile,
      tool.requiredAcl,
    );
    if (!allowed) {
      auditHandler.log(AuditEvent.McpToolDenied, {
        description: `MCP tool call denied: "${tool.name}" (profile/ACL mismatch).`,
        success: false,
        userId: principal.userId,
        metadata: {
          principalType: principal.profile,
          tokenId: principal.tokenId,
          tool: tool.name,
          requestId,
          outcome: "denied",
        },
      });
      throw new Error(`Access denied for MCP tool: ${name}`);
    }

    try {
      const result = await tool.handler(principal, input);
      auditHandler.log(AuditEvent.McpToolCall, {
        description: `MCP tool "${tool.name}" invoked successfully.`,
        success: true,
        userId: principal.userId,
        metadata: {
          principalType: principal.profile,
          tokenId: principal.tokenId,
          tool: tool.name,
          requestId,
          outcome: "success",
        },
      });
      return result;
    } catch (error) {
      // Do not record raw error messages — they may contain secrets or
      // personal data. Record only the tool name and error category.
      const errorCategory =
        error instanceof Error ? error.constructor.name : "UnknownError";
      auditHandler.log(AuditEvent.McpToolCall, {
        description: `MCP tool "${tool.name}" failed (${errorCategory}).`,
        success: false,
        userId: principal.userId,
        metadata: {
          principalType: principal.profile,
          tokenId: principal.tokenId,
          tool: tool.name,
          requestId,
          outcome: "error",
          errorCategory,
        },
      });
      throw error;
    }
  }

  /**
   * All registered tool names (for diagnostics/testing).
   */
  names(): string[] {
    return Array.from(this.tools.keys());
  }
}

export const mcpToolRegistry = new McpToolRegistry();
export default mcpToolRegistry;
