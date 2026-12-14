const EMAIL = /([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
const PHONE = /\+?\d[\d\s().-]{7,}\d/g;

export function maskString(s: string): string {
  return s
    .replace(EMAIL, (_m, first: string, domain: string) => `${first}***@${domain}`)
    .replace(PHONE, (m) => (m.replace(/\D/g, '').length >= 8 ? `***${m.replace(/\D/g, '').slice(-2)}` : m));
}

/** Deep-masks emails and phone numbers in any JSON-like value. */
export function maskPII<T>(v: T): T {
  if (typeof v === 'string') return maskString(v) as T;
  if (Array.isArray(v)) return v.map(maskPII) as T;
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, maskPII(x)])) as T;
  }
  return v;
}
