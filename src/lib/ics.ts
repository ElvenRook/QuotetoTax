/**
 * ICS (iCalendar) TEXT value escaping — RFC 5545 §3.3.11.
 */

/** Escape a value for an ICS TEXT property (SUMMARY, DESCRIPTION, …).
 *  Newlines are normalised to \n first so a lone \r or \r\n can never inject
 *  a raw line break (IV-05); then \, ;, and , are escaped, and the remaining
 *  \n becomes the two-character sequence \n. */
export function icsEscape(text: string): string {
  return text
    .replace(/\r\n|\r|\n/g, "\n")
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\n/g, "\\n");
}
