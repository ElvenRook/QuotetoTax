import { z } from "zod";

/**
 * Payload for Settings → Email. Shared by the config route and the
 * "test connection" route so a draft is validated exactly like a save.
 */
export const businessEmailConfigSchema = z.object({
  provider: z.enum(["GMAIL", "OUTLOOK", "CUSTOM"]),
  enabled: z.boolean().optional(),
  fromName: z.string().trim().max(120).nullish(),
  fromEmail: z.string().trim().email("Enter a valid email address"),
  replyTo: z.union([z.string().trim().email("Enter a valid reply-to address"), z.literal("")]).nullish(),
  smtpHost: z.string().trim().min(1, "Enter the SMTP host name").max(253),
  smtpPort: z.coerce.number().int().min(1).max(65535),
  smtpSecure: z.boolean().optional(),
  smtpUser: z.string().trim().min(1, "Enter the SMTP username").max(320),
  /** Blank = keep the stored password (update) or ask the user (create). */
  smtpPass: z.string().max(500).optional(),
  imapEnabled: z.boolean().optional(),
  imapHost: z.string().trim().max(253).nullish(),
  imapPort: z.union([z.coerce.number().int().min(1).max(65535), z.null()]).optional(),
  imapSecure: z.boolean().optional(),
  imapUser: z.string().trim().max(320).nullish(),
  imapPass: z.string().max(500).optional(),
  imapSaveSent: z.boolean().optional(),
});

export type BusinessEmailConfigPayload = z.infer<typeof businessEmailConfigSchema>;
