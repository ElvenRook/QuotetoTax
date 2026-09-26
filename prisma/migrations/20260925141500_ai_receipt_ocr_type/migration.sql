-- §15 AI-03: record provider-backed receipt OCR on AiGeneration (cost/audit trail).
ALTER TYPE "AiGenerationType" ADD VALUE IF NOT EXISTS 'RECEIPT_OCR';
