CREATE TYPE "RedistributablePackageFormat" AS ENUM ('tar', 'deb', 'rpm', 'appimage');

ALTER TABLE "RedistributablePlatform"
ADD COLUMN "packageFormat" "RedistributablePackageFormat";
