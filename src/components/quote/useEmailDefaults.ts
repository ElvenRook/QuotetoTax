"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { clientApi } from "@/lib/client-api";
import { fillTemplate, looksLikeQuotationTemplate } from "@/lib/email-templates";

interface EmailDefaults {
  subject: string | null;
  message: string | null;
  businessName: string | null;
}

/**
 * Load the business's configured email defaults (settings.defaultEmailSubject /
 * defaultEmailMessage) once. `applyDefaults` fills the panel's subject and
 * message fields — but never clobbers text the user (or the AI) has already
 * put there.
 */
export function useEmailDefaults(options: { kind?: "quotation" | "invoice" } = {}) {
  const kind = options.kind ?? "quotation";
  const [defaults, setDefaults] = useState<EmailDefaults | null>(null);
  const subjectTouched = useRef(false);
  const messageTouched = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void clientApi<{ business?: { name?: string } | null; settings?: { defaultEmailSubject?: string | null; defaultEmailMessage?: string | null } | null }>("/api/business")
      .then((data) => {
        if (cancelled) return;
        setDefaults({
          subject: data.settings?.defaultEmailSubject ?? null,
          message: data.settings?.defaultEmailMessage ?? null,
          businessName: data.business?.name ?? null,
        });
      })
      .catch(() => {
        // No business profile or offline — panels keep their built-in defaults.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const applyDefaults = useCallback(
    (vars: Record<string, string>, setSubject: (v: string) => void, setMessage: (v: string) => void) => {
      if (!defaults) return;
      const allVars = { ...vars };
      if (defaults.businessName) allVars.BUSINESS_NAME = defaults.businessName;
      // The stored defaults are quotation templates. Applying them to an
      // invoice email sent out "Your quotation {QUOTE_NUMBER}" with a literal
      // {SIGN_URL} instead of invoice details — skip them for invoices and let
      // the server build the proper invoice body.
      const skipForInvoice = (template: string | null) =>
        kind === "invoice" && !!template && looksLikeQuotationTemplate(template);
      if (!subjectTouched.current && defaults.subject && !skipForInvoice(defaults.subject)) {
        setSubject(fillTemplate(defaults.subject, allVars));
      }
      if (!messageTouched.current && defaults.message && !skipForInvoice(defaults.message)) {
        setMessage(fillTemplate(defaults.message, allVars));
      }
    },
    [defaults, kind],
  );

  return {
    applyDefaults,
    markSubjectTouched: useCallback(() => {
      subjectTouched.current = true;
    }, []),
    markMessageTouched: useCallback(() => {
      messageTouched.current = true;
    }, []),
  };
}
