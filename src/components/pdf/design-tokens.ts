// Gov.uk-compliant typography and color tokens
// Based on Government Project Delivery Design System

export const typography = {
  // Font sizes in PDF points (converted from Gov.uk px values)
  // 1px ≈ 0.75pt at 96 DPI
  sizes: {
    h1: 35,           // 47px → 35pt (Golden ratio 2.61)
    h2: 28,           // 37px → 28pt (Golden ratio 2.06)
    h3: 22,           // 29px → 22pt (Golden ratio 1.61)
    h4: 17,           // 23px → 17pt (Golden ratio 1.28)
    h5: 14,           // 18px → 14pt (Golden ratio 1.00)
    h6: 12,           // 16px → 12pt (Golden ratio 0.89)
    body: 12,         // Body text (content density)
    bodySmall: 10,    // Small body text
    lead: 14,         // Lead paragraph (matches body)
    termsAndConditions: 10, // 10pt for dense legal text
  },
  // Line heights (Gov.uk spec)
  lineHeights: {
    heading: 1.2,     // 120% for headings
    body: 1.4,        // 140% for body content (PDF-friendly)
    lead: 1.3,        // 130% for lead paragraphs
  },
  // Spacing (converted from px to pt)
  spacing: {
    afterHeading: 22, // 30px → 22pt
    afterParagraph: 15, // 20px → 15pt
    fromEdge: 11,     // 15px → 11pt (minimum margin)
  },
};

export interface InvoiceTheme {
  brandColor: string;
  fontFamily?: string;
}

// Color defaults (neutral palette, brandColor is mandatory from business)
export const defaultColors = {
  text: "#1e293b",        // Slate-800 (body)
  textDark: "#0f172a",    // Slate-900 (headings)
  textMuted: "#64748b",   // Slate-500 (labels)
  textLight: "#94a3b8",   // Slate-400 (dim)
  border: "#e2e8f0",      // Slate-200
  borderDark: "#cbd5e1",  // Slate-300
  background: "#f8fafc",  // Slate-50 (subtle bg)
  white: "#ffffff",
};

export type InvoiceColors = typeof defaultColors;
