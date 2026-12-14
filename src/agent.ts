import { Command, MemorySaver } from '@langchain/langgraph';
import { buildGraph } from './graph/graph';
import type { AgentDeps } from './graph/nodes';
import { buildResult, renderSummary } from './graph/result';
import type { AgentResult, ApprovalDecision } from './schemas';
import { newTraceId } from './utils/ids';

export interface RunOptions {
  caseId?: string;
  autoApprove?: boolean;
  dryRun?: boolean;
  traceId?: string;
}
export interface RunOutput {
  result: AgentResult;
  summary: string;
  pendingApproval: boolean;
}

export function createAgent(deps: AgentDeps) {
  const graph = buildGraph(deps).compile({ checkpointer: new MemorySaver() });
  const cfg = (traceId: string) => ({ configurable: { thread_id: traceId }, recursionLimit: 80 });

  async function collect(traceId: string): Promise<RunOutput> {
    const snap = await graph.getState(cfg(traceId));
    const s = snap.values;
    const pending = snap.next.includes('humanApproval');
    const result = pending ? buildResult(s, 'pending_approval') : (s.result ?? buildResult(s));
    return { result, summary: renderSummary(result), pendingApproval: pending };
  }

  return {
    async run(rawInput: unknown, opts: RunOptions = {}): Promise<RunOutput> {
      const traceId = opts.traceId ?? newTraceId();
      deps.tracer.emit(traceId, 'agent', 'run_start', {
        caseId: opts.caseId ?? null,
        autoApprove: !!opts.autoApprove,
        dryRun: !!opts.dryRun,
      });
      await graph.invoke(
        {
          traceId,
          caseId: opts.caseId ?? null,
          startedAt: Date.now(),
          autoApprove: !!opts.autoApprove,
          dryRun: !!opts.dryRun,
          rawInput,
        },
        cfg(traceId),
      );
      return collect(traceId);
    },
    async resume(
      traceId: string,
      approval:
        | ApprovalDecision
        | { action: ApprovalDecision['action']; by?: string; reason?: string; draft?: ApprovalDecision['draft'] },
    ): Promise<RunOutput> {
      const snap = await graph.getState(cfg(traceId));
      if (!snap.next.includes('humanApproval')) throw new Error(`Run ${traceId} is not waiting for approval`);
      await graph.invoke(new Command({ resume: approval }), cfg(traceId));
      return collect(traceId);
    },
    async isWaiting(traceId: string): Promise<boolean> {
      const snap = await graph.getState(cfg(traceId));
      return snap.next.includes('humanApproval');
    },
  };
}
export type Agent = ReturnType<typeof createAgent>;
