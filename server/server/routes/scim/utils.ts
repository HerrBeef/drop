import type { H3Event } from "h3";
import { ScimError } from "~/server/internal/scim";
import { SCIM_SCHEMAS } from "~/server/internal/scim/types";

export function handleScimError(h3: H3Event, error: unknown): never {
  if (error instanceof ScimError) {
    setHeader(h3, "Content-Type", "application/scim+json");
    throw createError({
      statusCode: error.statusCode,
      statusMessage: error.message,
      data: {
        schemas: [SCIM_SCHEMAS.Error],
        scimType: error.scimType,
        detail: error.message,
        status: String(error.statusCode),
      },
    });
  }
  throw error;
}

export function setScimContentType(h3: H3Event): void {
  setHeader(h3, "Content-Type", "application/scim+json");
}
