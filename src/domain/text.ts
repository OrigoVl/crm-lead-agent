export function jaro(a: string, b: string): number {
  if (a === b) return 1;
  const la = a.length,
    lb = b.length;
  if (!la || !lb) return 0;
  const md = Math.max(0, Math.floor(Math.max(la, lb) / 2) - 1);
  const am = new Array<boolean>(la).fill(false);
  const bm = new Array<boolean>(lb).fill(false);
  let m = 0;
  for (let i = 0; i < la; i++) {
    for (let j = Math.max(0, i - md); j < Math.min(lb, i + md + 1); j++) {
      if (!bm[j] && a[i] === b[j]) {
        am[i] = bm[j] = true;
        m++;
        break;
      }
    }
  }
  if (!m) return 0;
  let t = 0,
    k = 0;
  for (let i = 0; i < la; i++) {
    if (am[i]) {
      while (!bm[k]) k++;
      if (a[i] !== b[k]) t++;
      k++;
    }
  }
  t /= 2;
  return (m / la + m / lb + (m - t) / m) / 3;
}

export function jaroWinkler(a: string, b: string, p = 0.1): number {
  const j = jaro(a, b);
  let l = 0;
  while (l < 4 && l < a.length && l < b.length && a[l] === b[l]) l++;
  return j + l * p * (1 - j);
}

export function normalizeName(s: string): string {
  let n = s.trim();
  if (n.includes(',')) n = n.split(',').reverse().join(' '); // "Smith, John" -> "John Smith"
  return n
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const COMPANY_SUFFIXES = /\b(inc|incorporated|corp|corporation|llc|ltd|limited|gmbh|co|company|group|тов|пат)\b/g;
export function normalizeCompany(s: string): string {
  return normalizeName(s).replace(COMPANY_SUFFIXES, '').replace(/\s+/g, ' ').trim();
}

export const PUBLIC_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'yahoo.com',
  'icloud.com',
  'me.com',
  'proton.me',
  'protonmail.com',
  'aol.com',
  'gmx.com',
  'mail.com',
  'ukr.net',
  'i.ua',
  'meta.ua',
]);

export function domainOf(email: string | null | undefined): string | null {
  if (!email || !email.includes('@')) return null;
  return email.split('@')[1]!.trim().toLowerCase();
}
/** Company domain, or null for public mail providers. */
export function corporateDomain(email: string | null | undefined): string | null {
  const d = domainOf(email);
  return d && !PUBLIC_DOMAINS.has(d) ? d : null;
}
