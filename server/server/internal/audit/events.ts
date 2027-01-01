/**
 * Central registry of all audit event names.
 * Naming convention: colon-delimited namespaces with kebab-case leaf actions.
 * e.g. admin:game:added, account:settings:notifications:marked-read
 */

export const AuditEvent = {
  // Authentication
  AuthSignin: "auth:signin",
  AuthSignout: "auth:signout",
  RegistrationRegister: "registration:register",

  // Admin: Library sources
  AdminLibrarySourceAdd: "admin:library-source:add",
  AdminLibrarySourceDelete: "admin:library-source:delete",
  AdminLibrarySourceEdit: "admin:library-source:edit",
  AdminLibrarySourceAvailabilityChange:
    "admin:library-source:availability-change",

  // Admin: Games
  AdminGameAdded: "admin:game:added",
  AdminGameDeleted: "admin:game:deleted",
  AdminGameStarred: "admin:game:starred",
  AdminGameUnstarred: "admin:game:unstarred",

  // Admin: Game versions
  AdminGameVersionImported: "admin:game-version:imported",
  AdminGameVersionReordered: "admin:game-version:re-ordered",
  AdminGameVersionDeleted: "admin:game-version:deleted",

  // Admin: Metadata
  AdminMetaAddTag: "admin:meta:add-tag",
  AdminMetaDeleteTag: "admin:meta:delete-tag",
  AdminMetaAddCompany: "admin:meta:add-company",
  AdminMetaDeleteCompany: "admin:meta:delete-company",
  AdminMetaEditCompany: "admin:meta:edit-company",

  // Admin: Users
  AdminUsersDelete: "admin:users:delete",
  AdminUsersSendInvitation: "admin:users:send-invitation",
  AdminUsersDeleteInvitation: "admin:users:delete-invitation",
  AdminUsersInvitationExpired: "admin:users:invitation-expired",

  // SCIM provisioning
  ScimUserCreate: "scim:user:create",
  ScimUserUpdate: "scim:user:update",
  ScimUserDelete: "scim:user:delete",
  ScimGroupCreate: "scim:group:create",
  ScimGroupUpdate: "scim:group:update",
  ScimGroupDelete: "scim:group:delete",

  // Admin: Tasks
  AdminTasksRun: "admin:tasks:run",
  AdminTasksAutomaticRun: "admin:tasks:automatic-run",

  // Admin: Settings
  AdminSettingsSave: "admin:settings:save",
  AdminSettingsCreateApiToken: "admin:settings:create-api-token",
  AdminSettingsRevokeApiToken: "admin:settings:revoke-api-token",

  // Admin: Save scripts
  AdminScriptVerify: "admin:script:verify",

  // Admin: News
  AdminNewsAddArticle: "admin:news:add-article",
  AdminNewsDeleteArticle: "admin:news:delete-article",

  // Store
  StoreAddGame: "store:add-game",
  StoreRemoveGame: "store:remove-game",

  // Library
  LibraryAddGameToCollection: "library:add-game-to-collection",
  LibraryRemoveGameFromCollection: "library:remove-game-from-collection",
  LibraryAddCollection: "library:add-collection",
  LibraryDeleteCollection: "library:delete-collection",

  // Account settings: Devices
  AccountSettingsDevicesRevoke: "account:settings:devices:revoke",
  AccountSettingsSessionsRevoke: "account:settings:sessions:revoke",

  // Account settings: Notifications
  AccountSettingsNotificationsDelete: "account:settings:notifications:delete",
  AccountSettingsNotificationsMarkRead:
    "account:settings:notifications:marked-read",
  AccountSettingsNotificationsMarkAllRead:
    "account:settings:notifications:marked-all-read",

  // Account settings: API Tokens
  AccountSettingsTokensCreate: "account:settings:tokens:create",
  AccountSettingsTokensRevoke: "account:settings:tokens:revoke",

  // Account settings: Authorize client
  AccountSettingsAuthorizeClient: "account:settings:authorize-client",

  // MCP (Model Context Protocol)
  McpTokenCreate: "mcp:token:create",
  McpTokenRevoke: "mcp:token:revoke",
  McpToolCall: "mcp:tool:call",
  McpToolDenied: "mcp:tool:denied",
  McpAuthFailed: "mcp:auth:failed",
} as const;

export type AuditEventName = (typeof AuditEvent)[keyof typeof AuditEvent];
