-- CreateTable
CREATE TABLE "_LibraryToUserGroup" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_LibraryToUserGroup_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "_LibraryToUserGroup_B_index" ON "_LibraryToUserGroup"("B");

-- AddForeignKey
ALTER TABLE "_LibraryToUserGroup" ADD CONSTRAINT "_LibraryToUserGroup_A_fkey" FOREIGN KEY ("A") REFERENCES "Library"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_LibraryToUserGroup" ADD CONSTRAINT "_LibraryToUserGroup_B_fkey" FOREIGN KEY ("B") REFERENCES "UserGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;
