import { randomUUID } from "crypto";
import * as jdenticon from "jdenticon";
import prisma from "~/server/internal/db/database";
import objectHandler from "~/server/internal/objects";
import sessionHandler from "~/server/internal/session";
import { systemConfig } from "~/server/internal/config/sys-conf";
import { logger } from "~/server/internal/logging";
import { AuthMec } from "~/prisma/client/enums";
import type { UserModel, UserGroupModel } from "~/prisma/client/models";
import {
  SCIM_SCHEMAS,
  type ScimUser,
  type ScimGroup,
  type ScimPatchOperation,
  type ScimListResponse,
} from "./types";

type UserWithGroups = UserModel & {
  groups: UserGroupModel[];
};

type GroupWithUsers = UserGroupModel & {
  users: UserModel[];
};

export class ScimManager {
  private get baseUrl(): string {
    return `${systemConfig.getExternalUrl()}/scim/v2`;
  }

  // ---------------------------------------------------------------------------
  // Mapping: DB -> SCIM
  // ---------------------------------------------------------------------------

  toScimUser(user: UserWithGroups): ScimUser {
    const location = `${this.baseUrl}/Users/${user.externalId ?? user.id}`;
    return {
      schemas: [SCIM_SCHEMAS.User],
      id: user.externalId ?? user.id,
      externalId: user.externalId ?? undefined,
      userName: user.username,
      displayName: user.displayName,
      name: { formatted: user.displayName },
      emails: user.email ? [{ value: user.email, primary: true }] : [],
      active: user.enabled,
      groups: user.groups.map((g) => ({
        value: g.id,
        display: g.name,
        $ref: `${this.baseUrl}/Groups/${g.id}`,
      })),
      meta: {
        resourceType: "User",
        location,
      },
    };
  }

  toScimGroup(group: GroupWithUsers): ScimGroup {
    return {
      schemas: [SCIM_SCHEMAS.Group],
      id: group.id,
      displayName: group.name,
      members: group.users
        .filter((u) => u.id !== "system")
        .map((u) => ({
          value: u.externalId ?? u.id,
          display: u.username,
          $ref: `${this.baseUrl}/Users/${u.externalId ?? u.id}`,
        })),
      meta: {
        resourceType: "Group",
        location: `${this.baseUrl}/Groups/${group.id}`,
      },
    };
  }

  // ---------------------------------------------------------------------------
  // Users
  // ---------------------------------------------------------------------------

  async listUsers(options: {
    filter?: string;
    startIndex?: number;
    count?: number;
  }): Promise<ScimListResponse<ScimUser>> {
    const startIndex = Math.max(1, options.startIndex ?? 1);
    const count = Math.min(100, Math.max(1, options.count ?? 50));

    const where = this.parseUserFilter(options.filter);

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where: { ...where, id: { not: "system" } },
        include: { groups: true },
        orderBy: { username: "asc" },
        skip: startIndex - 1,
        take: count,
      }),
      prisma.user.count({ where: { ...where, id: { not: "system" } } }),
    ]);

    return {
      schemas: [SCIM_SCHEMAS.ListResponse],
      totalResults: total,
      itemsPerPage: users.length,
      startIndex,
      Resources: users.map((u) => this.toScimUser(u)),
    };
  }

  async getUser(id: string): Promise<ScimUser | undefined> {
    const user = await prisma.user.findFirst({
      where: {
        id: { not: "system" },
        OR: [{ externalId: id }, { id }],
      },
      include: { groups: true },
    });
    if (!user) return undefined;
    return this.toScimUser(user);
  }

  async findUserByUserName(
    userName: string,
  ): Promise<UserWithGroups | undefined> {
    const user = await prisma.user.findFirst({
      where: { username: userName, id: { not: "system" } },
      include: { groups: true },
    });
    return user ?? undefined;
  }

  async createUser(data: {
    userName: string;
    externalId?: string;
    displayName?: string;
    email?: string;
    active?: boolean;
  }): Promise<ScimUser> {
    const existing = await prisma.user.findFirst({
      where: {
        OR: [
          { username: data.userName },
          ...(data.externalId ? [{ externalId: data.externalId }] : []),
        ],
      },
    });
    if (existing) {
      throw new ScimError(409, "uniqueness", "User already exists");
    }

    const userId = randomUUID();
    const profilePictureId = randomUUID();

    await objectHandler.createFromSource(
      profilePictureId,
      async () => jdenticon.toPng(data.externalId ?? data.userName, 256),
      {},
      ["internal:read", `${userId}:read`],
    );

    const user = await prisma.user.create({
      data: {
        id: userId,
        username: data.userName,
        externalId: data.externalId,
        displayName: data.displayName ?? data.userName,
        email: data.email ?? "",
        enabled: data.active ?? true,
        profilePictureObjectId: profilePictureId,
        authMecs: {
          create: {
            mec: AuthMec.Scim,
            version: 1,
            credentials: { externalId: data.externalId ?? userId },
          },
        },
      },
      include: { groups: true },
    });

    logger.info(`SCIM: created user ${user.username} (${user.id})`);
    return this.toScimUser(user);
  }

  async replaceUser(
    id: string,
    data: {
      userName: string;
      externalId?: string;
      displayName?: string;
      email?: string;
      active?: boolean;
    },
  ): Promise<ScimUser> {
    const existing = await this.findDbUser(id);
    if (!existing) throw new ScimError(404, undefined, "User not found");

    const nameTaken = await prisma.user.findFirst({
      where: { username: data.userName, id: { not: existing.id } },
    });
    if (nameTaken) {
      throw new ScimError(409, "uniqueness", "Username already taken");
    }

    // SAFETY: existence verified above via findDbUser
    // eslint-disable-next-line drop/no-prisma-delete
    const user = await prisma.user.update({
      where: { id: existing.id },
      data: {
        username: data.userName,
        externalId: data.externalId,
        displayName: data.displayName ?? data.userName,
        email: data.email ?? "",
        enabled: data.active ?? true,
      },
      include: { groups: true },
    });

    if (!user.enabled) await this.revokeUserSessions(user.id);

    logger.info(`SCIM: replaced user ${user.username} (${user.id})`);
    return this.toScimUser(user);
  }

  async patchUser(
    id: string,
    operations: ScimPatchOperation[],
  ): Promise<ScimUser> {
    const existing = await this.findDbUser(id);
    if (!existing) throw new ScimError(404, undefined, "User not found");

    const updateData: {
      username?: string;
      displayName?: string;
      email?: string;
      enabled?: boolean;
      active?: boolean;
    } = {};

    for (const op of operations) {
      const path = this.normalizePatchPath(op.path);
      switch (path) {
        case "active":
          updateData.enabled = this.toBoolean(op.value, op.op);
          break;
        case "username":
          updateData.username = this.toString(op.value, op.op);
          break;
        case "displayname":
          updateData.displayName = this.toString(op.value, op.op);
          break;
        case "name.formatted":
          updateData.displayName = this.toString(op.value, op.op);
          break;
        case "emails":
        case "emails.value": {
          const email = this.extractEmailValue(op.value);
          if (op.op === "remove") updateData.email = "";
          else if (email !== undefined) updateData.email = email;
          break;
        }
        default:
          throw new ScimError(
            400,
            "invalidPath",
            `Unsupported patch path: ${op.path ?? "(none)"}`,
          );
      }
    }

    if (updateData.username) {
      const nameTaken = await prisma.user.findFirst({
        where: { username: updateData.username, id: { not: existing.id } },
      });
      if (nameTaken) {
        throw new ScimError(409, "uniqueness", "Username already taken");
      }
    }

    // SAFETY: existence verified above via findDbUser
    // eslint-disable-next-line drop/no-prisma-delete
    const user = await prisma.user.update({
      where: { id: existing.id },
      data: updateData,
      include: { groups: true },
    });

    if (updateData.enabled === false) await this.revokeUserSessions(user.id);

    logger.info(`SCIM: patched user ${user.username} (${user.id})`);
    return this.toScimUser(user);
  }

  async deleteUser(id: string): Promise<void> {
    const existing = await this.findDbUser(id);
    if (!existing) throw new ScimError(404, undefined, "User not found");

    await this.revokeUserSessions(existing.id);

    // eslint-disable-next-line drop/no-prisma-delete
    await prisma.user.delete({ where: { id: existing.id } });

    logger.info(`SCIM: deleted user ${existing.username} (${existing.id})`);
  }

  // ---------------------------------------------------------------------------
  // Groups
  // ---------------------------------------------------------------------------

  async listGroups(options: {
    filter?: string;
    startIndex?: number;
    count?: number;
  }): Promise<ScimListResponse<ScimGroup>> {
    const startIndex = Math.max(1, options.startIndex ?? 1);
    const count = Math.min(100, Math.max(1, options.count ?? 50));

    const where = this.parseGroupFilter(options.filter);

    const [groups, total] = await Promise.all([
      prisma.userGroup.findMany({
        where,
        include: { users: true },
        orderBy: { name: "asc" },
        skip: startIndex - 1,
        take: count,
      }),
      prisma.userGroup.count({ where }),
    ]);

    return {
      schemas: [SCIM_SCHEMAS.ListResponse],
      totalResults: total,
      itemsPerPage: groups.length,
      startIndex,
      Resources: groups.map((g) => this.toScimGroup(g)),
    };
  }

  async getGroup(id: string): Promise<ScimGroup | undefined> {
    const group = await prisma.userGroup.findUnique({
      where: { id },
      include: { users: true },
    });
    if (!group) return undefined;
    return this.toScimGroup(group);
  }

  async createGroup(data: {
    displayName: string;
    members?: Array<{ value: string }>;
  }): Promise<ScimGroup> {
    const existing = await prisma.userGroup.findUnique({
      where: { name: data.displayName },
    });
    if (existing) {
      throw new ScimError(409, "uniqueness", "Group already exists");
    }

    const memberIds = await this.resolveMemberIds(data.members ?? []);

    const group = await prisma.userGroup.create({
      data: {
        name: data.displayName,
        users: { connect: memberIds.map((id) => ({ id })) },
      },
      include: { users: true },
    });

    logger.info(`SCIM: created group ${group.name} (${group.id})`);
    return this.toScimGroup(group);
  }

  async replaceGroup(
    id: string,
    data: {
      displayName: string;
      members?: Array<{ value: string }>;
    },
  ): Promise<ScimGroup> {
    const existing = await prisma.userGroup.findUnique({ where: { id } });
    if (!existing) throw new ScimError(404, undefined, "Group not found");

    const nameTaken = await prisma.userGroup.findFirst({
      where: { name: data.displayName, id: { not: id } },
    });
    if (nameTaken) {
      throw new ScimError(409, "uniqueness", "Group name already taken");
    }

    const memberIds = await this.resolveMemberIds(data.members ?? []);

    // SAFETY: existence verified above via findUnique
    // eslint-disable-next-line drop/no-prisma-delete
    const group = await prisma.userGroup.update({
      where: { id },
      data: {
        name: data.displayName,
        users: { set: memberIds.map((memberId) => ({ id: memberId })) },
      },
      include: { users: true },
    });

    logger.info(`SCIM: replaced group ${group.name} (${group.id})`);
    return this.toScimGroup(group);
  }

  async patchGroup(
    id: string,
    operations: ScimPatchOperation[],
  ): Promise<ScimGroup> {
    const existing = await prisma.userGroup.findUnique({
      where: { id },
      include: { users: true },
    });
    if (!existing) throw new ScimError(404, undefined, "Group not found");

    let newName: string | undefined;
    let membersToAdd: string[] = [];
    const membersToRemove: string[] = [];
    let replaceMembers = false;

    for (const op of operations) {
      const path = this.normalizePatchPath(op.path);
      if (path === "displayname") {
        newName = this.toString(op.value, op.op);
      } else if (path === "members" || path.startsWith("members[")) {
        const memberIds = await this.resolveMemberIds(
          this.extractMemberValues(op.value),
        );
        if (op.op === "add") membersToAdd.push(...memberIds);
        else if (op.op === "remove") membersToRemove.push(...memberIds);
        else if (op.op === "replace") {
          replaceMembers = true;
          membersToAdd = memberIds;
        }
      } else {
        throw new ScimError(
          400,
          "invalidPath",
          `Unsupported patch path: ${op.path ?? "(none)"}`,
        );
      }
    }

    if (newName) {
      const nameTaken = await prisma.userGroup.findFirst({
        where: { name: newName, id: { not: id } },
      });
      if (nameTaken) {
        throw new ScimError(409, "uniqueness", "Group name already taken");
      }
    }

    const currentMemberIds = new Set(existing.users.map((u) => u.id));
    let finalMemberIds: string[];

    if (replaceMembers) {
      finalMemberIds = membersToAdd;
    } else {
      const next = new Set(currentMemberIds);
      for (const memberId of membersToRemove) next.delete(memberId);
      for (const memberId of membersToAdd) next.add(memberId);
      finalMemberIds = [...next];
    }

    // SAFETY: existence verified above via findUnique
    // eslint-disable-next-line drop/no-prisma-delete
    const group = await prisma.userGroup.update({
      where: { id },
      data: {
        ...(newName ? { name: newName } : {}),
        users: { set: finalMemberIds.map((memberId) => ({ id: memberId })) },
      },
      include: { users: true },
    });

    logger.info(`SCIM: patched group ${group.name} (${group.id})`);
    return this.toScimGroup(group);
  }

  async deleteGroup(id: string): Promise<void> {
    const existing = await prisma.userGroup.findUnique({ where: { id } });
    if (!existing) throw new ScimError(404, undefined, "Group not found");

    // eslint-disable-next-line drop/no-prisma-delete
    await prisma.userGroup.delete({ where: { id } });

    logger.info(`SCIM: deleted group ${existing.name} (${existing.id})`);
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private async findDbUser(id: string): Promise<UserWithGroups | undefined> {
    const user = await prisma.user.findFirst({
      where: {
        id: { not: "system" },
        OR: [{ externalId: id }, { id }],
      },
      include: { groups: true },
    });
    return user ?? undefined;
  }

  private async revokeUserSessions(userId: string): Promise<void> {
    const sessions = await sessionHandler.searchSessions({ userId });
    await Promise.all(
      sessions.map((s) => sessionHandler.signoutByToken(s.token)),
    );
  }

  private async resolveMemberIds(
    members: Array<{ value: string }>,
  ): Promise<string[]> {
    if (members.length === 0) return [];
    const users = await prisma.user.findMany({
      where: {
        OR: members.flatMap((m) => [
          { externalId: m.value },
          { id: m.value },
        ]),
      },
      select: { id: true },
    });
    return users.map((u) => u.id);
  }

  private parseUserFilter(
    filter: string | undefined,
  ): { username?: string; externalId?: string } {
    if (!filter) return {};
    const match = filter.match(
      /^\s*(userName|externalId)\s+eq\s+"([^"]*)"\s*$/i,
    );
    if (!match) return {};
    const attr = match[1].toLowerCase();
    const value = match[2];
    if (attr === "username") return { username: value };
    return { externalId: value };
  }

  private parseGroupFilter(
    filter: string | undefined,
  ): { name?: string } {
    if (!filter) return {};
    const match = filter.match(/^\s*displayName\s+eq\s+"([^"]*)"\s*$/i);
    if (!match) return {};
    return { name: match[1] };
  }

  private normalizePatchPath(path: string | undefined): string {
    if (!path) return "";
    return path.toLowerCase().replace(/^urn:[^:]*:scim:schemas:[^:]*:/, "");
  }

  private toBoolean(value: unknown, op: string): boolean {
    if (op === "remove") return false;
    if (typeof value === "boolean") return value;
    if (typeof value === "string") return value.toLowerCase() === "true";
    throw new ScimError(400, "invalidValue", "Expected a boolean value");
  }

  private toString(value: unknown, op: string): string {
    if (op === "remove") return "";
    if (typeof value === "string") return value;
    throw new ScimError(400, "invalidValue", "Expected a string value");
  }

  private extractEmailValue(value: unknown): string | undefined {
    if (typeof value === "string") return value;
    if (Array.isArray(value)) {
      const first = value[0] as { value?: unknown } | undefined;
      if (first && typeof first.value === "string") return first.value;
    }
    if (
      value !== null &&
      typeof value === "object" &&
      typeof (value as { value?: unknown }).value === "string"
    ) {
      return (value as { value: string }).value;
    }
    return undefined;
  }

  private extractMemberValues(
    value: unknown,
  ): Array<{ value: string }> {
    if (!Array.isArray(value)) {
      if (
        value !== null &&
        typeof value === "object" &&
        typeof (value as { value?: unknown }).value === "string"
      ) {
        return [{ value: (value as { value: string }).value }];
      }
      return [];
    }
    return value
      .filter(
        (v): v is { value: string } =>
          v !== null &&
          typeof v === "object" &&
          typeof (v as { value?: unknown }).value === "string",
      )
      .map((v) => ({ value: v.value }));
  }
}

export class ScimError extends Error {
  constructor(
    public statusCode: number,
    public scimType: string | undefined,
    message: string,
  ) {
    super(message);
    this.name = "ScimError";
  }
}

const scimManager = new ScimManager();
export default scimManager;
