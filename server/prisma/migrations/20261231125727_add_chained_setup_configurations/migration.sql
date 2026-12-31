-- AlterEnum
ALTER TYPE "PostInstallMode" ADD VALUE 'apk';

-- AlterTable
ALTER TABLE "SetupConfiguration" ADD COLUMN "hostPlatform" "Platform",
ADD COLUMN "installMode" "PostInstallMode" NOT NULL DEFAULT 'native',
ADD COLUMN "position" INTEGER NOT NULL DEFAULT 0;

-- Backfill existing setups: they ran on the host matching their target platform
UPDATE "SetupConfiguration" SET "hostPlatform" = "platform";

-- AlterTable
ALTER TABLE "SetupConfiguration" ALTER COLUMN "hostPlatform" SET NOT NULL;

-- CreateIndex
CREATE INDEX "SetupConfiguration_versionId_idx" ON "SetupConfiguration"("versionId");
