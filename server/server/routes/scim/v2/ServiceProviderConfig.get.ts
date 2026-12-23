import aclManager from "~/server/internal/acls";
import { systemConfig } from "~/server/internal/config/sys-conf";
import { SCIM_SCHEMAS } from "~/server/internal/scim/types";

export default defineEventHandler(async (h3) => {
  const allowed = await aclManager.allowSystemACL(h3, ["scim:read"]);
  if (!allowed) throw createError({ statusCode: 403 });

  const baseUrl = `${systemConfig.getExternalUrl()}/scim/v2`;

  setHeader(h3, "Content-Type", "application/scim+json");

  return {
    schemas: [SCIM_SCHEMAS.ServiceProviderConfig],
    documentationUri: "https://datatracker.ietf.org/doc/html/rfc7644",
    patch: { supported: true },
    bulk: { supported: false, maxOperations: 0, maxPayloadSize: 0 },
    filter: { supported: true, maxResults: 100 },
    changePassword: { supported: false },
    sort: { supported: false },
    etag: { supported: false },
    authenticationSchemes: [
      {
        type: "oauthbearertoken",
        name: "OAuth Bearer Token",
        description:
          "Authentication using a bearer token generated from the admin settings page.",
        specUri: "https://datatracker.ietf.org/doc/html/rfc6750",
      },
    ],
    meta: {
      resourceType: "ServiceProviderConfig",
      location: `${baseUrl}/ServiceProviderConfig`,
    },
  };
});
