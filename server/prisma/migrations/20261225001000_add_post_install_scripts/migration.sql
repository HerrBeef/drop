CREATE TYPE "PostInstallMode" AS ENUM ('native', 'proton-prefix');

CREATE TABLE "PostInstallScript" (
    "scriptId" TEXT NOT NULL,
    "command" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "hostPlatform" "Platform" NOT NULL,
    "installMode" "PostInstallMode" NOT NULL DEFAULT 'native',
    "position" INTEGER NOT NULL DEFAULT 0,
    "required" BOOLEAN NOT NULL DEFAULT true,
    "versionId" TEXT NOT NULL,

    CONSTRAINT "PostInstallScript_pkey" PRIMARY KEY ("scriptId")
);

CREATE INDEX "PostInstallScript_versionId_idx" ON "PostInstallScript"("versionId");

ALTER TABLE "PostInstallScript" ADD CONSTRAINT "PostInstallScript_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "GameVersion"("versionId") ON DELETE CASCADE ON UPDATE CASCADE;
