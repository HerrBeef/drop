CREATE TABLE "PlaytimeSession" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "seconds" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlaytimeSession_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PlaytimeSession_gameId_idx" ON "PlaytimeSession"("gameId");
CREATE INDEX "PlaytimeSession_userId_idx" ON "PlaytimeSession"("userId");
CREATE INDEX "PlaytimeSession_clientId_idx" ON "PlaytimeSession"("clientId");

ALTER TABLE "PlaytimeSession" ADD CONSTRAINT "PlaytimeSession_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlaytimeSession" ADD CONSTRAINT "PlaytimeSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
