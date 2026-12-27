-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED', 'NEEDS_WORK');

-- CreateTable
CREATE TABLE "ScriptRating" (
    "id" TEXT NOT NULL,
    "scriptSlug" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ScriptRating_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScriptVerification" (
    "id" TEXT NOT NULL,
    "scriptSlug" TEXT NOT NULL,
    "status" "VerificationStatus" NOT NULL DEFAULT 'PENDING',
    "verifiedBy" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ScriptVerification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ScriptRating_scriptSlug_userId_key" ON "ScriptRating"("scriptSlug", "userId");

-- CreateIndex
CREATE INDEX "ScriptRating_scriptSlug_idx" ON "ScriptRating"("scriptSlug");

-- CreateIndex
CREATE UNIQUE INDEX "ScriptVerification_scriptSlug_key" ON "ScriptVerification"("scriptSlug");

-- AddForeignKey
ALTER TABLE "ScriptRating" ADD CONSTRAINT "ScriptRating_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScriptVerification" ADD CONSTRAINT "ScriptVerification_verifiedBy_fkey" FOREIGN KEY ("verifiedBy") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
