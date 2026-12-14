import { describe, expect, it } from 'vitest';
import { CrmRepo } from '../../src/crm/repo';
import { knownSubmarkets, normalizeRequirements } from '../../src/graph/nodes';
import { LeadRequirementsSchema } from '../../src/schemas';

const repo = new CrmRepo(':memory:');
repo.seed();
const req = (o: Record<string, unknown>) =>
  LeadRequirementsSchema.parse({ propertyType: 'office', sizeMin: 5000, ...o });
const norm = (o: Record<string, unknown>, text = 'We need an office near the Airport, John') =>
  normalizeRequirements(req(o), text, 'john@acme.com', repo);

describe('normalizeRequirements (guards against weak-model output)', () => {
  it('drops placeholder strings like "null" / "none" instead of treating them as a submarket (seen with gpt-4o-mini)', () => {
    expect(norm({ submarkets: ['null'] }).submarkets).toEqual([]);
    expect(norm({ submarkets: ['None', 'N/A', 'Airport'] }).submarkets).toEqual(['Airport']);
  });
  it('a junk-only submarket list makes the lead needs_info (submarkets missing), not a bogus complete lead', () => {
    expect(norm({ submarkets: ['null'] }).missingFields).toContain('submarkets');
  });
  it('canonicalises case against the known submarkets', () => {
    expect(norm({ submarkets: ['airport'] }).submarkets).toEqual(['Airport']);
  });
  it('knownSubmarkets comes from the CRM data and is sorted', () => {
    expect(knownSubmarkets(repo)).toEqual(['Airport', 'Downtown', 'Midtown', 'Riverside', 'Westside']);
  });
});
