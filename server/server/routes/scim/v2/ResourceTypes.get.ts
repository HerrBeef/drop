import aclManager from "~/server/internal/acls";
import { systemConfig } from "~/server/internal/config/sys-conf";
import { SCIM_SCHEMAS } from "~/server/internal/scim/types";

export default defineEventHandler(async (h3) => {
  const allowed = await aclManager.allowSystemACL(h3, ["scim:read"]);
  if (!allowed) throw createError({ statusCode: 403 });

  const baseUrl = `${systemConfig.getExternalUrl()}/scim/v2`;

  setHeader(h3, "Content-Type", "application/scim+json");

  return {
    schemas: [SCIM_SCHEMAS.ListResponse],
    totalResults: 2,
    itemsPerPage: 2,
    startIndex: 1,
    Resources: [
      {
        schemas: [SCIM_SCHEMAS.ResourceType],
        id: "User",
        name: "User",
        endpoint: "/Users",
        description: "User Account",
        schema: SCIM_SCHEMAS.User,
        meta: {
          resourceType: "ResourceType",
          location: `${baseUrl}/ResourceTypes/User`,
        },
      },
      {
        schemas: [SCIM_SCHEMAS.ResourceType],
        id: "Group",
        name: "Group",
        endpoint: "/Groups",
        description: "Group",
        schema: SCIM_SCHEMAS.Group,
        meta: {
          resourceType: "ResourceType",
          location: `${baseUrl}/ResourceTypes/Group`,
        },
      },
    ],
  };
});
