import { Annotation } from '@langchain/langgraph';
import type { ErrorInfo } from '../errors';
import type { Facts } from '../guardrails/policyGate';
import { emptyFacts } from '../guardrails/policyGate';
import type { SanitizedMessage } from '../guardrails/sanitize';
import type { ToolResult } from '../tools/runTool';
import type {
  AgentResult,
  ApprovalDecision,
  CrmChange,
  Decision,
  Flag,
  InboundMessage,
  LeadRequirements,
  PlanStep,
  TriageLabel,
} from '../schemas';

const last = <T>(def: () => T) => Annotation<T>({ reducer: (_a, b) => b, default: def });
const append = <T>() => Annotation<T[]>({ reducer: (a, b) => a.concat(b), default: () => [] });

export interface DraftState {
  language: 'en' | 'uk';
  subject: string;
  body: string;
  status: string;
}

export const AgentState = Annotation.Root({
  traceId: last<string>(() => ''),
  caseId: last<string | null>(() => null),
  startedAt: last<number>(() => Date.now()),
  autoApprove: last<boolean>(() => false),
  dryRun: last<boolean>(() => false),
  rawInput: last<unknown>(() => null),
  input: last<InboundMessage | null>(() => null),
  sanitized: last<SanitizedMessage | null>(() => null),
  flags: Annotation<Flag[]>({ reducer: (a, b) => [...new Set([...a, ...b])], default: () => [] }),
  extraction: last<LeadRequirements | null>(() => null),
  triage: last<TriageLabel | null>(() => null),
  plan: last<PlanStep[]>(() => []),
  planAttempts: last<number>(() => 0),
  planFeedback: last<string | null>(() => null),
  toolResults: append<ToolResult>(),
  facts: last<Facts>(emptyFacts),
  changeset: last<CrmChange[]>(() => []),
  approvalReasons: last<string[]>(() => []),
  draft: last<DraftState | null>(() => null),
  draftAttempts: last<number>(() => 0),
  draftFeedback: last<string | null>(() => null),
  approval: last<ApprovalDecision | null>(() => null),
  decision: last<Decision | null>(() => null),
  reason: last<string | null>(() => null),
  errors: append<ErrorInfo>(),
  stepCount: last<number>(() => 0),
  tokensUsed: Annotation<number>({ reducer: (a, b) => a + b, default: () => 0 }),
  result: last<AgentResult | null>(() => null),
});
export type AgentStateType = typeof AgentState.State;
