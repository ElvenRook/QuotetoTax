-- CreateTable
CREATE TABLE "TeamMemberPermission" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "teamMemberId" TEXT NOT NULL,
    "permission" TEXT NOT NULL,
    "grantedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamMemberPermission_teamMemberId_fkey" FOREIGN KEY ("teamMemberId") REFERENCES "TeamMember" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "TeamMemberPermission_teamMemberId_permission_key" ON "TeamMemberPermission"("teamMemberId", "permission");

-- CreateIndex
CREATE INDEX "TeamMemberPermission_teamMemberId_idx" ON "TeamMemberPermission"("teamMemberId");
