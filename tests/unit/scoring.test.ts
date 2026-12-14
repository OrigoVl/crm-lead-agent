import { describe, expect, it } from 'vitest';
import { HOT_THRESHOLD, isHot, scoreLead } from '../../src/domain/scoring';
import type { LeadRequirements } from '../../src/schemas';

const base: LeadRequirements = {
  propertyType: 'office',
  sizeMin: null,
  sizeMax: null,
  submarkets: [],
  budgetPerSqft: null,
  timeline: null,
  contactName: null,
  companyName: null,
  phone: null,
  language: 'en',
  missingFields: [],
};
const now = new Date('2026-12-12T00:00:00Z');
const score = (r: Partial<LeadRequirements>, corp = false, existing = false) =>
  scoreLead({ requirements: { ...base, ...r }, corporateDomain: corp, existingClient: existing, now });
const rules = (x: ReturnType<typeof score>) => x.breakdown.map((b) => b.rule);

describe('scoreLead', () => {
  it('size > 10k: boundary 10000 does not score, 10001 does', () => {
    expect(rules(score({ sizeMin: 10000, sizeMax: 10000 }))).not.toContain('size_gt_10k');
    expect(rules(score({ sizeMax: 10001 }))).toContain('size_gt_10k');
  });
  it('timeline < 3 months', () => {
    expect(rules(score({ timeline: '2027-02' }))).toContain('timeline_lt_3m'); // Feb 1 is 51 days away
    expect(rules(score({ timeline: '2027-03' }))).toContain('timeline_lt_3m'); // Mar 1 is 79 days away
    expect(rules(score({ timeline: '2027-04' }))).not.toContain('timeline_lt_3m'); // 110 days
  });
  it('corporate domain, budget and existing client', () => {
    expect(score({}, true).score).toBe(15);
    expect(score({ budgetPerSqft: 40 }).score).toBe(10);
    expect(score({}, false, true).score).toBe(15);
  });
  it('sums the rules, explains each one, and flags hot at 80', () => {
    const s = score({ sizeMax: 20000, timeline: '2027-01', budgetPerSqft: 30 }, true, true);
    expect(s.score).toBe(85);
    expect(s.breakdown).toHaveLength(5);
    expect(isHot(79)).toBe(false);
    expect(isHot(HOT_THRESHOLD)).toBe(true);
  });
  it('scores 0 when nothing applies', () => expect(score({}).score).toBe(0));
});
