export interface BrokerRow {
  id: string;
  name: string;
  email: string;
  submarkets: string[];
  specialties: string[];
  seniority: 'junior' | 'mid' | 'senior';
  active_leads: number;
}
const RANK = { junior: 0, mid: 1, senior: 2 } as const;

export function assignBroker(
  brokers: BrokerRow[],
  q: { submarkets: string[]; propertyType: string | null; hot: boolean },
): { brokerId: string; name: string; email: string; reason: string } | null {
  if (!brokers.length) return null;
  const wanted = q.submarkets.map((s) => s.toLowerCase());
  const scored = brokers.map((b) => {
    const region = wanted.some((s) => b.submarkets.some((x) => x.toLowerCase() === s));
    const type = !!q.propertyType && b.specialties.includes(q.propertyType);
    return { b, region, type, tier: (region ? 2 : 0) + (type ? 1 : 0) };
  });
  const best = Math.max(...scored.map((s) => s.tier));
  const pool = scored.filter((s) => s.tier === best);
  pool.sort(
    (a, c) =>
      (q.hot ? RANK[c.b.seniority] - RANK[a.b.seniority] : 0) ||
      a.b.active_leads - c.b.active_leads ||
      a.b.id.localeCompare(c.b.id),
  );
  const w = pool[0]!;
  const parts: string[] = [];
  if (w.region) parts.push(`covers ${q.submarkets.join('/')}`);
  if (w.type) parts.push(`${q.propertyType} specialist`);
  if (!parts.length) parts.push('no regional/type match, lowest workload');
  if (q.hot) parts.push(`${w.b.seniority} (hot lead)`);
  parts.push(`${w.b.active_leads} active leads`);
  return { brokerId: w.b.id, name: w.b.name, email: w.b.email, reason: parts.join(', ') };
}
