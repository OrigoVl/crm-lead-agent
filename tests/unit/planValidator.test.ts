import { describe, expect, it } from 'vitest';
import { fallbackPlan, validatePlan } from '../../src/guardrails/planValidator';
import type { PlanStep } from '../../src/schemas';

const P = (...tools: string[]): PlanStep[] => tools.map((tool) => ({ tool, args: {}, why: '' }));
const FULL = [
  'search_contacts',
  'search_companies',
  'search_listings',
  'score_lead',
  'assign_broker',
  'propose_upsert_contact',
  'propose_create_lead',
  'propose_create_task',
];

describe('validatePlan', () => {
  it('accepts the full plan', () => expect(validatePlan(P(...FULL), { missingFields: [] }).ok).toBe(true));
  it('rejects tools that are not on the allowlist', () => {
    const v = validatePlan(P('search_contacts', 'delete_contact', 'send_email'), { missingFields: [] });
    expect(v.ok).toBe(false);
    expect(v.errors.join()).toContain('delete_contact');
  });
  it('requires search_contacts before propose_upsert_contact', () => {
    const v = validatePlan(P('propose_upsert_contact'), { missingFields: [] });
    expect(v.errors.join()).toContain('must come after search_contacts');
  });
  it('requires lead prerequisites and orders task after lead', () => {
    expect(
      validatePlan(P('search_contacts', 'propose_upsert_contact', 'propose_create_lead'), { missingFields: [] }).ok,
    ).toBe(false);
    expect(validatePlan(P('propose_create_task'), { missingFields: [] }).ok).toBe(false);
  });
  it('rejects a plan that skips a mandatory step (live gpt-4o-mini plan left out search_listings)', () => {
    const noListings = FULL.filter((t) => t !== 'search_listings');
    const v = validatePlan(P(...noListings), { missingFields: [] });
    expect(v.ok).toBe(false);
    expect(v.errors.join()).toContain('missing required step: search_listings');
  });
  it('search_listings is not required while requirements are incomplete', () => {
    const noListings = FULL.filter((t) => t !== 'search_listings');
    expect(validatePlan(P(...noListings), { missingFields: ['size'] }).ok).toBe(true);
  });
  it('every plan the fallback produces is itself valid', () => {
    for (const m of [[], ['size'], ['propertyType', 'size', 'submarkets']])
      expect(validatePlan(fallbackPlan(m), { missingFields: m }).ok).toBe(true);
  });
  it('rejects more than 10 steps, empty plans and duplicate tools', () => {
    expect(validatePlan(P(...Array(11).fill('search_contacts')), { missingFields: [] }).errors.join()).toContain(
      'max is 10',
    );
    expect(validatePlan([], { missingFields: [] }).ok).toBe(false);
    expect(validatePlan(P('search_contacts', 'search_contacts'), { missingFields: [] }).ok).toBe(false);
  });
  it('forbids a qualified lead when fields are missing', () => {
    const steps = P(...FULL);
    steps[6]!.args = { status: 'qualified' };
    expect(validatePlan(steps, { missingFields: ['size'] }).ok).toBe(false);
    expect(validatePlan(steps, { missingFields: [] }).ok).toBe(true);
  });
  it('fallback plan is itself valid and skips listing search when fields are missing', () => {
    expect(validatePlan(fallbackPlan([]), { missingFields: [] }).ok).toBe(true);
    const fb = fallbackPlan(['size']);
    expect(fb.map((s) => s.tool)).not.toContain('search_listings');
    expect(validatePlan(fb, { missingFields: ['size'] }).ok).toBe(true);
  });
});
