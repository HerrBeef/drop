ALTER TABLE "RedistributablePlatform"
ADD COLUMN "hostPlatform" "Platform";

UPDATE "RedistributablePlatform"
SET "hostPlatform" = "platform";

ALTER TABLE "RedistributablePlatform"
ALTER COLUMN "hostPlatform" SET NOT NULL;

DROP INDEX "RedistributablePlatform_redistributableId_platform_key";

CREATE UNIQUE INDEX "RedistributablePlatform_redistributableId_platform_hostPlatform_key"
ON "RedistributablePlatform"("redistributableId", "platform", "hostPlatform");
