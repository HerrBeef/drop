-- Add tokenHash column for MCP-dedicated tokens.
-- MCP tokens store only a SHA-256 hash of the raw secret; the raw token
-- is shown exactly once at creation and never persisted.

ALTER TABLE "APIToken" ADD COLUMN "tokenHash" TEXT;

CREATE UNIQUE INDEX "APIToken_tokenHash_key" ON "APIToken"("tokenHash");
CREATE INDEX "APIToken_tokenHash_idx" ON "APIToken"("tokenHash");
