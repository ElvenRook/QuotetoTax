import "server-only";

import {
  type EmailAttachment,
  type EmailMessage,
  type SendEmailResult,
  type EmailTransport,
  buildTransport,
  emailFailureMessage,
  emailRetryable,
  emailStatus,
  textToHtml,
} from "@/server/email-transport";
import { fillTemplate, shareText, escapeHtml, stripHtml } from "@/lib/email-templates";

// Re-export transport types and utilities for backward compatibility
export type { EmailAttachment, EmailMessage, SendEmailResult, EmailTransport };
export { buildTransport, emailFailureMessage, emailRetryable, emailStatus, fillTemplate, shareText, escapeHtml, stripHtml, textToHtml };

// Re-export all senders for backward compatibility
export {
  sendTestEmail,
  sendPasswordResetEmail,
  sendAccountExistsEmail,
  handleExistingSignUpEmails,
  sendQuoteEmail,
  sendInvoiceEmail,
  sendQuoteAcceptedNotification,
  sendQuoteDeclinedNotification,
  sendSignedQuoteEmail,
  sendPaymentReceipt,
  sendQuoteAcceptedConfirmation,
  sendPreDueReminder,
  sendQuoteFollowUp,
  sendTeamInvitationEmail,
  sendLoginNotificationEmail,
} from "@/server/email-senders";

// Re-export webhook handler for backward compatibility
export { handleEmailWebhook, secretsEqual } from "@/server/email-webhook";
