/**
 * Best-effort UK phone → E.164 normalization for WhatsApp deep links.
 *
 * WhatsApp's wa.me links require the full international form: country code,
 * digits only, no leading zero, no spaces. UK numbers start 0 → 44.
 * Returns null when the number can't be interpreted confidently (the send
 * panels show a hint asking for the country code in that case).
 */
export function toE164(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/[^\d+]/g, "");
  if (!digits) return null;

  const validLength = (d: string) => d.length >= 8 && d.length <= 15;

  if (digits.startsWith("+")) {
    const rest = digits.slice(1);
    return validLength(rest) ? rest : null;
  }
  if (digits.startsWith("00")) {
    // International dialling prefix (00 44 ...)
    const rest = digits.slice(2);
    return validLength(rest) ? rest : null;
  }
  if (digits.startsWith("0")) {
    const rest = "44" + digits.slice(1);
    return validLength(rest) ? rest : null;
  }
  if (digits.startsWith("44") && digits.length >= 11) {
    return validLength(digits) ? digits : null;
  }
  if (digits.length === 10 && digits.startsWith("7")) {
    // UK mobile with the leading 0 already stripped ("7911 123 456")
    return "44" + digits;
  }
  return null;
}