import type { McpPrincipal, McpToolDefinition } from "./types";
import mcpAuthenticator from "./auth";

/**
 * Registry of all MCP tools. Each entry declares its schema, profile,
 * required ACL, risk class, rate limits, approval policy, and audit metadata.
 *
 * Tools are registered here and become discoverable/invocable through the
 * MCP endpoint (added in a later phase). The registry is the single source
 * of truth for tool metadata — transport layers must not duplicate it.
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
   * during discovery.
   */
  async invoke(
    principal: McpPrincipal,
    name: string,
    input: unknown,
  ): Promise<unknown> {
    const tool = this.tools.get(name);
    if (!tool) {
      throw new Error(`Unknown MCP tool: ${name}`);
    }

    const allowed = mcpAuthenticator.authorize(
      principal,
      tool.profile,
      tool.requiredAcl,
    );
    if (!allowed) {
      throw new Error(`Access denied for MCP tool: ${name}`);
    }

    return tool.handler(principal, input);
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
