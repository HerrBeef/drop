-- Add Android to Platform enum
ALTER TYPE "Platform" ADD VALUE 'android';

-- Add Application to GameType enum
ALTER TYPE "GameType" ADD VALUE 'Application';

-- Add FDroid and GooglePlay to MetadataSource enum
ALTER TYPE "MetadataSource" ADD VALUE 'FDroid';
ALTER TYPE "MetadataSource" ADD VALUE 'GooglePlay';

-- Add Apk, Xapk, Aab to RedistributablePackageFormat enum
ALTER TYPE "RedistributablePackageFormat" ADD VALUE 'apk';
ALTER TYPE "RedistributablePackageFormat" ADD VALUE 'xapk';
ALTER TYPE "RedistributablePackageFormat" ADD VALUE 'aab';

-- Add ApkInstall and IntentLaunch to ClientCapabilities enum
ALTER TYPE "ClientCapabilities" ADD VALUE 'apkInstall';
ALTER TYPE "ClientCapabilities" ADD VALUE 'intentLaunch';

-- Add Android-specific fields to GameVersion
ALTER TABLE "GameVersion"
ADD COLUMN "versionCode" INTEGER,
ADD COLUMN "androidAbis" TEXT[] NOT NULL DEFAULT '{}';

-- Add Android-specific fields to LaunchConfiguration
ALTER TABLE "LaunchConfiguration"
ADD COLUMN "androidPackageName" TEXT,
ADD COLUMN "androidActivityName" TEXT,
ADD COLUMN "androidIntentUri" TEXT,
ADD COLUMN "androidMinSdk" INTEGER;
