import { z } from 'zod';
import { ValidationError } from '../errors';

const nullish = <T extends z.ZodType>(s: T) => s.nullish().transform((v) => v ?? null);

export const PropertyType = z.enum(['office', 'retail', 'industrial', 'flex']);
export type PropertyType = z.infer<typeof PropertyType>;
export const Language = z.enum(['en', 'uk']);

export const FlagSchema = z.enum([
  'prompt_injection_suspected',
  'possible_duplicate',
  'hot_lead',
  'relaxed_match',
  'no_matching_listings',
  'plan_fallback_used',
  'input_truncated',
]);
export type Flag = z.infer<typeof FlagSchema>;

export const DecisionSchema = z.enum(['pending_approval', 'committed', 'ignored', 'rejected', 'escalated', 'dry_run']);
export type Decision = z.infer<typeof DecisionSchema>;

// ---------- input ----------
export interface InboundMessage {
  from: string;
  subject: string;
  body: string;
  receivedAt?: string;
  channel: 'email' | 'form' | 'portal';
}
export const LIMITS = { body: 20_000, subject: 500 };
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

/** Deterministic input validation. Throws ValidationError with a stable code; the LLM is never reached. */
export function validateInbound(raw: unknown): InboundMessage {
  if (!raw || typeof raw !== 'object') throw new ValidationError('INVALID_INPUT', 'Input must be an object');
  const r = raw as Record<string, unknown>;
  if (r.from === undefined || r.from === null || r.from === '')
    throw new ValidationError('MISSING_FROM', 'Field "from" is required');
  if (typeof r.from !== 'string' || !EMAIL_RE.test(r.from.trim()))
    throw new ValidationError('INVALID_FROM', 'Field "from" must be a valid email');
  if (typeof r.body !== 'string' || r.body.trim() === '')
    throw new ValidationError('EMPTY_BODY', 'Field "body" must not be empty');
  if (r.body.length > LIMITS.body) throw new ValidationError('BODY_TOO_LONG', `Body exceeds ${LIMITS.body} characters`);
  const subject = r.subject === undefined || r.subject === null ? '' : r.subject;
  if (typeof subject !== 'string') throw new ValidationError('INVALID_SUBJECT', 'Subject must be a string');
  if (subject.length > LIMITS.subject)
    throw new ValidationError('SUBJECT_TOO_LONG', `Subject exceeds ${LIMITS.subject} characters`);
  const channel = r.channel === 'form' || r.channel === 'portal' ? r.channel : 'email';
  let receivedAt: string | undefined;
  if (typeof r.receivedAt === 'string') {
    if (Number.isNaN(Date.parse(r.receivedAt)))
      throw new ValidationError('INVALID_RECEIVED_AT', 'receivedAt must be an ISO date');
    receivedAt = r.receivedAt;
  }
  return { from: r.from.trim().toLowerCase(), subject, body: r.body, receivedAt, channel };
}

// ---------- LLM outputs ----------
export const LeadRequirementsSchema = z.object({
  propertyType: nullish(PropertyType),
  sizeMin: nullish(z.number().positive()),
  sizeMax: nullish(z.number().positive()),
  submarkets: z
    .array(z.string())
    .nullish()
    .transform((v) => v ?? []),
  budgetPerSqft: nullish(z.number().positive()),
  timeline: nullish(z.string().regex(/^\d{4}-\d{2}$/)),
  contactName: nullish(z.string()),
  companyName: nullish(z.string()),
  phone: nullish(z.string()),
  language: Language.catch('en'),
  missingFields: z
    .array(z.string())
    .nullish()
    .transform((v) => v ?? []),
});
export type LeadRequirements = z.infer<typeof LeadRequirementsSchema>;

export const TriageLabel = z.enum(['relevant', 'spam', 'off_topic', 'out_of_scope']);
export type TriageLabel = z.infer<typeof TriageLabel>;
export const TriageOutputSchema = z.object({ label: TriageLabel, reason: z.string().default('') });

export const PlanStepSchema = z.object({
  tool: z.string(),
  args: z
    .record(z.string(), z.unknown())
    .nullish()
    .transform((v) => v ?? {}),
  why: z
    .string()
    .nullish()
    .transform((v) => v ?? ''),
});
export type PlanStep = z.infer<typeof PlanStepSchema>;
export const PlanOutputSchema = z.object({ steps: z.array(PlanStepSchema) });

export const DraftOutputSchema = z.object({ subject: z.string().min(1), body: z.string().min(1) });

// ---------- CRM ----------
export const CrmChangeSchema = z.object({
  op: z.enum(['create', 'update']),
  entity: z.enum(['company', 'contact', 'lead', 'task', 'email_draft']),
  id: z.string(),
  data: z.record(z.string(), z.unknown()),
});
export type CrmChange = z.infer<typeof CrmChangeSchema>;

export const ApprovalDecisionSchema = z.object({
  action: z.enum(['approve', 'edit', 'reject']),
  by: z.string().default('human'),
  reason: z.string().optional(),
  draft: z.object({ subject: z.string().optional(), body: z.string().optional() }).optional(),
});
export type ApprovalDecision = z.infer<typeof ApprovalDecisionSchema>;

// ---------- result ----------
export const AgentResultSchema = z.object({
  traceId: z.string(),
  decision: DecisionSchema,
  reason: z.string().nullable(),
  triage: TriageLabel.nullable(),
  lead: z
    .object({
      status: z.enum(['new', 'needs_info', 'qualified', 'possible_duplicate']),
      score: z.number(),
      scoreBreakdown: z.array(z.object({ rule: z.string(), points: z.number() })),
      requirements: LeadRequirementsSchema,
    })
    .nullable(),
  contact: z
    .object({
      action: z.string(),
      id: z.string().nullable(),
      name: z.string().nullable(),
      similarity: z.number().nullable(),
    })
    .nullable(),
  company: z.object({ action: z.string(), id: z.string().nullable(), name: z.string().nullable() }).nullable(),
  matchedListings: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      submarket: z.string(),
      sizeSqft: z.number(),
      pricePerSqft: z.number(),
      availableFrom: z.string(),
      matchScore: z.number(),
    }),
  ),
  assignedBroker: z.object({ id: z.string(), name: z.string(), reason: z.string() }).nullable(),
  changeset: z.array(CrmChangeSchema),
  draft: z.object({ language: Language, subject: z.string(), body: z.string(), status: z.string() }).nullable(),
  flags: z.array(FlagSchema),
  errors: z.array(
    z.object({ code: z.string(), message: z.string(), node: z.string().optional(), retryable: z.boolean() }),
  ),
});
export type AgentResult = z.infer<typeof AgentResultSchema>;
