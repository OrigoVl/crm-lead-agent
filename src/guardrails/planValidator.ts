import type { PlanStep } from '../schemas';
import { TOOL_NAMES, type ToolName } from '../tools/registry';

export const MAX_PLAN_STEPS = 10;
const REQUIRES: Partial<Record<ToolName, ToolName[]>> = {
  score_lead: ['search_contacts'],
  assign_broker: ['score_lead'],
  propose_upsert_contact: ['search_contacts'],
  propose_create_lead: ['propose_upsert_contact', 'score_lead', 'assign_broker'],
  propose_create_task: ['propose_create_lead'],
};

export function validatePlan(steps: PlanStep[], ctx: { missingFields: string[] }): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!steps.length) errors.push('plan is empty');
  if (steps.length > MAX_PLAN_STEPS) errors.push(`plan has ${steps.length} steps, max is ${MAX_PLAN_STEPS}`);
  const seen = new Set<string>();
  for (const [i, s] of steps.entries()) {
    if (!(TOOL_NAMES as readonly string[]).includes(s.tool)) {
      errors.push(`step ${i + 1}: tool "${s.tool}" is not allowed`);
      continue;
    }
    if (seen.has(s.tool)) errors.push(`step ${i + 1}: tool "${s.tool}" used more than once`);
    for (const dep of REQUIRES[s.tool as ToolName] ?? []) {
      if (!seen.has(dep)) errors.push(`step ${i + 1}: ${s.tool} must come after ${dep}`);
    }
    if (s.tool === 'propose_create_lead' && ctx.missingFields.length && s.args?.status === 'qualified') {
      errors.push(
        `step ${i + 1}: lead cannot be "qualified" while fields are missing (${ctx.missingFields.join(', ')})`,
      );
    }
    seen.add(s.tool);
  }
  // Mandatory steps: the LLM chooses the order and the "why", but may not skip a step the workflow needs.
  // (A live run showed a model leaving out search_listings, which silently produced "no listings" without a search.)
  for (const required of fallbackPlan(ctx.missingFields).map((p) => p.tool)) {
    if (steps.length && !seen.has(required)) errors.push(`missing required step: ${required}`);
  }
  return { ok: errors.length === 0, errors };
}

/** Deterministic default plan used when the LLM plan is invalid twice. */
export function fallbackPlan(missingFields: string[]): PlanStep[] {
  const steps: ToolName[] = ['search_contacts', 'search_companies'];
  if (!missingFields.length) steps.push('search_listings');
  steps.push('score_lead', 'assign_broker', 'propose_upsert_contact', 'propose_create_lead', 'propose_create_task');
  return steps.map((tool) => ({ tool, args: {}, why: 'deterministic fallback plan' }));
}
