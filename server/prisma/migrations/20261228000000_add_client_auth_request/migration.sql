-- CreateTable
CREATE TABLE "ClientAuthRequest" (
    "id" TEXT NOT NULL,
    "code" TEXT,
    "mode" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "userId" TEXT,
    "authToken" TEXT,
    "peerConnected" BOOLEAN NOT NULL DEFAULT false,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientAuthRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ClientAuthRequest_code_key" ON "ClientAuthRequest"("code");

-- CreateIndex
CREATE INDEX "ClientAuthRequest_authToken_idx" ON "ClientAuthRequest"("authToken");

-- CreateIndex
CREATE INDEX "ClientAuthRequest_expiresAt_idx" ON "ClientAuthRequest"("expiresAt");
