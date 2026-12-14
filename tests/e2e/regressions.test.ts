import { describe, expect, it } from 'vitest';
import { makeAgent } from '../helpers';

/** Regressions found by running real models; each one failed before its fix. */
describe('regressions from live runs', () => {
  it('a relevant but empty enquiry ("do you have anything available?") becomes a needs_info lead, not a silent discard', async () => {
    const { agent, repo } = makeAgent();
    const out = await agent.run(
      {
        from: 'lena.fox@gmail.com',
        subject: 'quick question',
        receivedAt: '2026-12-14T09:00:00Z',
        body: 'Hi! Do you have anything available? We might need some space soon. Thanks, Lena',
      },
      { caseId: 'REG-vague', autoApprove: true },
    );
    expect(out.result.decision).toBe('committed');
    expect(out.result.lead?.status).toBe('needs_info');
    expect(out.result.lead?.requirements.missingFields).toEqual(['propertyType', 'size', 'submarkets']);
    expect(repo.count('leads')).toBe(1);
    expect(repo.all<{ type: string }>('tasks').map((t) => t.type)).toContain('follow_up_missing_info');
  });
});
