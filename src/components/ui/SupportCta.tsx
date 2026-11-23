interface SupportCtaProps {
  /** Support address — resolved server-side from SUPPORT_EMAIL. */
  email: string;
  /** What the customer is looking at, e.g. "this quotation" (default "this document"). */
  context?: string;
  className?: string;
}

/**
 * Email-only customer support CTA (mailto anchor — no client JS).
 * Used on the public share page and the client portal shell.
 *
 * The accessible name contains the full visible text (SC 2.5.3 Label in
 * Name) plus the address, so screen-reader and visible output agree.
 */
export function SupportCta({ email, context = "this document", className }: SupportCtaProps) {
  const subject = `Question about ${context}`;
  return (
    <a
      href={`mailto:${email}?subject=${encodeURIComponent(subject)}`}
      aria-label={`Questions about ${context}? Email support at ${email}`}
      className={
        className ??
        "inline-flex min-h-11 items-center justify-center rounded-lg px-4 py-2 text-sm text-gray-500 transition-colors hover:text-gray-700 hover:underline"
      }
    >
      Questions about {context}? <span className="ml-1 font-medium underline">Email support</span>
    </a>
  );
}
