import { type } from "arktype";
import { readDropValidatedBody, throwingArktype } from "~/server/arktype";
import aclManager from "~/server/internal/acls";
import prisma from "~/server/internal/db/database";
import libraryManager from "~/server/internal/library";
import type { WorkingLibrarySource } from "~/server/api/v1/admin/library/sources/index.get";
import { libraryConstructors } from "~/server/plugins/05.library-init";
import auditHandler from "~/server/internal/audit";
import { AuditEvent } from "~/server/internal/audit/events";

const UpdateLibrarySource = type({
  id: "string",
  name: "string",
  options: "object",
  "allowedGroupIds?": "string[]",
}).configure(throwingArktype);

export default defineEventHandler<{ body: typeof UpdateLibrarySource.infer }>(
  async (h3) => {
    const allowed = await aclManager.allowSystemACL(h3, [
      "library:sources:update",
      "setup",
    ]);
    if (!allowed) throw createError({ statusCode: 403 });

    const body = await readDropValidatedBody(h3, UpdateLibrarySource);

    const source = await prisma.library.findUnique({ where: { id: body.id } });
    if (!source)
      throw createError({
        statusCode: 400,
        statusMessage: "Library source not found",
      });

    const constructor = libraryConstructors[source.backend];

    const newLibrary = constructor(body.options, source.id);

    // Test we can actually use it
    if ((await newLibrary.listGames()) === undefined) {
      throw "Library failed to fetch games.";
    }

    // eslint-disable-next-line drop/no-prisma-delete -- need single-record update with relation include; existence verified above
    const updatedSource = await prisma.library.update({
      where: {
        id: source.id,
      },
      data: {
        name: body.name,
        options: body.options,
        ...(body.allowedGroupIds !== undefined
          ? {
              allowedGroups: {
                set: body.allowedGroupIds.map((id) => ({ id })),
              },
            }
          : {}),
      },
      include: { allowedGroups: { select: { id: true, name: true } } },
    });

    libraryManager.removeLibrary(source.id);
    libraryManager.addLibrary(newLibrary);

    const workingSource: WorkingLibrarySource = {
      ...updatedSource,
      working: true,
    };

    auditHandler.logFromRequest(h3, AuditEvent.AdminLibrarySourceEdit, {
      description: `Library source "${body.name}" successfully edited.`,
      metadata: { sourceId: source.id, sourceName: body.name },
    });

    return workingSource;
  },
);
