ALTER TABLE "Redistributable"
ADD COLUMN "notes" TEXT NOT NULL DEFAULT '',
ADD COLUMN "templateUrl" TEXT;

CREATE UNIQUE INDEX "Redistributable_templateId_key"
ON "Redistributable"("templateId");
