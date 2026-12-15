/**
 * IMAP helpers: Sent-folder discovery and human-readable failure copy.
 *
 * `findSentMailbox` decides where "save a copy in Sent" appends, so a wrong
 * match would either fail the best-effort copy or file it in the wrong place.
 */
import { describe, expect, it, vi } from "vitest";
import type { ListResponse } from "imapflow";

vi.mock("server-only", () => ({}));

import { findSentMailbox, imapFailureMessage } from "@/server/email-imap";

function mailbox(path: string, specialUse?: string): ListResponse {
  return { path, specialUse } as ListResponse;
}

describe("findSentMailbox", () => {
  it("prefers the \\Sent special-use flag", () => {
    expect(
      findSentMailbox([
        mailbox("INBOX"),
        mailbox("Archive"),
        mailbox("[Gmail]/All Mail"),
        mailbox("[Gmail]/Sent Mail", "\\Sent"),
      ]),
    ).toBe("[Gmail]/Sent Mail");
  });

  it("falls back to the common folder names", () => {
    expect(findSentMailbox([mailbox("INBOX"), mailbox("Sent Items")])).toBe("Sent Items");
    expect(findSentMailbox([mailbox("INBOX"), mailbox("Sent")])).toBe("Sent");
    expect(findSentMailbox([mailbox("INBOX"), mailbox("Sent Mail")])).toBe("Sent Mail");
  });

  it("falls back to a contains match, never INBOX", () => {
    expect(findSentMailbox([mailbox("INBOX"), mailbox("Sent messages")])).toBe("Sent messages");
    expect(findSentMailbox([mailbox("INBOX"), mailbox("Recovered Sent")])).toBe("Recovered Sent");
  });

  it("returns null when the server exposes no Sent folder", () => {
    expect(findSentMailbox([mailbox("INBOX"), mailbox("Drafts")])).toBeNull();
    expect(findSentMailbox([])).toBeNull();
  });
});

describe("imapFailureMessage", () => {
  it("reports a rejected password as an authentication failure", () => {
    expect(imapFailureMessage({ authenticationFailed: true })).toMatch(/rejected/i);
  });

  it("prefers the server response text and truncates it", () => {
    expect(imapFailureMessage({ responseText: "Connection not allowed" })).toContain("Connection not allowed");
    expect(imapFailureMessage({ message: "x".repeat(600) }).length).toBeLessThanOrEqual(300);
  });

  it("has a generic fallback", () => {
    expect(imapFailureMessage({})).toMatch(/could not connect/i);
  });
});
