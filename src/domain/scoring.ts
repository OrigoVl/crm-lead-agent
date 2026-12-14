import type { LeadRequirements } from '../schemas';

export const HOT_THRESHOLD = 80;
export interface ScoreItem {
  rule: string;
  points: number;
  detail: string;
}
export interface ScoreInput {
  requirements: LeadRequirements;
  corporateDomain: boolean;
  existingClient: boolean;
  now: Date;
}

const DAY = 86_400_000;

export function scoreLead(i: ScoreInput): { score: number; breakdown: ScoreItem[] } {
  const r = i.requirements;
  const breakdown: ScoreItem[] = [];
  const size = Math.max(r.sizeMin ?? 0, r.sizeMax ?? 0);
  if (size > 10_000) breakdown.push({ rule: 'size_gt_10k', points: 25, detail: `${size} sqft` });
  if (r.timeline) {
    const [y, m] = r.timeline.split('-').map(Number);
    const start = Date.UTC(y!, m! - 1, 1);
    if (start - i.now.getTime() < 90 * DAY) breakdown.push({ rule: 'timeline_lt_3m', points: 20, detail: r.timeline });
  }
  if (i.corporateDomain) breakdown.push({ rule: 'corporate_domain', points: 15, detail: 'non-public email domain' });
  if (r.budgetPerSqft) breakdown.push({ rule: 'budget_specified', points: 10, detail: `$${r.budgetPerSqft}/sqft` });
  if (i.existingClient) breakdown.push({ rule: 'existing_client', points: 15, detail: 'contact already in CRM' });
  const score = Math.min(
    100,
    breakdown.reduce((s, b) => s + b.points, 0),
  );
  return { score, breakdown };
}
export const isHot = (score: number) => score >= HOT_THRESHOLD;
