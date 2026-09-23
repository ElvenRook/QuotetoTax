-- Audit events must also be written for pre-auth / system actions (sign-in
-- failures, guard blocks, email webhooks) that have no owning organization.
ALTER TABLE "AuditEvent" ALTER COLUMN "organizationId" DROP NOT NULL;
