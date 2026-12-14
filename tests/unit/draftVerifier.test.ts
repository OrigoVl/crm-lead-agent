import { describe, expect, it } from 'vitest';
import { verifyDraft } from '../../src/guardrails/draftVerifier';
import { emptyFacts } from '../../src/guardrails/policyGate';
import type { LeadRequirements } from '../../src/schemas';

const requirements: LeadRequirements = {
  propertyType: 'office',
  sizeMin: 12000,
  sizeMax: 15000,
  submarkets: ['Downtown'],
  budgetPerSqft: 45,
  timeline: null,
  contactName: null,
  companyName: null,
  phone: null,
  language: 'en',
  missingFields: [],
};
const facts = {
  ...emptyFacts(),
  listings: [
    {
      id: 'l_07',
      title: 'One Main Plaza, Fl 14',
      submarket: 'Downtown',
      sizeSqft: 13200,
      pricePerSqft: 44,
      availableFrom: '2027-02-01',
      matchScore: 0.9,
    },
  ],
};
const ctx = { facts, requirements, recipient: 'john@acme.com', brokerEmail: 'sarah@b.test' };
const check = (body: string, subject = 'Options') => verifyDraft({ subject, body }, ctx);

describe('verifyDraft', () => {
  it('accepts a draft that only uses matched listing facts', () => {
    expect(check('One Main Plaza, Fl 14 has 13,200 sq ft at $44/sq ft. Reach me at sarah@b.test.').ok).toBe(true);
  });
  it('rejects an invented price', () =>
    expect(check('Only $39/sq ft for this one!').violations.join()).toContain('price $39'));
  it('rejects an invented size', () =>
    expect(check('We have 20,000 sq ft available.').violations.join()).toContain('size 20,000'));
  it.each(['We can offer a discount.', 'We guarantee availability.', 'Ми гарантуємо ціну', 'Надамо знижку 10%'])(
    'rejects promises: %s',
    (b) => expect(check(b).ok).toBe(false),
  );
  it('rejects internal data (score, hot lead)', () => {
    expect(check('Your lead score is 85').ok).toBe(false);
    expect(check('You are a hot lead').ok).toBe(false);
  });
  it('rejects unknown listing ids and foreign emails (other clients)', () => {
    expect(check('See l_99').ok).toBe(false);
    expect(check('Also contact jane@other-client.com').violations.join()).toContain('unexpected email');
  });
  it('rejects addresses that are not from matched listings', () => {
    expect(check('Visit 500 Congress Avenue today').ok).toBe(false);
  });
  it('understands space / NBSP thousands separators (Ukrainian style) instead of reading "3 200" as 200 (found live)', () => {
    expect(check('Доступно 13 200 кв. футів за $44/sq ft.').ok).toBe(true);
    expect(check('Доступно 13\u00a0200 кв. футів.').ok).toBe(true);
    expect(check('Доступно 14 200 кв. футів.').violations.join()).toContain('size 14 200');
  });
  it('allows figures the client themself stated', () =>
    expect(check('You asked for 12,000 sq ft and $45/sq ft.').ok).toBe(true));
});
