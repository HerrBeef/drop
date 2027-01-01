import { instanceService } from "~/server/internal/services/instance";

export default defineEventHandler(async (_h3) => {
  return instanceService.getPublicInfo();
});
