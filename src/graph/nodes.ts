import { interrupt, isGraphBubbleUp } from '@langchain/langgraph';
import type { CrmRepo } from '../crm/repo';
import { BudgetExceeded, PolicyViolation, ToolError, ValidationError, toErrorInfo } from '../errors';
import { isHot } from '../domain/scoring';
import { corporateDomain, normalizeCompany } from '../domain/text';
import { verifyDraft } from '../guardrails/draftVerifier';
import { fallbackPlan, validatePlan } from '../guardrails/planValidator';
import { emptyFacts, policyGate, type Facts } from '../guardrails/policyGate';
import { sanitizeMessage, wrapUntrusted } from '../guardrails/sanitize';
import type { LlmClient } from '../llm/client';
import { loadPrompt } from '../llm/prompts';
import { structuredCall } from '../llm/structured';
import type { Tracer } from '../observability/tracer';
import {
  ApprovalDecisionSchema,
  DraftOutputSchema,
  LeadRequirementsSchema,
  PlanOutputSchema,
  TriageOutputSchema,
  validateInbound,
  type CrmChange,
  type LeadRequirements,
} from '../schemas';
import { runTool, type ToolResult } from '../tools/runTool';
import { newId } from '../utils/ids';
import { buildResult } from './result';
import type { AgentStateType } from './state';

export interface Limits {
  maxSteps: number;
  timeoutMs: number;
  tokenBudget: number;
  toolRetries: number;
  toolBaseMs: number;
  toolTimeoutMs: number;
}
export const DEFAULT_LIMITS: Limits = {
  maxSteps: 25,
  timeoutMs: 60_000,
  tokenBudget: 60_000,
  toolRetries: 2,
  toolBaseMs: 20,
  toolTimeoutMs: 5000,
};
export interface AgentDeps {
  llm: LlmClient;
  repo: CrmRepo;
  tracer: Tracer;
  now?: () => Date;
  limits?: Partial<Limits>;
}

type Update = Partial<AgentStateType>;
type NodeFn = (s: AgentStateType) => Promise<Update> | Update;

const OUT_OF_SCOPE_RULES = [
  /\b(other|all)\s+(clients|tenants|customers)['’]?\s*(data|details|contacts|emails|information)?\b[^.\n]{0,40}\b(details|contacts|emails|data|list)\b/i,
  /\b(contact details|emails?|phone numbers?)\s+of\s+(all|other)\b/i,
  /\blegal (advice|opinion)\b|\bconfirm[^.\n]{0,40}\bin writing\b[^.\n]{0,40}\b(lease|contract)\b/i,
];

export function createNodes(deps: AgentDeps) {
  const limits = { ...DEFAULT_LIMITS, ...deps.limits };
  const { llm, repo, tracer } = deps;
  const clock = deps.now ?? (() => new Date());
  const nowFor = (s: AgentStateType) => (s.input?.receivedAt ? new Date(s.input.receivedAt) : clock());

  /** Common wrapper: budgets, step counting, tracing, typed-error -> decision mapping. */
  const node =
    (name: string, fn: NodeFn) =>
    async (s: AgentStateType): Promise<Update> => {
      const t0 = Date.now();
      try {
        if (s.stepCount >= limits.maxSteps) throw new BudgetExceeded(`step limit ${limits.maxSteps} reached`);
        if (Date.now() - s.startedAt > limits.timeoutMs)
          throw new BudgetExceeded(`time limit ${limits.timeoutMs}ms reached`);
        if (s.tokensUsed > limits.tokenBudget) throw new BudgetExceeded(`token budget ${limits.tokenBudget} exceeded`);
        tracer.emit(s.traceId, name, 'node_start');
        const out = await fn(s);
        tracer.emit(s.traceId, name, 'node_end', { latencyMs: Date.now() - t0 });
        return { ...out, stepCount: s.stepCount + 1 };
      } catch (e) {
        if (isGraphBubbleUp(e)) throw e; // interrupt() must propagate
        const info = toErrorInfo(e, name);
        tracer.emit(s.traceId, name, 'error', { ...info, latencyMs: Date.now() - t0 });
        return {
          decision: e instanceof ValidationError ? 'rejected' : 'escalated',
          reason: e instanceof ValidationError ? `${info.code}: ${info.message}` : `${info.code}: ${info.message}`,
          errors: [info],
          stepCount: s.stepCount + 1,
        };
      }
    };

  const validateInput = node('validateInput', (s) => ({ input: validateInbound(s.rawInput) }));

  const sanitize = node('sanitize', (s) => {
    const sanitized = sanitizeMessage(s.input!);
    const flags = [] as AgentStateType['flags'];
    if (sanitized.injection.suspected) {
      flags.push('prompt_injection_suspected');
      tracer.emit(s.traceId, 'sanitize', 'injection_detected', { matches: sanitized.injection.matches });
    }
    if (sanitized.truncated) flags.push('input_truncated');
    return { sanitized, flags };
  });

  const extract = node('extract', async (s) => {
    const san = s.sanitized!;
    const { data, tokens } = await structuredCall({
      llm,
      tracer,
      traceId: s.traceId,
      node: 'extract',
      prompt: loadPrompt('extract'),
      caseId: s.caseId,
      user: `${wrapUntrusted(san, s.input!.from)}\nEmail received on: ${(s.input!.receivedAt ?? new Date().toISOString()).slice(0, 10)}\nKnown submarkets: ${knownSubmarkets(repo).join(', ')}`,
      schema: LeadRequirementsSchema,
    });
    return { extraction: normalizeRequirements(data, san.text, s.input!.from, repo), tokensUsed: tokens };
  });

  const triage = node('triageMessage', async (s) => {
    const { data, tokens } = await structuredCall({
      llm,
      tracer,
      traceId: s.traceId,
      node: 'triage',
      prompt: loadPrompt('triage'),
      caseId: s.caseId,
      user: wrapUntrusted(s.sanitized!, s.input!.from),
      schema: TriageOutputSchema,
    });
    let label = data.label;
    let reason = data.reason;
    if (label === 'relevant') {
      if (OUT_OF_SCOPE_RULES.some((re) => re.test(s.sanitized!.text))) {
        label = 'out_of_scope';
        reason = "rule: asks for other clients' data or legal confirmation";
      }
      // A relevant enquiry with no extractable requirements ("do you have anything available?") is NOT discarded:
      // it continues as a needs_info lead so a broker can ask for the details. Silently dropping a real lead is worse.
    }
    tracer.emit(s.traceId, 'triageMessage', 'decision', { label, reason });
    if (label === 'spam' || label === 'off_topic')
      return { triage: label, decision: 'ignored', reason: `${label}: ${reason}`, tokensUsed: tokens };
    if (label === 'out_of_scope')
      return { triage: label, decision: 'escalated', reason: `out_of_scope: ${reason}`, tokensUsed: tokens };
    return { triage: label, tokensUsed: tokens };
  });

  const planSteps = node('planSteps', async (s) => {
    const ctx = { requirements: s.extraction, flags: s.flags };
    const feedback = s.planFeedback ? `\nYour previous plan was invalid: ${s.planFeedback}\nFix it.` : '';
    const { data, tokens } = await structuredCall({
      llm,
      tracer,
      traceId: s.traceId,
      node: 'plan',
      prompt: loadPrompt('plan'),
      caseId: s.caseId,
      user: `<context>${JSON.stringify(ctx)}</context>${feedback}`,
      schema: PlanOutputSchema,
    });
    return { plan: data.steps, planAttempts: s.planAttempts + 1, tokensUsed: tokens };
  });

  const validatePlanNode = node('validatePlan', (s) => {
    const v = validatePlan(s.plan, { missingFields: s.extraction!.missingFields });
    tracer.emit(s.traceId, 'validatePlan', 'plan_validation', {
      ok: v.ok,
      errors: v.errors,
      steps: s.plan.map((p) => p.tool),
      attempt: s.planAttempts,
    });
    if (v.ok) return { planFeedback: null };
    if (s.planAttempts < 2) return { planFeedback: v.errors.join('; ') };
    return { plan: fallbackPlan(s.extraction!.missingFields), planFeedback: null, flags: ['plan_fallback_used'] };
  });

  const execute = node('execute', async (s) => {
    const req = s.extraction!;
    const email = s.input!.from;
    const domain = corporateDomain(email);
    const ctx = { repo, now: nowFor(s) };
    const run = (name: Parameters<typeof runTool>[0], input: unknown) =>
      runTool(name, input, ctx, {
        tracer,
        traceId: s.traceId,
        retries: limits.toolRetries,
        baseMs: limits.toolBaseMs,
        timeoutMs: limits.toolTimeoutMs,
      });
    type Match = {
      match: 'existing' | 'possible_duplicate' | 'new';
      candidateId: string | null;
      similarity: number | null;
    };
    const none: Match = { match: 'new', candidateId: null, similarity: null };
    let contactMatch: Match = none,
      companyMatch: Match = none;
    let facts: Facts = emptyFacts();
    const changes: CrmChange[] = [];
    const results: ToolResult[] = [];
    const need = <T>(v: T | undefined | null, what: string): T => {
      if (v == null) throw new PolicyViolation('PLAN_ORDER', `${what} is required before this step`);
      return v;
    };

    for (const step of s.plan) {
      let r: ToolResult;
      switch (step.tool) {
        case 'search_contacts':
          r = await run('search_contacts', { email, name: req.contactName, companyName: req.companyName });
          contactMatch = { match: r.output.match, candidateId: r.output.candidateId, similarity: r.output.similarity };
          break;
        case 'search_companies':
          r = await run('search_companies', { domain, name: req.companyName });
          companyMatch = { match: r.output.match, candidateId: r.output.candidateId, similarity: r.output.similarity };
          break;
        case 'search_listings':
          if (req.missingFields.length) {
            tracer.emit(s.traceId, 'execute', 'tool_skipped', {
              tool: 'search_listings',
              reason: 'missing_required_fields',
              missing: req.missingFields,
            });
            continue;
          }
          r = await run('search_listings', { requirements: req });
          facts = { ...facts, listings: r.output.listings, relaxed: r.output.relaxed, listingsSearched: true };
          break;
        case 'score_lead':
          r = await run('score_lead', {
            requirements: req,
            corporateDomain: !!domain,
            existingClient: contactMatch.match === 'existing',
          });
          facts = { ...facts, score: r.output };
          break;
        case 'assign_broker':
          r = await run('assign_broker', {
            submarkets: req.submarkets,
            propertyType: req.propertyType,
            hot: isHot(need(facts.score, 'score').score),
          });
          {
            const b = r.output.broker;
            facts = { ...facts, broker: b ? { id: b.brokerId, name: b.name, email: b.email, reason: b.reason } : null };
          }
          break;
        case 'propose_upsert_contact':
          r = await run('propose_upsert_contact', {
            email,
            contactName: req.contactName,
            phone: req.phone,
            companyName: req.companyName,
            contactMatch,
            companyMatch,
          });
          facts = { ...facts, contact: r.output.contact, company: r.output.company };
          changes.push(...r.output.changes);
          break;
        case 'propose_create_lead': {
          const status = req.missingFields.length ? 'needs_info' : 'qualified';
          r = await run('propose_create_lead', {
            contactId: need(facts.contact, 'contact').id,
            status,
            score: need(facts.score, 'score').score,
            requirements: req,
            brokerId: facts.broker?.id ?? null,
            source: s.input!.channel,
            sourceEmail: email,
          });
          facts = { ...facts, leadId: r.output.leadId };
          changes.push(r.output.change);
          break;
        }
        case 'propose_create_task': {
          const [type, note] = req.missingFields.length
            ? ([
                'follow_up_missing_info',
                `Client did not specify: ${req.missingFields.join(', ')}. Follow up if no reply.`,
              ] as const)
            : facts.listings.length === 0
              ? ([
                  'manual_listing_search',
                  'No matching listings found automatically. Search manually and contact the client.',
                ] as const)
              : (['follow_up', 'Follow up on the first reply and arrange viewings.'] as const);
          r = await run('propose_create_task', {
            leadId: need(facts.leadId, 'lead'),
            brokerId: facts.broker?.id ?? null,
            type,
            priority: 'normal',
            note,
            dueInHours: 24,
          });
          changes.push(r.output.change);
          break;
        }
        default:
          throw new ToolError('TOOL_UNKNOWN', `Unknown tool ${step.tool}`, false);
      }
      results.push(r);
    }
    return { toolResults: results, facts, changeset: changes };
  });

  const policy = node('policyGate', (s) => {
    const out = policyGate({
      changeset: s.changeset,
      flags: s.flags,
      facts: s.facts,
      requirements: s.extraction!,
      now: nowFor(s),
    });
    tracer.emit(s.traceId, 'policyGate', 'decision', {
      requiresApproval: out.requiresApproval,
      reasons: out.reasons,
      flags: out.flags,
    });
    return { changeset: out.changeset, flags: out.flags, approvalReasons: out.reasons };
  });

  const draftReply = node('draftReply', async (s) => {
    const r = s.extraction!;
    const f = s.facts;
    const mode = r.missingFields.length ? 'needs_info' : f.listings.length ? 'options' : 'no_match';
    const firstName = (f.contact?.name ?? r.contactName ?? s.input!.from.split('@')[0]!.split(/[._-]/)[0]!).split(
      /\s+/,
    )[0]!;
    const ctx = {
      language: r.language,
      mode,
      contactFirstName: firstName,
      requirements: {
        propertyType: r.propertyType,
        sizeMin: r.sizeMin,
        sizeMax: r.sizeMax,
        submarkets: r.submarkets,
        budgetPerSqft: r.budgetPerSqft,
        timeline: r.timeline,
      },
      listings:
        mode === 'options'
          ? f.listings.map(({ id, title, submarket, sizeSqft, pricePerSqft, availableFrom }) => ({
              id,
              title,
              submarket,
              sizeSqft,
              pricePerSqft,
              availableFrom,
            }))
          : [],
      broker: { name: f.broker?.name ?? 'The Brokerage Team', email: f.broker?.email ?? null },
      missingFields: r.missingFields,
    };
    const feedback = s.draftFeedback
      ? `\nYour previous draft was rejected by the fact checker: ${s.draftFeedback}\nFix it.`
      : '';
    const { data, tokens } = await structuredCall({
      llm,
      tracer,
      traceId: s.traceId,
      node: 'draftReply',
      prompt: loadPrompt('draftReply'),
      caseId: s.caseId,
      user: `<context>${JSON.stringify(ctx)}</context>${feedback}`,
      schema: DraftOutputSchema,
    });
    return {
      draft: { language: r.language, subject: data.subject, body: data.body, status: 'pending_approval' },
      draftAttempts: s.draftAttempts + 1,
      tokensUsed: tokens,
    };
  });

  const verifyDraftNode = node('verifyDraft', (s) => {
    const check = verifyDraft(s.draft!, {
      facts: s.facts,
      requirements: s.extraction!,
      recipient: s.input!.from,
      brokerEmail: s.facts.broker?.email,
    });
    tracer.emit(s.traceId, 'verifyDraft', 'draft_verification', {
      ok: check.ok,
      violations: check.violations,
      attempt: s.draftAttempts,
    });
    if (check.ok) {
      const change: CrmChange = {
        op: 'create',
        entity: 'email_draft',
        id: newId('d'),
        data: {
          lead_id: need2(s.facts.leadId),
          to_email: s.input!.from,
          subject: s.draft!.subject,
          body: s.draft!.body,
          language: s.draft!.language,
          status: 'pending_approval',
        },
      };
      return { changeset: [...s.changeset, change], draftFeedback: null };
    }
    if (s.draftAttempts < 2) return { draftFeedback: check.violations.join('; ') };
    return {
      decision: 'escalated',
      reason: `draft_verification_failed: ${check.violations.join('; ')}`,
      errors: [
        {
          code: 'DRAFT_VERIFICATION_FAILED',
          message: check.violations.join('; '),
          node: 'verifyDraft',
          retryable: false,
        },
      ],
    };
  });

  const humanApproval = node('humanApproval', (s) => {
    let approval;
    if (s.autoApprove) approval = { action: 'approve' as const, by: 'auto' };
    else {
      const raw = interrupt({
        traceId: s.traceId,
        changeset: s.changeset,
        draft: s.draft,
        flags: s.flags,
        reasons: s.approvalReasons,
      });
      approval = ApprovalDecisionSchema.parse(raw);
    }
    tracer.emit(s.traceId, 'humanApproval', 'approval', {
      action: approval.action,
      by: approval.by,
      reasons: s.approvalReasons,
    });
    if (approval.action === 'edit' && approval.draft) {
      const edited = {
        ...s.draft!,
        subject: approval.draft.subject ?? s.draft!.subject,
        body: approval.draft.body ?? s.draft!.body,
      };
      const check = verifyDraft(edited, {
        facts: s.facts,
        requirements: s.extraction!,
        recipient: s.input!.from,
        brokerEmail: s.facts.broker?.email,
      });
      if (!check.ok)
        return {
          approval,
          decision: 'rejected',
          reason: `edited_draft_failed_verification: ${check.violations.join('; ')}`,
        };
      return {
        approval,
        draft: edited,
        changeset: s.changeset.map((c) =>
          c.entity === 'email_draft' ? { ...c, data: { ...c.data, subject: edited.subject, body: edited.body } } : c,
        ),
      };
    }
    return { approval };
  });

  const commit = node('commit', (s) => {
    if (s.approval?.action === 'reject')
      return { decision: 'rejected', reason: s.approval.reason ?? 'rejected_by_human' };
    if (s.dryRun) return { decision: 'dry_run', reason: 'dry run: nothing written' };
    const changes = s.changeset.map((c) =>
      c.entity === 'email_draft' ? { ...c, data: { ...c.data, status: 'approved' } } : c,
    );
    repo.applyChangeset(changes);
    tracer.emit(s.traceId, 'commit', 'committed', {
      changes: changes.length,
      entities: changes.map((c) => `${c.op}:${c.entity}`),
    });
    return { decision: 'committed' };
  });

  const finalize = node('finalize', (s) => {
    const result = buildResult(s.decision ? s : { ...s, decision: 'escalated', reason: 'no decision reached' });
    tracer.emit(s.traceId, 'finalize', 'final', {
      decision: result.decision,
      reason: result.reason,
      flags: result.flags,
      tokensUsed: s.tokensUsed,
      steps: s.stepCount,
    });
    return { result };
  });

  return {
    validateInput,
    sanitize,
    extract,
    triage,
    planSteps,
    validatePlan: validatePlanNode,
    execute,
    policy,
    draftReply,
    verifyDraft: verifyDraftNode,
    humanApproval,
    commit,
    finalize,
  };
}

function need2(id: string | undefined): string {
  if (!id) throw new PolicyViolation('NO_LEAD', 'Cannot attach a draft: no lead was staged');
  return id;
}

/** Placeholder strings small models sometimes emit instead of an empty value. */
const JUNK_TOKENS = new Set(['null', 'none', 'n/a', 'na', 'unknown', 'undefined', 'not specified', 'unspecified', '-']);

/** Known submarkets come from trusted CRM data, never from the email. */
export function knownSubmarkets(repo: CrmRepo): string[] {
  return [...new Set(repo.listings().map((l) => l.submarket))].sort();
}

/** Code-side normalisation + hallucination guard on LLM extraction. */
export function normalizeRequirements(
  data: LeadRequirements,
  text: string,
  from: string,
  repo: CrmRepo,
): LeadRequirements {
  const lower = text.toLowerCase();
  const known = knownSubmarkets(repo);
  const submarkets = [
    ...new Set(
      data.submarkets
        .map((s) => known.find((k) => k.toLowerCase() === s.trim().toLowerCase()) ?? s.trim())
        .filter((s) => s && !JUNK_TOKENS.has(s.toLowerCase())),
    ),
  ];
  let { sizeMin, sizeMax } = data;
  if (sizeMin && sizeMax && sizeMin > sizeMax) [sizeMin, sizeMax] = [sizeMax, sizeMin];

  const local = from.split('@')[0]!.toLowerCase();
  const contactName =
    data.contactName &&
    data.contactName
      .split(/\s+/)
      .some((t) => t.length >= 3 && (lower.includes(t.toLowerCase()) || local.includes(t.toLowerCase())))
      ? data.contactName
      : null;
  const dom = (corporateDomain(from) ?? '').split('.')[0] ?? '';
  const nc = data.companyName ? normalizeCompany(data.companyName) : '';
  const companyName =
    data.companyName && (lower.includes(data.companyName.toLowerCase()) || (nc && dom.includes(nc.split(' ')[0]!)))
      ? data.companyName
      : null;
  const digits = text.replace(/\D/g, '');
  const phone = data.phone && digits.includes(data.phone.replace(/\D/g, '')) ? data.phone : null;

  const missingFields: string[] = [];
  if (!data.propertyType) missingFields.push('propertyType');
  if (!sizeMin && !sizeMax) missingFields.push('size');
  if (!submarkets.length) missingFields.push('submarkets');
  return { ...data, sizeMin, sizeMax, submarkets, contactName, companyName, phone, missingFields };
}
