"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { clientApi } from "@/lib/client-api";

/**
 * Fill {TOKEN} placeholders the same way the server does (see src/server/email.ts).
 * Unknown tokens are left untouched.
 */
export function fillEmailTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{([A-Z_]+)\}/g, (m, key: string) => vars[key] ?? m);
}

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
export function useEmailDefaults() {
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
      if (!subjectTouched.current && defaults.subject) setSubject(fillEmailTemplate(defaults.subject, allVars));
      if (!messageTouched.current && defaults.message) setMessage(fillEmailTemplate(defaults.message, allVars));
    },
    [defaults],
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
