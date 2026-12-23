import aclManager from "~/server/internal/acls";
import scimManager from "~/server/internal/scim";
import { handleScimError, setScimContentType } from "../../utils";

export default defineEventHandler(async (h3) => {
  const allowed = await aclManager.allowSystemACL(h3, ["scim:read"]);
  if (!allowed) throw createError({ statusCode: 403 });

  setScimContentType(h3);

  const query = getQuery(h3);
  const filter = query.filter?.toString();
  const startIndex = query.startIndex
    ? parseInt(query.startIndex.toString(), 10)
    : undefined;
  const count = query.count ? parseInt(query.count.toString(), 10) : undefined;

  try {
    return await scimManager.listGroups({ filter, startIndex, count });
  } catch (e) {
    handleScimError(h3, e);
  }
});
