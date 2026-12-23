-- CreateEnum
CREATE TYPE "RedistributableSourceType" AS ENUM ('server', 'url', 'manual');

-- CreateEnum
CREATE TYPE "RedistributableInstallMode" AS ENUM ('native', 'proton-prefix');

-- CreateEnum
CREATE TYPE "RedistributableDetectionType" AS ENUM ('file', 'registry', 'command', 'proton-file');

-- CreateTable
CREATE TABLE "Redistributable" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "version" TEXT NOT NULL DEFAULT '',
    "publisher" TEXT NOT NULL DEFAULT '',
    "category" TEXT NOT NULL DEFAULT 'runtime',
    "templateId" TEXT,
    "templateVersion" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Redistributable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RedistributablePlatform" (
    "id" TEXT NOT NULL,
    "redistributableId" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "sourceType" "RedistributableSourceType" NOT NULL DEFAULT 'url',
    "objectId" TEXT,
    "downloadUrl" TEXT,
    "sha256" TEXT,
    "size" BIGINT,
    "installCommand" TEXT NOT NULL,
    "installMode" "RedistributableInstallMode" NOT NULL DEFAULT 'native',
    "detectionType" "RedistributableDetectionType" NOT NULL DEFAULT 'file',
    "detectionValue" TEXT NOT NULL,

    CONSTRAINT "RedistributablePlatform_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GameRedistributable" (
    "gameId" TEXT NOT NULL,
    "redistributableId" TEXT NOT NULL,
    "required" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GameRedistributable_pkey" PRIMARY KEY ("gameId","redistributableId")
);

-- CreateIndex
CREATE INDEX "Redistributable_name_idx" ON "Redistributable"("name");

-- CreateIndex
CREATE INDEX "RedistributablePlatform_redistributableId_idx" ON "RedistributablePlatform"("redistributableId");

-- CreateIndex
CREATE UNIQUE INDEX "RedistributablePlatform_redistributableId_platform_key" ON "RedistributablePlatform"("redistributableId", "platform");

-- CreateIndex
CREATE INDEX "GameRedistributable_redistributableId_idx" ON "GameRedistributable"("redistributableId");

-- AddForeignKey
ALTER TABLE "RedistributablePlatform" ADD CONSTRAINT "RedistributablePlatform_redistributableId_fkey" FOREIGN KEY ("redistributableId") REFERENCES "Redistributable"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameRedistributable" ADD CONSTRAINT "GameRedistributable_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameRedistributable" ADD CONSTRAINT "GameRedistributable_redistributableId_fkey" FOREIGN KEY ("redistributableId") REFERENCES "Redistributable"("id") ON DELETE CASCADE ON UPDATE CASCADE;
