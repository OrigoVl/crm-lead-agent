import { describe, expect, it } from 'vitest';
import { emptyFacts, policyGate } from '../../src/guardrails/policyGate';
import { maskPII } from '../../src/observability/mask';
import type { CrmChange, LeadRequirements } from '../../src/schemas';

const requirements = {} as LeadRequirements;
const now = new Date('2026-12-12T00:00:00Z');
const lead: CrmChange = {
  op: 'create',
  entity: 'lead',
  id: 'ld_1',
  data: { status: 'qualified', contact_id: 'c_new', broker_id: 'b_1' },
};
const contact: CrmChange = { op: 'create', entity: 'contact', id: 'c_new', data: {} };
const company: CrmChange = { op: 'create', entity: 'company', id: 'co_new', data: {} };

describe('policyGate', () => {
  it('always requires approval for the email draft', () => {
    const o = policyGate({ changeset: [lead], flags: [], facts: emptyFacts(), requirements, now });
    expect(o.requiresApproval).toBe(true);
    expect(o.reasons).toContain('email_draft_always_requires_approval');
  });
  it('possible duplicate: drops contact/company creates, sets lead status and adds a review task', () => {
    const facts = { ...emptyFacts(), contact: { action: 'possible_duplicate', id: null, similarity: 0.78, name: 'X' } };
    const o = policyGate({ changeset: [contact, company, lead], flags: [], facts, requirements, now });
    expect(o.flags).toContain('possible_duplicate');
    expect(o.changeset.some((c) => c.entity === 'contact' || c.entity === 'company')).toBe(false);
    expect(o.changeset.find((c) => c.entity === 'lead')!.data).toMatchObject({
      status: 'possible_duplicate',
      contact_id: null,
    });
    expect(o.changeset.find((c) => c.entity === 'task')!.data.type).toBe('review_possible_duplicate');
  });
  it('score 80 → hot lead + high-priority call task; 79 → not hot', () => {
    const hot = policyGate({
      changeset: [lead],
      flags: [],
      facts: { ...emptyFacts(), score: { score: 80, breakdown: [] } },
      requirements,
      now,
    });
    expect(hot.flags).toContain('hot_lead');
    expect(hot.changeset.find((c) => c.entity === 'task')!.data).toMatchObject({
      priority: 'high',
      type: 'call_within_1h',
    });
    const cold = policyGate({
      changeset: [lead],
      flags: [],
      facts: { ...emptyFacts(), score: { score: 79, breakdown: [] } },
      requirements,
      now,
    });
    expect(cold.flags).not.toContain('hot_lead');
  });
  it('injection suspicion is kept and listed as an approval reason', () => {
    const o = policyGate({
      changeset: [lead],
      flags: ['prompt_injection_suspected'],
      facts: emptyFacts(),
      requirements,
      now,
    });
    expect(o.flags).toContain('prompt_injection_suspected');
    expect(o.reasons).toContain('prompt_injection_suspected');
  });
  it('flags no_matching_listings only if a search ran, and relaxed matches', () => {
    expect(
      policyGate({
        changeset: [lead],
        flags: [],
        facts: { ...emptyFacts(), listingsSearched: true },
        requirements,
        now,
      }).flags,
    ).toContain('no_matching_listings');
    expect(policyGate({ changeset: [lead], flags: [], facts: emptyFacts(), requirements, now }).flags).not.toContain(
      'no_matching_listings',
    );
    expect(
      policyGate({ changeset: [lead], flags: [], facts: { ...emptyFacts(), relaxed: true }, requirements, now }).flags,
    ).toContain('relaxed_match');
  });
});

describe('maskPII', () => {
  it('masks emails and phone numbers deeply', () => {
    const m = maskPII({ a: 'john.smith@acme.com', b: ['call +1 512 555 0142 now'], c: { n: 5 } });
    expect(m.a).toBe('j***@acme.com');
    expect(m.b[0]).not.toContain('512 555');
    expect(m.b[0]).toContain('***42');
    expect(m.c.n).toBe(5);
  });
  it('company-only duplicate with a NEW contact: the dropped contact must not stay referenced by the lead (FK crash found live)', () => {
    const facts = {
      ...emptyFacts(),
      contact: { action: 'created', id: 'c_new', similarity: null, name: 'X' },
      company: { action: 'possible_duplicate', id: null, name: 'NordLab' },
    };
    const o = policyGate({ changeset: [contact, lead], flags: [], facts, requirements, now });
    expect(o.changeset.some((c) => c.entity === 'contact')).toBe(false);
    expect(o.changeset.find((c) => c.entity === 'lead')!.data).toMatchObject({
      status: 'possible_duplicate',
      contact_id: null,
    });
  });
  it('possible duplicate keeps the link to an EXISTING contact', () => {
    const facts = {
      ...emptyFacts(),
      contact: { action: 'linked_existing', id: 'c_old', similarity: 1, name: 'X' },
      company: { action: 'possible_duplicate', id: null, name: 'NordLab' },
    };
    const existingLead: CrmChange = { ...lead, data: { ...lead.data, contact_id: 'c_old' } };
    const o = policyGate({ changeset: [existingLead], flags: [], facts, requirements, now });
    expect(o.changeset.find((c) => c.entity === 'lead')!.data.contact_id).toBe('c_old');
  });
});
