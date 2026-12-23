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
    totalResults: 3,
    itemsPerPage: 3,
    startIndex: 1,
    Resources: [
      {
        schemas: [SCIM_SCHEMAS.Schema],
        id: SCIM_SCHEMAS.User,
        name: "User",
        description: "User Account",
        attributes: [
          {
            name: "userName",
            type: "string",
            multiValued: false,
            required: true,
            caseExact: false,
            mutability: "readWrite",
            returned: "default",
            uniqueness: "server",
          },
          {
            name: "externalId",
            type: "string",
            multiValued: false,
            required: false,
            caseExact: false,
            mutability: "readWrite",
            returned: "default",
            uniqueness: "server",
          },
          {
            name: "displayName",
            type: "string",
            multiValued: false,
            required: false,
            caseExact: false,
            mutability: "readWrite",
            returned: "default",
          },
          {
            name: "name",
            type: "complex",
            multiValued: false,
            required: false,
            caseExact: false,
            mutability: "readWrite",
            returned: "default",
            subAttributes: [
              {
                name: "formatted",
                type: "string",
                multiValued: false,
                required: false,
                caseExact: false,
                mutability: "readWrite",
                returned: "default",
              },
            ],
          },
          {
            name: "emails",
            type: "complex",
            multiValued: true,
            required: false,
            caseExact: false,
            mutability: "readWrite",
            returned: "default",
            subAttributes: [
              {
                name: "value",
                type: "string",
                multiValued: false,
                required: false,
                caseExact: false,
                mutability: "readWrite",
                returned: "default",
              },
              {
                name: "primary",
                type: "boolean",
                multiValued: false,
                required: false,
                caseExact: false,
                mutability: "readWrite",
                returned: "default",
              },
            ],
          },
          {
            name: "active",
            type: "boolean",
            multiValued: false,
            required: false,
            caseExact: false,
            mutability: "readWrite",
            returned: "default",
          },
          {
            name: "groups",
            type: "complex",
            multiValued: true,
            required: false,
            caseExact: false,
            mutability: "readOnly",
            returned: "default",
            referenceTypes: ["UserGroup"],
            subAttributes: [
              {
                name: "value",
                type: "string",
                multiValued: false,
                required: false,
                caseExact: false,
                mutability: "readOnly",
                returned: "default",
              },
              {
                name: "display",
                type: "string",
                multiValued: false,
                required: false,
                caseExact: false,
                mutability: "readOnly",
                returned: "default",
              },
            ],
          },
        ],
        meta: {
          resourceType: "Schema",
          location: `${baseUrl}/Schemas/${SCIM_SCHEMAS.User}`,
        },
      },
      {
        schemas: [SCIM_SCHEMAS.Schema],
        id: SCIM_SCHEMAS.Group,
        name: "Group",
        description: "Group",
        attributes: [
          {
            name: "displayName",
            type: "string",
            multiValued: false,
            required: true,
            caseExact: false,
            mutability: "readWrite",
            returned: "default",
            uniqueness: "server",
          },
          {
            name: "members",
            type: "complex",
            multiValued: true,
            required: false,
            caseExact: false,
            mutability: "readWrite",
            returned: "default",
            referenceTypes: ["User"],
            subAttributes: [
              {
                name: "value",
                type: "string",
                multiValued: false,
                required: false,
                caseExact: false,
                mutability: "readWrite",
                returned: "default",
              },
              {
                name: "display",
                type: "string",
                multiValued: false,
                required: false,
                caseExact: false,
                mutability: "readOnly",
                returned: "default",
              },
            ],
          },
        ],
        meta: {
          resourceType: "Schema",
          location: `${baseUrl}/Schemas/${SCIM_SCHEMAS.Group}`,
        },
      },
      {
        schemas: [SCIM_SCHEMAS.Schema],
        id: SCIM_SCHEMAS.ServiceProviderConfig,
        name: "ServiceProviderConfig",
        description: "Service Provider Configuration",
        attributes: [],
        meta: {
          resourceType: "Schema",
          location: `${baseUrl}/Schemas/${SCIM_SCHEMAS.ServiceProviderConfig}`,
        },
      },
    ],
  };
});
