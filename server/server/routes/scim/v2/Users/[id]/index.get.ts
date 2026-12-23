import aclManager from "~/server/internal/acls";
import scimManager from "~/server/internal/scim";
import { SCIM_SCHEMAS } from "~/server/internal/scim/types";
import { setScimContentType } from "../../../utils";

export default defineEventHandler(async (h3) => {
  const allowed = await aclManager.allowSystemACL(h3, ["scim:read"]);
  if (!allowed) throw createError({ statusCode: 403 });

  setScimContentType(h3);

  const id = getRouterParam(h3, "id");
  if (!id) {
    throw createError({
      statusCode: 404,
      data: {
        schemas: [SCIM_SCHEMAS.Error],
        detail: "User not found",
        status: "404",
      },
    });
  }

  const user = await scimManager.getUser(id);
  if (!user) {
    throw createError({
      statusCode: 404,
      data: {
        schemas: [SCIM_SCHEMAS.Error],
        detail: "User not found",
        status: "404",
      },
    });
  }

  return user;
});
