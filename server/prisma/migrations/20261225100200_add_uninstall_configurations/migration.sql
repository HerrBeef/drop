CREATE TABLE "UninstallConfiguration" (
    "uninstallId" TEXT NOT NULL,
    "command" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "hostPlatform" "Platform" NOT NULL,
    "installMode" "PostInstallMode" NOT NULL DEFAULT 'native',
    "versionId" TEXT NOT NULL,

    CONSTRAINT "UninstallConfiguration_pkey" PRIMARY KEY ("uninstallId")
);

CREATE UNIQUE INDEX "UninstallConfiguration_versionId_platform_key" ON "UninstallConfiguration"("versionId", "platform");

ALTER TABLE "UninstallConfiguration" ADD CONSTRAINT "UninstallConfiguration_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "GameVersion"("versionId") ON DELETE CASCADE ON UPDATE CASCADE;
