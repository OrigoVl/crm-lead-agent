import { z } from 'zod';
import type { CrmRepo } from '../crm/repo';
import { classify, findCompanyCandidates, findContactCandidates, fullName } from '../domain/dedupe';
import { scoreLead } from '../domain/scoring';
import { searchListings } from '../domain/listingMatcher';
import { assignBroker } from '../domain/brokerAssignment';
import { makeTaskChange } from '../domain/tasks';
import { corporateDomain } from '../domain/text';
import { CrmChangeSchema, LeadRequirementsSchema, PropertyType, type CrmChange } from '../schemas';
import { newId } from '../utils/ids';

export interface ToolContext {
  repo: CrmRepo;
  now: Date;
}
export interface ToolDef {
  name: ToolName;
  description: string;
  kind: 'read' | 'compute' | 'write_staged';
  risk: 'low' | 'medium';
  input: z.ZodType;
  output: z.ZodType;
  run: (input: any, ctx: ToolContext) => unknown;
}
export const TOOL_NAMES = [
  'search_contacts',
  'search_companies',
  'search_listings',
  'score_lead',
  'assign_broker',
  'propose_upsert_contact',
  'propose_create_lead',
  'propose_create_task',
] as const;
export type ToolName = (typeof TOOL_NAMES)[number];

const Candidate = z.object({ id: z.string(), similarity: z.number(), reason: z.string(), name: z.string().nullable() });
const MatchInfo = z.object({
  match: z.enum(['existing', 'possible_duplicate', 'new']),
  candidateId: z.string().nullable(),
  similarity: z.number().nullable(),
});
export type MatchInfo = z.infer<typeof MatchInfo>;

function defineTool<I, O>(
  d: Omit<ToolDef, 'input' | 'output' | 'run'> & {
    input: z.ZodType<I>;
    output: z.ZodType<O>;
    run: (i: I, c: ToolContext) => O;
  },
): ToolDef {
  return d as unknown as ToolDef;
}

const nameFromEmail = (email: string) =>
  email
    .split('@')[0]!
    .split(/[._-]+/)
    .filter(Boolean)
    .map((p) => p[0]!.toUpperCase() + p.slice(1))
    .join(' ') || 'Unknown';

export const TOOLS: Record<ToolName, ToolDef> = {
  search_contacts: defineTool({
    name: 'search_contacts',
    kind: 'read',
    risk: 'low',
    description: 'Find existing CRM contacts by email/name/company with similarity 0..1',
    input: z.object({ email: z.string().nullable(), name: z.string().nullable(), companyName: z.string().nullable() }),
    output: z.object({ candidates: z.array(Candidate), ...MatchInfo.shape }),
    run: (i, { repo }) => {
      const companies = new Map(repo.companies().map((c) => [c.id, c.name]));
      const contacts = repo.contacts();
      const cands = findContactCandidates(contacts, i, companies);
      const byId = new Map(contacts.map((c) => [c.id, c]));
      const top = cands[0];
      return {
        candidates: cands.map((c) => ({ ...c, name: fullName(byId.get(c.id)!) })),
        match: classify(top),
        candidateId: top?.id ?? null,
        similarity: top?.similarity ?? null,
      };
    },
  }),
  search_companies: defineTool({
    name: 'search_companies',
    kind: 'read',
    risk: 'low',
    description: 'Find existing companies by corporate domain or name',
    input: z.object({ domain: z.string().nullable(), name: z.string().nullable() }),
    output: z.object({ candidates: z.array(Candidate), ...MatchInfo.shape }),
    run: (i, { repo }) => {
      const companies = repo.companies();
      const cands = findCompanyCandidates(companies, i);
      const byId = new Map(companies.map((c) => [c.id, c]));
      const top = cands[0];
      return {
        candidates: cands.map((c) => ({ ...c, name: byId.get(c.id)!.name })),
        match: classify(top),
        candidateId: top?.id ?? null,
        similarity: top?.similarity ?? null,
      };
    },
  }),
  search_listings: defineTool({
    name: 'search_listings',
    kind: 'read',
    risk: 'low',
    description:
      'Find available listings matching the requirements (type, submarket, size ±20%, budget +10%, availability)',
    input: z.object({ requirements: LeadRequirementsSchema }),
    output: z.object({
      listings: z.array(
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
      relaxed: z.boolean(),
    }),
    run: (i, { repo }) => searchListings(repo.listings(), i.requirements),
  }),
  score_lead: defineTool({
    name: 'score_lead',
    kind: 'compute',
    risk: 'low',
    description: 'Deterministic lead scoring with an explained breakdown',
    input: z.object({
      requirements: LeadRequirementsSchema,
      corporateDomain: z.boolean(),
      existingClient: z.boolean(),
    }),
    output: z.object({
      score: z.number(),
      breakdown: z.array(z.object({ rule: z.string(), points: z.number(), detail: z.string() })),
    }),
    run: (i, { now }) => scoreLead({ ...i, now }),
  }),
  assign_broker: defineTool({
    name: 'assign_broker',
    kind: 'compute',
    risk: 'low',
    description: 'Pick a broker by submarket, specialty, seniority (hot leads) and workload',
    input: z.object({ submarkets: z.array(z.string()), propertyType: PropertyType.nullable(), hot: z.boolean() }),
    output: z.object({
      broker: z.object({ brokerId: z.string(), name: z.string(), email: z.string(), reason: z.string() }).nullable(),
    }),
    run: (i, { repo }) => ({ broker: assignBroker(repo.brokers(), i) }),
  }),
  propose_upsert_contact: defineTool({
    name: 'propose_upsert_contact',
    kind: 'write_staged',
    risk: 'medium',
    description: 'Stage creation of Contact/Company, or link to existing ones; never merges or deletes',
    input: z.object({
      email: z.string(),
      contactName: z.string().nullable(),
      phone: z.string().nullable(),
      companyName: z.string().nullable(),
      contactMatch: MatchInfo,
      companyMatch: MatchInfo,
    }),
    output: z.object({
      contact: z.object({
        action: z.enum(['linked_existing', 'created', 'possible_duplicate']),
        id: z.string().nullable(),
        similarity: z.number().nullable(),
        name: z.string().nullable(),
      }),
      company: z.object({
        action: z.enum(['linked_existing', 'created', 'possible_duplicate', 'none']),
        id: z.string().nullable(),
        name: z.string().nullable(),
      }),
      changes: z.array(CrmChangeSchema),
    }),
    run: (i, { repo, now }) => {
      const changes: CrmChange[] = [];
      const domain = corporateDomain(i.email);
      let company: {
        action: 'linked_existing' | 'created' | 'possible_duplicate' | 'none';
        id: string | null;
        name: string | null;
      } = { action: 'none', id: null, name: null };
      if (i.companyMatch.match === 'existing') {
        company = {
          action: 'linked_existing',
          id: i.companyMatch.candidateId,
          name: repo.companies().find((c) => c.id === i.companyMatch.candidateId)?.name ?? null,
        };
      } else if (i.companyMatch.match === 'possible_duplicate') {
        company = { action: 'possible_duplicate', id: null, name: i.companyName };
      } else if (i.companyName) {
        const id = newId('co');
        changes.push({ op: 'create', entity: 'company', id, data: { name: i.companyName, domain, industry: null } });
        company = { action: 'created', id, name: i.companyName };
      }
      let contact: {
        action: 'linked_existing' | 'created' | 'possible_duplicate';
        id: string | null;
        similarity: number | null;
        name: string | null;
      };
      if (i.contactMatch.match === 'existing') {
        const row = repo.contacts().find((c) => c.id === i.contactMatch.candidateId)!;
        contact = { action: 'linked_existing', id: row.id, similarity: i.contactMatch.similarity, name: fullName(row) };
        if (i.phone && !row.phone)
          changes.push({ op: 'update', entity: 'contact', id: row.id, data: { phone: i.phone } });
      } else if (i.contactMatch.match === 'possible_duplicate') {
        contact = {
          action: 'possible_duplicate',
          id: null,
          similarity: i.contactMatch.similarity,
          name: i.contactName,
        };
      } else {
        const name = i.contactName ?? nameFromEmail(i.email);
        const [first, ...rest] = name.split(/\s+/);
        const id = newId('c');
        changes.push({
          op: 'create',
          entity: 'contact',
          id,
          data: {
            first_name: first,
            last_name: rest.join(' ') || null,
            email: i.email,
            phone: i.phone,
            company_id: company.id,
            created_at: now.toISOString(),
          },
        });
        contact = { action: 'created', id, similarity: null, name };
      }
      return { contact, company, changes };
    },
  }),
  propose_create_lead: defineTool({
    name: 'propose_create_lead',
    kind: 'write_staged',
    risk: 'medium',
    description: 'Stage creation of a Lead (status needs_info when required fields are missing)',
    input: z.object({
      contactId: z.string().nullable(),
      status: z.enum(['new', 'needs_info', 'qualified', 'possible_duplicate']),
      score: z.number(),
      requirements: LeadRequirementsSchema,
      brokerId: z.string().nullable(),
      source: z.string(),
      sourceEmail: z.string(),
    }),
    output: z.object({ leadId: z.string(), change: CrmChangeSchema }),
    run: (i, { now }) => {
      const id = newId('ld');
      return {
        leadId: id,
        change: {
          op: 'create' as const,
          entity: 'lead' as const,
          id,
          data: {
            contact_id: i.contactId,
            status: i.status,
            score: i.score,
            requirements: i.requirements,
            broker_id: i.brokerId,
            source: i.source,
            source_email: i.sourceEmail,
            created_at: now.toISOString(),
          },
        },
      };
    },
  }),
  propose_create_task: defineTool({
    name: 'propose_create_task',
    kind: 'write_staged',
    risk: 'low',
    description: 'Stage a follow-up task for a broker',
    input: z.object({
      leadId: z.string(),
      brokerId: z.string().nullable(),
      type: z.enum([
        'follow_up',
        'follow_up_missing_info',
        'manual_listing_search',
        'review_possible_duplicate',
        'call_within_1h',
      ]),
      priority: z.enum(['normal', 'high']),
      note: z.string(),
      dueInHours: z.number(),
    }),
    output: z.object({ taskId: z.string(), change: CrmChangeSchema }),
    run: (i, { now }) => {
      const change = makeTaskChange({ ...i, now });
      return { taskId: change.id, change };
    },
  }),
};
