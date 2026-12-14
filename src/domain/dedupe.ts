import { corporateDomain, jaroWinkler, normalizeCompany, normalizeName } from './text';

export const THRESHOLDS = { existing: 0.9, possible: 0.75 } as const;
export type MatchKind = 'existing' | 'possible_duplicate' | 'new';

export interface ContactRow {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string;
  phone: string | null;
  company_id: string | null;
}
export interface CompanyRow {
  id: string;
  name: string;
  domain: string | null;
  industry: string | null;
}
export interface Candidate {
  id: string;
  similarity: number;
  reason: string;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
export const fullName = (c: Pick<ContactRow, 'first_name' | 'last_name'>) =>
  [c.first_name, c.last_name].filter(Boolean).join(' ');

export function classify(top: Candidate | undefined): MatchKind {
  if (!top) return 'new';
  if (top.similarity >= THRESHOLDS.existing) return 'existing';
  if (top.similarity >= THRESHOLDS.possible) return 'possible_duplicate';
  return 'new';
}

export function findContactCandidates(
  contacts: ContactRow[],
  q: { email?: string | null; name?: string | null; companyName?: string | null },
  companyNameById: Map<string, string> = new Map(),
): Candidate[] {
  const email = q.email?.trim().toLowerCase() ?? null;
  const qName = q.name ? normalizeName(q.name) : null;
  const qDomain = corporateDomain(email);
  const qCompany = q.companyName ? normalizeCompany(q.companyName) : null;
  const out: Candidate[] = [];
  for (const c of contacts) {
    if (email && c.email.toLowerCase() === email) {
      out.push({ id: c.id, similarity: 1, reason: 'exact_email' });
      continue;
    }
    const cName = normalizeName(fullName(c));
    const nameSim = qName && cName ? jaroWinkler(qName, cName) : null;
    if (nameSim === null) continue;
    if (qDomain && qDomain === corporateDomain(c.email)) {
      if (nameSim >= 0.9) out.push({ id: c.id, similarity: 0.9, reason: 'same_domain_similar_name' });
      else if (nameSim >= THRESHOLDS.possible)
        out.push({ id: c.id, similarity: r2(nameSim), reason: 'same_domain_name_variant' });
      continue;
    }
    const cCompany = c.company_id ? companyNameById.get(c.company_id) : undefined;
    if (qCompany && cCompany && normalizeCompany(cCompany) === qCompany && nameSim >= 0.95) {
      out.push({ id: c.id, similarity: 0.8, reason: 'same_company_same_name' });
    }
    // same name alone (different company/domain) is deliberately NOT a candidate: different people
  }
  return out.sort((a, b) => b.similarity - a.similarity || a.id.localeCompare(b.id));
}

export function findCompanyCandidates(
  companies: CompanyRow[],
  q: { domain?: string | null; name?: string | null },
): Candidate[] {
  const domain = q.domain?.toLowerCase() ?? null;
  const qName = q.name ? normalizeCompany(q.name) : null;
  const out: Candidate[] = [];
  for (const c of companies) {
    if (domain && c.domain && c.domain.toLowerCase() === domain) {
      out.push({ id: c.id, similarity: 1, reason: 'exact_domain' });
      continue;
    }
    if (qName) {
      const sim = jaroWinkler(qName, normalizeCompany(c.name));
      // Name alone is weak evidence (Jaro-Winkler over-rewards a shared prefix: "NordLab" vs "Northwind Traders" = 0.77),
      // so a name-only company match needs a near-identical name (typo level, >= 0.9). Domains are the real evidence.
      if (sim >= THRESHOLDS.existing) out.push({ id: c.id, similarity: r2(sim), reason: 'similar_name' });
    }
  }
  return out.sort((a, b) => b.similarity - a.similarity || a.id.localeCompare(b.id));
}
