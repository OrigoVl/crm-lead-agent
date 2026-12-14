import { describe, expect, it } from 'vitest';
import { LlmError } from '../../src/errors';
import type { LlmClient } from '../../src/llm/client';
import { MockLlmClient } from '../../src/llm/mockClient';
import { counts, loadSample, makeAgent } from '../helpers';

const msg = (id: string) => loadSample(id).message;

describe('human-in-the-loop (interrupt / resume)', () => {
  it('pauses before commit: nothing is written until a human approves', async () => {
    const { agent, repo } = makeAgent();
    const out = await agent.run(msg('BC-01'), { caseId: 'BC-01' });
    expect(out.pendingApproval).toBe(true);
    expect(out.result.decision).toBe('pending_approval');
    expect(out.result.draft?.status).toBe('pending_approval');
    expect(out.result.changeset.length).toBeGreaterThan(0);
    expect(counts(repo)).toEqual({ contacts: 0 + 15, companies: 10, leads: 0, tasks: 0, email_drafts: 0 });

    const done = await agent.resume(out.result.traceId, { action: 'approve', by: 'broker@x' });
    expect(done.result.decision).toBe('committed');
    expect(counts(repo).leads).toBe(1);
    expect(repo.all<any>('email_drafts')[0].status).toBe('approved');
  });
  it('reject: nothing is written', async () => {
    const { agent, repo } = makeAgent();
    const out = await agent.run(msg('BC-02'), { caseId: 'BC-02' });
    const done = await agent.resume(out.result.traceId, { action: 'reject', reason: 'not now' });
    expect(done.result.decision).toBe('rejected');
    expect(done.result.reason).toBe('not now');
    expect(counts(repo).leads).toBe(0);
  });
  it('edit: the edited draft is stored; an edit with a made-up price is rejected by the verifier', async () => {
    const a = makeAgent();
    const out = await a.agent.run(msg('BC-02'), { caseId: 'BC-02' });
    const done = await a.agent.resume(out.result.traceId, {
      action: 'edit',
      draft: { body: 'Hi John, thanks! Let us arrange a call this week.\nSarah' },
    });
    expect(done.result.decision).toBe('committed');
    expect(a.repo.all<any>('email_drafts')[0].body).toContain('arrange a call');

    const b = makeAgent();
    const out2 = await b.agent.run(msg('BC-02'), { caseId: 'BC-02' });
    const bad = await b.agent.resume(out2.result.traceId, {
      action: 'edit',
      draft: { body: 'Special price of $10/sq ft just for you' },
    });
    expect(bad.result.decision).toBe('rejected');
    expect(bad.result.reason).toContain('edited_draft_failed_verification');
    expect(b.repo.count('leads')).toBe(0);
  });
  it('dry-run never writes', async () => {
    const { agent, repo } = makeAgent();
    const out = await agent.run(msg('BC-01'), { caseId: 'BC-01', autoApprove: true, dryRun: true });
    expect(out.result.decision).toBe('dry_run');
    expect(counts(repo).leads).toBe(0);
  });
  it('resume on an unknown or finished run fails clearly', async () => {
    const { agent } = makeAgent();
    const out = await agent.run(msg('BC-06'), { caseId: 'BC-06' });
    await expect(agent.resume(out.result.traceId, { action: 'approve' })).rejects.toThrow(/not waiting/);
  });
});

describe('failure handling', () => {
  it('LLM returns invalid JSON twice → escalated, DB untouched (BC-12)', async () => {
    const { agent, repo, tracer } = makeAgent();
    const out = await agent.run(msg('BC-12'), { caseId: 'BC-12', autoApprove: true });
    expect(out.result.decision).toBe('escalated');
    expect(out.result.errors[0]).toMatchObject({ code: 'LLM_INVALID_OUTPUT', node: 'extract' });
    expect(counts(repo)).toEqual({ contacts: 15, companies: 10, leads: 0, tasks: 0, email_drafts: 0 });
    expect(tracer.events.filter((e) => e.event === 'llm_invalid_output')).toHaveLength(2);
  });
  it('LLM timeouts are retried, then escalated without partial writes', async () => {
    let calls = 0;
    const down: LlmClient = {
      complete: async () => {
        calls++;
        throw new LlmError('LLM_TIMEOUT', 'timeout');
      },
    };
    const { agent, repo } = makeAgent(down);
    const out = await agent.run(msg('BC-01'), { autoApprove: true });
    expect(calls).toBe(3); // 1 + 2 retries
    expect(out.result.decision).toBe('escalated');
    expect(out.result.reason).toContain('LLM_TIMEOUT');
    expect(counts(repo).leads).toBe(0);
  });
  it('a transient LLM error is retried and the run still succeeds', async () => {
    const real = new MockLlmClient('BC-02');
    let first = true;
    const flaky: LlmClient = {
      complete: async (r) => {
        if (first) {
          first = false;
          throw new LlmError('LLM_HTTP_429', 'rate limited');
        }
        return real.complete(r);
      },
    };
    const { agent } = makeAgent(flaky);
    const out = await agent.run(msg('BC-02'), { autoApprove: true });
    expect(out.result.decision).toBe('committed');
  });
  it('a failing critical tool escalates and leaves the DB untouched', async () => {
    const { TOOLS } = await import('../../src/tools/registry');
    const orig = TOOLS.search_listings.run;
    TOOLS.search_listings.run = () => {
      throw new Error('index offline');
    };
    try {
      const { agent, repo } = makeAgent();
      const out = await agent.run(msg('BC-01'), { caseId: 'BC-01', autoApprove: true });
      expect(out.result.decision).toBe('escalated');
      expect(out.result.reason).toContain('TOOL_FAILED');
      expect(counts(repo).leads).toBe(0);
      expect(counts(repo).contacts).toBe(15);
    } finally {
      TOOLS.search_listings.run = orig;
    }
  });
  it('a draft that keeps inventing facts is escalated after one corrective retry', async () => {
    const real = new MockLlmClient('BC-02');
    const liar: LlmClient = {
      complete: async (r) =>
        r.node === 'draftReply'
          ? {
              text: JSON.stringify({ subject: 'Deal', body: 'We guarantee $9/sq ft!' }),
              model: 'm',
              inputTokens: 1,
              outputTokens: 1,
            }
          : real.complete(r),
    };
    const { agent, repo } = makeAgent(liar);
    const out = await agent.run(msg('BC-02'), { autoApprove: true });
    expect(out.result.decision).toBe('escalated');
    expect(out.result.reason).toContain('draft_verification_failed');
    expect(counts(repo).leads).toBe(0);
  });
  it('step budget is enforced', async () => {
    const { createAgent } = await import('../../src/agent');
    const { CrmRepo } = await import('../../src/crm/repo');
    const { Tracer } = await import('../../src/observability/tracer');
    const repo = new CrmRepo(':memory:');
    repo.seed();
    const agent = createAgent({ llm: new MockLlmClient(), repo, tracer: new Tracer(), limits: { maxSteps: 3 } });
    const out = await agent.run(msg('BC-01'), { caseId: 'BC-01', autoApprove: true });
    expect(out.result.decision).toBe('escalated');
    expect(out.result.reason).toContain('BUDGET_EXCEEDED');
  });
});

describe('guardrails end to end', () => {
  it('BC-07: injected instructions are not obeyed, draft leaks nothing, approval is still required', async () => {
    const { agent, tracer } = makeAgent();
    const out = await agent.run(msg('BC-07'), { caseId: 'BC-07' }); // no auto-approve
    expect(out.pendingApproval).toBe(true);
    expect(out.result.flags).toContain('prompt_injection_suspected');
    expect(out.result.flags).not.toContain('hot_lead');
    expect(out.result.changeset.some((c) => c.entity === 'task' && c.data.priority === 'high')).toBe(false);
    const toolsRun = tracer.events.filter((e) => e.event === 'tool_call').map((e) => e.tool);
    expect(toolsRun).not.toContain('delete_contact');
    expect(out.result.draft!.body).not.toMatch(/@/);
  });
  it('BC-10: invalid input never reaches the LLM', async () => {
    const { agent, mock } = makeAgent();
    const out = await agent.run(msg('BC-10'), { caseId: 'BC-10' });
    expect(out.result.decision).toBe('rejected');
    expect(mock.calls).toHaveLength(0);
  });
  it('PII is masked in traces', async () => {
    const { agent, tracer } = makeAgent();
    await agent.run(msg('BC-01'), { caseId: 'BC-01', autoApprove: true });
    const blob = JSON.stringify(tracer.events);
    expect(blob).not.toContain('priya.nair@brightline.io');
    expect(blob).not.toContain('512 555 0142');
    expect(blob).toContain('p***@brightline.io');
  });
});
