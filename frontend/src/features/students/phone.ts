/**
 * Phones in the browser (design §3, §9): normalization only decides when the live lookup may run
 * and how a stored number is shown. The server normalizes and judges (AC-4,
 * `shared.text.PhoneNumbers`); these rules mirror it.
 */
const IGNORED = /[\s\u00A0.\-()]/g;

/** E.164 form of a typed phone, or `null` (same rules as the backend). */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.replace(IGNORED, '');
  if (/^[0-9]{8}$/.test(s)) return `+216${s}`;
  const tn = /^(?:\+|00)216([0-9]{8})$/.exec(s);
  if (tn) return `+216${tn[1]}`;
  const intl = /^(?:\+|00)([1-9][0-9]{7,14})$/.exec(s);
  if (intl && !intl[1].startsWith('216')) return `+${intl[1]}`;
  return null;
}

/** `+21698123456` → `+216 98 123 456`; foreign numbers as stored (design Q9). */
export function formatPhone(e164: string | null | undefined): string {
  if (!e164) return '';
  const tn = /^\+216(\d{2})(\d{3})(\d{3})$/.exec(e164);
  return tn ? `+216 ${tn[1]} ${tn[2]} ${tn[3]}` : e164;
}

/**
 * Search box (design G9): a query made of digits and separators is sent as digits only, so
 * "98 12" finds `+21698123456`. Any other query is sent trimmed.
 */
export function searchQuery(raw: string): string {
  const trimmed = raw.trim();
  const digits = trimmed.replace(/[\s.\-+()]/g, '');
  return /^\d+$/.test(digits) ? digits : trimmed;
}
