import type { CrmChange, Flag, LeadRequirements } from '../schemas';
import { HOT_THRESHOLD } from '../domain/scoring';
import { makeTaskChange } from '../domain/tasks';

export interface Facts {
  contact?: { action: string; id: string | null; similarity: number | null; name: string | null };
  company?: { action: string; id: string | null; name: string | null };
  listings: {
    id: string;
    title: string;
    submarket: string;
    sizeSqft: number;
    pricePerSqft: number;
    availableFrom: string;
    matchScore: number;
  }[];
  relaxed: boolean;
  listingsSearched: boolean;
  score?: { score: number; breakdown: { rule: string; points: number; detail: string }[] };
  broker?: { id: string; name: string; email: string; reason: string } | null;
  leadId?: string;
}
export const emptyFacts = (): Facts => ({ listings: [], relaxed: false, listingsSearched: false });

export interface PolicyOutput {
  changeset: CrmChange[];
  flags: Flag[];
  requiresApproval: boolean;
  reasons: string[];
}

/** Pure code: the final say on what may be staged. Runs after the LLM-planned tools, before drafting. */
export function policyGate(i: {
  changeset: CrmChange[];
  flags: Flag[];
  facts: Facts;
  requirements: LeadRequirements;
  now: Date;
}): PolicyOutput {
  let changeset = [...i.changeset];
  const flags = new Set<Flag>(i.flags);
  const reasons: string[] = ['email_draft_always_requires_approval'];
  const f = i.facts;
  const lead = changeset.find((c) => c.entity === 'lead' && c.op === 'create');

  const dup = f.contact?.action === 'possible_duplicate' || f.company?.action === 'possible_duplicate';
  if (dup) {
    flags.add('possible_duplicate');
    // defence in depth: whatever the tools staged, a possible duplicate never creates contact/company records
    changeset = changeset.filter((c) => !(c.op === 'create' && (c.entity === 'contact' || c.entity === 'company')));
    if (lead) {
      const idx = changeset.findIndex((c) => c === lead);
      changeset[idx] = {
        ...lead,
        data: {
          ...lead.data,
          status: 'possible_duplicate',
          // the contact create was dropped above, so the lead must not reference it (foreign key); only an
          // already-existing contact can stay linked
          contact_id: f.contact?.action === 'linked_existing' ? lead.data.contact_id : null,
        },
      };
      const cand = f.contact?.similarity != null ? ` (similarity ${f.contact.similarity})` : '';
      changeset.push(
        makeTaskChange({
          leadId: lead.id,
          brokerId: (lead.data.broker_id as string | null) ?? null,
          type: 'review_possible_duplicate',
          priority: 'normal',
          dueInHours: 24,
          now: i.now,
          note: `Possible duplicate contact/company${cand}. Review and merge manually if confirmed. Nothing was merged automatically.`,
        }),
      );
    }
    reasons.push('possible_duplicate_needs_review');
  }
  if ((f.score?.score ?? 0) >= HOT_THRESHOLD) {
    flags.add('hot_lead');
    if (lead && !changeset.some((c) => c.entity === 'task' && c.data.priority === 'high')) {
      changeset.push(
        makeTaskChange({
          leadId: lead.id,
          brokerId: (lead.data.broker_id as string | null) ?? null,
          type: 'call_within_1h',
          priority: 'high',
          dueInHours: 1,
          now: i.now,
          note: `Hot lead (score ${f.score!.score}). Call the client within 1 hour.`,
        }),
      );
    }
  }
  if (f.relaxed) flags.add('relaxed_match');
  if (f.listingsSearched && !f.listings.length) flags.add('no_matching_listings');
  if (flags.has('prompt_injection_suspected')) reasons.push('prompt_injection_suspected');
  return { changeset, flags: [...flags], requiresApproval: true, reasons };
}
