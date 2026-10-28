-- Add day-rate (and other) shift recording. Backfill-free: existing
-- WorkerShift rows get 'HOUR', preserving their prior semantics exactly.
ALTER TABLE "WorkerShift" ADD COLUMN     "rateUnit" "WorkerRateUnit" NOT NULL DEFAULT 'HOUR';
