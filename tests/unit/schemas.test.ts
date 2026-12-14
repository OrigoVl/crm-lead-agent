import { describe, expect, it } from 'vitest';
import { LeadRequirementsSchema, PlanOutputSchema, validateInbound } from '../../src/schemas';

const code = (raw: unknown) => {
  try {
    validateInbound(raw);
    return 'ok';
  } catch (e: any) {
    return e.code;
  }
};

describe('validateInbound', () => {
  it('accepts a valid message and normalises the sender', () => {
    expect(validateInbound({ from: ' A@B.co ', subject: 's', body: 'hi' })).toMatchObject({
      from: 'a@b.co',
      channel: 'email',
    });
  });
  it.each([
    [{ subject: 's', body: 'x' }, 'MISSING_FROM'],
    [{ from: 'nope', body: 'x' }, 'INVALID_FROM'],
    [{ from: 'a@b.co', body: '   ' }, 'EMPTY_BODY'],
    [{ from: 'a@b.co', body: 'x'.repeat(20001) }, 'BODY_TOO_LONG'],
    [{ from: 'a@b.co', body: 'x', subject: 's'.repeat(501) }, 'SUBJECT_TOO_LONG'],
    [null, 'INVALID_INPUT'],
    [{ from: 'a@b.co', body: 'x', receivedAt: 'yesterday' }, 'INVALID_RECEIVED_AT'],
  ])('%j -> %s', (raw, c) => expect(code(raw)).toBe(c));
  it('accepts the maximum allowed sizes', () =>
    expect(code({ from: 'a@b.co', body: 'x'.repeat(20000), subject: 's'.repeat(500) })).toBe('ok'));
});

describe('LLM output schemas', () => {
  it('fills defaults for missing nullable fields', () => {
    const r = LeadRequirementsSchema.parse({ propertyType: 'office' });
    expect(r).toMatchObject({ sizeMin: null, submarkets: [], language: 'en', missingFields: [] });
  });
  it('rejects wrong types and unknown property types', () => {
    expect(LeadRequirementsSchema.safeParse({ propertyType: 'castle' }).success).toBe(false);
    expect(LeadRequirementsSchema.safeParse({ sizeMin: 'big' }).success).toBe(false);
    expect(LeadRequirementsSchema.safeParse({ timeline: 'soon' }).success).toBe(false);
  });
  it('plan steps default args/why', () => {
    expect(PlanOutputSchema.parse({ steps: [{ tool: 'search_contacts' }] }).steps[0]).toEqual({
      tool: 'search_contacts',
      args: {},
      why: '',
    });
  });
});
