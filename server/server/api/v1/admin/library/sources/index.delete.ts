import { type } from "arktype";
import { readDropValidatedBody, throwingArktype } from "~/server/arktype";
import aclManager from "~/server/internal/acls";
import prisma from "~/server/internal/db/database";
import libraryManager from "~/server/internal/library";
import auditHandler from "~/server/internal/audit";
import { AuditEvent } from "~/server/internal/audit/events";

const DeleteLibrarySource = type({
  id: "string",
}).configure(throwingArktype);

export default defineEventHandler<{ body: typeof DeleteLibrarySource.infer }>(
  async (h3) => {
    const allowed = await aclManager.allowSystemACL(h3, [
      "library:sources:delete",
      "setup",
    ]);
    if (!allowed) throw createError({ statusCode: 403 });

    const body = await readDropValidatedBody(h3, DeleteLibrarySource);

    const source = await prisma.library.findUnique({
      where: { id: body.id },
    });

    const { count } = await prisma.library.deleteMany({
      where: {
        id: body.id,
      },
    });
    if (count == 0)
      throw createError({ statusCode: 404, message: "Library not found." });

    libraryManager.removeLibrary(body.id);

    auditHandler.logFromRequest(h3, AuditEvent.AdminLibrarySourceDelete, {
      description: `Library source "${source?.name ?? body.id}" successfully deleted.`,
      metadata: { sourceId: body.id, sourceName: source?.name },
    });
  },
);
