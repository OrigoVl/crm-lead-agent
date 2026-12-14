import { beforeEach, describe, expect, it } from 'vitest';
import { CrmRepo } from '../../src/crm/repo';
import { ToolError } from '../../src/errors';
import { runTool } from '../../src/tools/runTool';

let repo: CrmRepo;
const ctx = () => ({ repo, now: new Date('2026-12-12T00:00:00Z') });
beforeEach(() => {
  repo = new CrmRepo(':memory:');
  repo.seed();
});

describe('tools against seeded SQLite', () => {
  it('seed has the expected shape', () => {
    expect(repo.count('contacts')).toBe(15);
    expect(repo.count('brokers')).toBe(5);
    expect(repo.count('listings')).toBeGreaterThanOrEqual(40);
  });
  it('search_contacts: exact email', async () => {
    const r = await runTool('search_contacts', { email: 'john.smith@acme.com', name: null, companyName: null }, ctx());
    expect(r.output).toMatchObject({ match: 'existing', candidateId: 'c_01', similarity: 1 });
  });
  it('search_contacts: same-name different-people stays new', async () => {
    const r = await runTool(
      'search_contacts',
      { email: 'michael.brown@newco.com', name: 'Michael Brown', companyName: 'Newco' },
      ctx(),
    );
    expect(r.output.match).toBe('new');
  });
  it('search_companies by corporate domain; public domain gives no company', async () => {
    expect((await runTool('search_companies', { domain: 'acme.com', name: null }, ctx())).output).toMatchObject({
      match: 'existing',
      candidateId: 'co_1',
    });
    expect((await runTool('search_companies', { domain: null, name: null }, ctx())).output.match).toBe('new');
  });
  it('search_listings returns only available listings that fit', async () => {
    const requirements = {
      propertyType: 'office',
      sizeMin: 12000,
      sizeMax: 15000,
      submarkets: ['Downtown'],
      budgetPerSqft: 45,
      timeline: '2027-06',
      contactName: null,
      companyName: null,
      phone: null,
      language: 'en',
      missingFields: [],
    };
    const r = await runTool('search_listings', { requirements }, ctx());
    expect(r.output.listings.length).toBeGreaterThanOrEqual(3);
    expect(r.output.listings.map((l: any) => l.id)).not.toContain('l_05'); // leased decoy
    expect(r.output.relaxed).toBe(false);
  });
  it('assign_broker picks the senior Airport industrial broker for a hot lead', async () => {
    const r = await runTool('assign_broker', { submarkets: ['Airport'], propertyType: 'industrial', hot: true }, ctx());
    expect(r.output.broker.brokerId).toBe('b_3');
  });
  it('propose_upsert_contact stages creates but never writes to the DB', async () => {
    const r = await runTool(
      'propose_upsert_contact',
      {
        email: 'new.person@newco.io',
        contactName: 'New Person',
        phone: null,
        companyName: 'Newco',
        contactMatch: { match: 'new', candidateId: null, similarity: null },
        companyMatch: { match: 'new', candidateId: null, similarity: null },
      },
      ctx(),
    );
    expect(r.output.changes.map((c: any) => c.entity)).toEqual(['company', 'contact']);
    expect(repo.count('contacts')).toBe(15);
  });
  it('rejects invalid tool input without running it', async () => {
    await expect(runTool('search_contacts', { email: 5 }, ctx())).rejects.toMatchObject({ code: 'TOOL_INPUT_INVALID' });
  });
  it('retries a flaky tool and reports the attempt count; gives up on persistent failure', async () => {
    const { TOOLS } = await import('../../src/tools/registry');
    const orig = TOOLS.assign_broker.run;
    let n = 0;
    TOOLS.assign_broker.run = (i: any, c: any) => {
      if (++n < 3) throw new ToolError('FLAKY', 'temporary');
      return orig(i, c);
    };
    try {
      const ok = await runTool('assign_broker', { submarkets: [], propertyType: null, hot: false }, ctx(), {
        baseMs: 1,
      });
      expect(ok.attempts).toBe(3);
      TOOLS.assign_broker.run = () => {
        throw new ToolError('DOWN', 'down');
      };
      await expect(
        runTool('assign_broker', { submarkets: [], propertyType: null, hot: false }, ctx(), { baseMs: 1 }),
      ).rejects.toMatchObject({ code: 'DOWN' });
    } finally {
      TOOLS.assign_broker.run = orig;
    }
  });
});
