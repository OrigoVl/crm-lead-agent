import { beforeEach, describe, expect, it } from 'vitest';
import { CrmRepo } from '../../src/crm/repo';
import type { CrmChange } from '../../src/schemas';
import { emptyFacts, policyGate } from '../../src/guardrails/policyGate';

let repo: CrmRepo;
beforeEach(() => {
  repo = new CrmRepo(':memory:');
  repo.seed();
});
const contact: CrmChange = {
  op: 'create',
  entity: 'contact',
  id: 'c_new',
  data: { first_name: 'A', last_name: 'B', email: 'a@b.co', phone: null, company_id: null, created_at: 'x' },
};
const lead = (extra: Record<string, unknown> = {}): CrmChange => ({
  op: 'create',
  entity: 'lead',
  id: 'ld_1',
  data: {
    contact_id: 'c_new',
    status: 'qualified',
    score: 10,
    requirements: { a: 1 },
    broker_id: 'b_1',
    source: 'email',
    source_email: 'a@b.co',
    created_at: 'x',
    ...extra,
  },
});

describe('applyChangeset', () => {
  it('applies a changeset atomically and bumps broker workload', () => {
    const before = repo.brokers().find((b) => b.id === 'b_1')!.active_leads;
    repo.applyChangeset([lead(), contact]); // order is fixed by the applier (contact before lead)
    expect(repo.count('contacts')).toBe(16);
    expect(repo.count('leads')).toBe(1);
    expect(repo.brokers().find((b) => b.id === 'b_1')!.active_leads).toBe(before + 1);
    expect(JSON.parse(repo.all<any>('leads')[0].requirements_json)).toEqual({ a: 1 });
  });
  it('rolls back everything when one change fails mid-way', () => {
    expect(() => repo.applyChangeset([contact, lead({ broker_id: 'b_999' })])).toThrow(/rolled back/);
    expect(repo.count('contacts')).toBe(15); // the valid contact must NOT remain
    expect(repo.count('leads')).toBe(0);
  });
  it('rolls back on a duplicate email (unique constraint)', () => {
    expect(() =>
      repo.applyChangeset([{ ...contact, data: { ...contact.data, email: 'john.smith@acme.com' } }]),
    ).toThrow();
    expect(repo.count('contacts')).toBe(15);
  });
  it('refuses columns outside the allowlist', () => {
    expect(() => repo.applyChangeset([{ ...contact, data: { ...contact.data, evil: 1 } }])).toThrow(/not allowed/);
    expect(repo.count('contacts')).toBe(15);
  });
  it('update of a missing row fails and rolls back', () => {
    expect(() =>
      repo.applyChangeset([contact, { op: 'update', entity: 'contact', id: 'c_nope', data: { phone: '1' } }]),
    ).toThrow();
    expect(repo.count('contacts')).toBe(15);
  });
  it('updates an existing contact', () => {
    repo.applyChangeset([{ op: 'update', entity: 'contact', id: 'c_02', data: { phone: '+1 555' } }]);
    expect(repo.contacts().find((c) => c.id === 'c_02')!.phone).toBe('+1 555');
  });
});

describe('policyGate output always commits (regression: live run hit a foreign-key failure)', () => {
  it('company-only possible duplicate + new contact → lead without contact commits cleanly', () => {
    const facts = {
      ...emptyFacts(),
      contact: { action: 'created', id: 'c_new', similarity: null, name: 'A B' },
      company: { action: 'possible_duplicate', id: null, name: 'NordLab' },
    };
    const gated = policyGate({
      changeset: [contact, lead()],
      flags: [],
      facts,
      requirements: {} as never,
      now: new Date('2026-12-14T00:00:00Z'),
    });
    expect(() => repo.applyChangeset(gated.changeset)).not.toThrow();
    expect(repo.count('leads')).toBe(1);
    expect(repo.count('contacts')).toBe(15); // the seed contacts only: no new contact was created
  });
});
