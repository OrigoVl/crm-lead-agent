import { describe, expect, it } from 'vitest';
import { AgentResultSchema } from '../../src/schemas';
import { counts, loadExpected, loadSample, makeAgent, sampleIds } from '../helpers';

describe('e2e: business cases BC-01..BC-12 (MockLLM, auto-approve)', () => {
  for (const id of sampleIds()) {
    it(`${id}: ${loadSample(id).description}`, async () => {
      const exp = loadExpected(id);
      const { agent, repo, mock } = makeAgent();
      const before = counts(repo);
      const out = await agent.run(loadSample(id).message, { caseId: id, autoApprove: true });
      const r = out.result;
      AgentResultSchema.parse(r); // result always matches the public schema

      expect(r.decision).toBe(exp.decision);
      if (exp.triage) expect(r.triage).toBe(exp.triage);
      if (exp.reasonContains) expect(r.reason).toContain(exp.reasonContains);
      for (const f of exp.flags ?? []) expect(r.flags).toContain(f);
      for (const f of exp.notFlags ?? []) expect(r.flags).not.toContain(f);
      if (exp.contact) expect(r.contact?.action).toBe(exp.contact);
      if (exp.company) expect(r.company?.action).toBe(exp.company);
      if (exp.leadStatus) expect(r.lead?.status).toBe(exp.leadStatus);
      if (exp.score !== undefined) expect(r.lead?.score).toBe(exp.score);
      if (exp.listings?.min !== undefined) expect(r.matchedListings.length).toBeGreaterThanOrEqual(exp.listings.min);
      if (exp.listings?.max !== undefined) expect(r.matchedListings.length).toBeLessThanOrEqual(exp.listings.max);
      if (exp.broker) expect(r.assignedBroker?.id).toBe(exp.broker);
      if (exp.draftLanguage) expect(r.draft?.language).toBe(exp.draftLanguage);
      if (exp.missing) expect(r.lead?.requirements.missingFields).toEqual(exp.missing);
      if (exp.llmCalls !== undefined) expect(mock.calls.length).toBe(exp.llmCalls);
      if (exp.extraction) expect(r.lead?.requirements).toMatchObject(exp.extraction);

      // database state after commit
      const after = counts(repo);
      for (const t of Object.keys(exp.db))
        expect(after[t as keyof typeof after] - before[t as keyof typeof before], `rows added to ${t}`).toBe(exp.db[t]);
      if (exp.taskTypes) {
        const types = repo.all<{ type: string }>('tasks').map((t) => t.type);
        for (const t of exp.taskTypes) expect(types).toContain(t);
      }
    });
  }
});
