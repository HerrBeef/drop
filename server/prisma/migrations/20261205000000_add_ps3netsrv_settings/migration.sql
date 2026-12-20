-- AlterTable
ALTER TABLE "ApplicationSettings" ADD COLUMN     "ps3netsrvEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "ps3netsrvBindAddress" TEXT NOT NULL DEFAULT '127.0.0.1',
ADD COLUMN     "ps3netsrvPort" INTEGER NOT NULL DEFAULT 38008;
