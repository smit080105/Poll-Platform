CREATE INDEX "AuditLog_createdAt_idx"
ON "AuditLog"("createdAt");

CREATE INDEX "Poll_organizerId_createdAt_idx"
ON "Poll"("organizerId", "createdAt");

CREATE INDEX "Poll_isPublic_status_startDate_endDate_idx"
ON "Poll"("isPublic", "status", "startDate", "endDate");

CREATE INDEX "Poll_status_endDate_idx"
ON "Poll"("status", "endDate");

CREATE INDEX "Option_pollId_idx"
ON "Option"("pollId");

CREATE INDEX "Participation_pollId_idx"
ON "Participation"("pollId");

CREATE INDEX "Ballot_pollId_optionId_idx"
ON "Ballot"("pollId", "optionId");
