/**
 * Registry of compliance documents (master-blueprint §83).
 *
 * Documents marked `published` have their own page with real content (privacy,
 * accessibility, DPA and governance render markdown from src/content/legal/).
 * Unpublished entries still render a placeholder under /legal/[doc] until
 * their final text is confirmed. Single source for the /legal index, the
 * dynamic route and docs/legal-register.md (kept in sync by review).
 */

export interface LegalDoc {
  slug: string;
  title: string;
  summary: string;
  /** Top-level path for published policies; undefined → /legal/<slug>. */
  href?: string;
  /** false/absent until the final wording has been legally reviewed. */
  published?: boolean;
}

export const LEGAL_DOCS: LegalDoc[] = [
  {
    slug: "terms",
    title: "Terms & Conditions",
    summary: "The agreement governing your use of QuotetoTax.",
    href: "/terms",
    published: true,
  },
  {
    slug: "privacy",
    title: "Privacy Policy",
    summary: "What personal data we hold, why, and your UK GDPR rights.",
    href: "/privacy",
    published: true,
  },
  {
    slug: "cookies",
    title: "Cookie & Storage Policy",
    summary: "Every cookie and browser-storage key the app uses, and how to control them.",
    href: "/cookies",
    published: true,
  },
  {
    slug: "accessibility",
    title: "Accessibility Statement",
    summary: "Our WCAG 2.2 AA commitment and known limitations.",
    href: "/accessibility",
    published: true,
  },
  {
    slug: "dpa",
    title: "Data Processing Agreement",
    summary: "How we process customer data as a processor, including UK Addendum terms.",
    href: "/legal/dpa",
    published: true,
  },
  {
    slug: "governance",
    title: "Privacy and Data Governance Controls",
    summary: "The principles, lawful bases, security controls and review process behind our data handling.",
    href: "/legal/governance",
    published: true,
  },
  {
    slug: "retention",
    title: "Data Retention Policy",
    summary: "How long each category of data is kept and when it is anonymised.",
  },
  {
    slug: "security",
    title: "Security Policy",
    summary: "Controls protecting the service: encryption, access, testing and review.",
    href: "/legal/security",
    published: true,
  },
  {
    slug: "incident-response",
    title: "Incident Response Procedure",
    summary: "How we detect, triage, contain and communicate during an incident.",
    href: "/legal/incident-response",
    published: true,
  },
  {
    slug: "subprocessors",
    title: "Subprocessor Register",
    summary: "Third parties that process data on our behalf, and what they do.",
  },
  {
    slug: "ai-usage",
    title: "AI Usage Policy",
    summary: "Where AI assists, what it never does automatically, and the review gate.",
  },
  {
    slug: "breach",
    title: "Data Breach Procedure",
    summary: "Assessment and 72-hour UK GDPR notification steps for a personal-data breach.",
    href: "/legal/breach",
    published: true,
  },
  {
    slug: "business-continuity",
    title: "Business Continuity Plan",
    summary: "Backup, restore and recovery objectives if the service is disrupted.",
  },
];

export const LEGAL_DOC_SLUGS = LEGAL_DOCS.map((d) => d.slug);

/** Slugs rendered by the placeholder route (/legal/[doc]); published docs have their own pages. */
export const LEGAL_PLACEHOLDER_SLUGS = LEGAL_DOCS.filter((d) => !d.published).map((d) => d.slug);

export function getLegalDoc(slug: string): LegalDoc | undefined {
  return LEGAL_DOCS.find((d) => d.slug === slug);
}
