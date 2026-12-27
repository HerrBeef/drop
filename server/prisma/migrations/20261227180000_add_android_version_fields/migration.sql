-- AlterTable
ALTER TABLE "GameVersion" ADD COLUMN "minSdk" INTEGER,
ADD COLUMN "targetSdk" INTEGER,
ADD COLUMN "changelog" TEXT;
