import { type } from "arktype";
import { randomUUID } from "crypto";
import { LibraryBackend } from "~/prisma/client/enums";
import { readDropValidatedBody, throwingArktype } from "~/server/arktype";
import aclManager from "~/server/internal/acls";
import prisma from "~/server/internal/db/database";
import libraryManager from "~/server/internal/library";
import { libraryConstructors } from "~/server/plugins/05.library-init";
import type { WorkingLibrarySource } from "~/server/api/v1/admin/library/sources/index.get";
import auditHandler from "~/server/internal/audit";
import { AuditEvent } from "~/server/internal/audit/events";

const CreateLibrarySource = type({
  name: "string",
  backend: "string",
  options: "object",
  "allowedGroupIds?": "string[]",
}).configure(throwingArktype);

export default defineEventHandler<{ body: typeof CreateLibrarySource.infer }>(
  async (h3) => {
    const allowed = await aclManager.allowSystemACL(h3, [
      "library:sources:new",
      "setup",
    ]);
    if (!allowed) throw createError({ statusCode: 403 });

    const body = await readDropValidatedBody(h3, CreateLibrarySource);
    const backend = Object.values(LibraryBackend).find(
      (e) => e == body.backend,
    );
    if (!backend)
      throw createError({
        statusCode: 400,
        statusMessage: "Invalid source backend.",
      });

    const constructor = libraryConstructors[backend];

    try {
      const id = randomUUID();
      const library = constructor(body.options, id);

      // Test we can actually use it
      if ((await library.listGames()) === undefined) {
        throw "Library failed to fetch games.";
      }

      const source = await prisma.library.create({
        data: {
          id,
          name: body.name,
          backend,
          options: body.options,
          ...(body.allowedGroupIds !== undefined
            ? {
                allowedGroups: {
                  connect: body.allowedGroupIds.map((id) => ({ id })),
                },
              }
            : {}),
        },
        include: { allowedGroups: { select: { id: true, name: true } } },
      });

      libraryManager.addLibrary(library);

      const workingSource: WorkingLibrarySource = {
        ...source,
        working: true,
        fsStats: library.fsStats(),
      };

      auditHandler.logFromRequest(h3, AuditEvent.AdminLibrarySourceAdd, {
        description: `Library source "${body.name}" successfully added.`,
        metadata: { sourceId: id, sourceName: body.name, backend },
      });

      return workingSource;
    } catch (e) {
      auditHandler.logFromRequest(h3, AuditEvent.AdminLibrarySourceAdd, {
        description: `Failed to add library source "${body.name}". Error: ${e}`,
        success: false,
        metadata: { sourceName: body.name, error: String(e) },
      });
      throw createError({
        statusCode: 400,
        statusMessage: `Failed to create source: ${e}`,
      });
    }
  },
);
