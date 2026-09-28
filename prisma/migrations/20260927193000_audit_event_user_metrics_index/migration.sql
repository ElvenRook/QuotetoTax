-- Performance: serve getUserMetrics' audit counts
-- (WHERE businessId = ? AND userId = ? AND createdAt >= ?) without
-- scanning the whole per-business time slice.
CREATE INDEX "AuditEvent_businessId_userId_createdAt_idx"
  ON "AuditEvent"("businessId", "userId", "createdAt");
