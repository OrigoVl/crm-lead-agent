import type { AgentResult, Decision } from '../schemas';
import type { AgentStateType } from './state';

const PROPOSED: Decision[] = ['pending_approval', 'committed', 'dry_run'];

export function buildResult(s: AgentStateType, override?: Decision): AgentResult {
  const decision = override ?? s.decision ?? 'escalated';
  const proposed = PROPOSED.includes(decision);
  const leadChange = s.changeset.find((c) => c.entity === 'lead' && c.op === 'create');
  const f = s.facts;
  return {
    traceId: s.traceId,
    decision,
    reason: s.reason,
    triage: s.triage,
    lead:
      proposed && leadChange && s.extraction
        ? {
            status: leadChange.data.status as 'new' | 'needs_info' | 'qualified' | 'possible_duplicate',
            score: f.score?.score ?? 0,
            scoreBreakdown: (f.score?.breakdown ?? []).map(({ rule, points }) => ({ rule, points })),
            requirements: s.extraction,
          }
        : null,
    contact:
      proposed && f.contact
        ? { action: f.contact.action, id: f.contact.id, name: f.contact.name, similarity: f.contact.similarity }
        : null,
    company: proposed && f.company ? { action: f.company.action, id: f.company.id, name: f.company.name } : null,
    matchedListings: proposed
      ? f.listings.map(({ id, title, submarket, sizeSqft, pricePerSqft, availableFrom, matchScore }) => ({
          id,
          title,
          submarket,
          sizeSqft,
          pricePerSqft,
          availableFrom,
          matchScore,
        }))
      : [],
    assignedBroker: proposed && f.broker ? { id: f.broker.id, name: f.broker.name, reason: f.broker.reason } : null,
    changeset: proposed ? s.changeset : [],
    draft: proposed && s.draft ? { ...s.draft, status: decision === 'committed' ? 'approved' : s.draft.status } : null,
    flags: s.flags,
    errors: s.errors,
  };
}

const k = (n: number) => (n >= 1000 ? `${Math.round(n / 100) / 10}k` : String(n));
function needs(r: NonNullable<AgentResult['lead']>['requirements']): string {
  const p: string[] = [];
  if (r.propertyType) p.push(r.propertyType[0]!.toUpperCase() + r.propertyType.slice(1));
  if (r.sizeMin || r.sizeMax)
    p.push(
      r.sizeMin && r.sizeMax && r.sizeMin !== r.sizeMax
        ? `${k(r.sizeMin)}–${k(r.sizeMax)} sqft`
        : `${k((r.sizeMin ?? r.sizeMax)!)} sqft`,
    );
  if (r.submarkets.length) p.push(r.submarkets.join('/'));
  if (r.budgetPerSqft) p.push(`≤$${r.budgetPerSqft}/sqft`);
  if (r.timeline) p.push(`by ${r.timeline}`);
  return p.join(', ') || '—';
}

export function renderSummary(r: AgentResult): string {
  const tail = `Trace: ${r.traceId}`;
  if (r.decision === 'ignored') return `🚫 Ignored (${r.triage}) — no CRM records created\n• ${r.reason}\n${tail}`;
  if (r.decision === 'rejected') return `❌ Rejected — ${r.reason}\n${tail}`;
  if (r.decision === 'escalated') return `⚠️ Escalated to a human — no CRM records created\n• ${r.reason}\n${tail}`;
  const lines: string[] = [];
  const hot = r.flags.includes('hot_lead');
  if (r.lead)
    lines.push(
      `${r.lead.status === 'qualified' ? '✅' : 'ℹ️'} Lead ${r.lead.status} (score ${r.lead.score}${hot ? ', HOT' : ''})`,
    );
  const cName = r.contact?.name ?? '—';
  lines.push(
    `• Contact: ${cName} (${r.contact?.action ?? 'n/a'})  • Company: ${r.company?.name ?? '—'}${r.company ? ` (${r.company.action})` : ''}`,
  );
  if (r.lead) lines.push(`• Needs: ${needs(r.lead.requirements)}`);
  if (r.lead && r.lead.requirements.missingFields.length)
    lines.push(`• Missing: ${r.lead.requirements.missingFields.join(', ')}`);
  if (r.matchedListings.length)
    lines.push(
      `• Matched ${r.matchedListings.length} listings (best: ${r.matchedListings[0]!.title}, ${Math.round(r.matchedListings[0]!.matchScore * 100)}%)`,
    );
  else if (r.lead && !r.lead.requirements.missingFields.length)
    lines.push('• No matching listings — manual search task created');
  if (r.assignedBroker) lines.push(`• Assigned: ${r.assignedBroker.name} — ${r.assignedBroker.reason}`);
  if (r.flags.length) lines.push(`• Flags: ${r.flags.join(', ')}`);
  const n = r.changeset.filter((c) => c.entity !== 'email_draft').length;
  const verb =
    r.decision === 'pending_approval'
      ? 'Pending approval'
      : r.decision === 'committed'
        ? 'Committed'
        : 'Dry run (nothing written)';
  lines.push(`• ${verb}: ${n} CRM changes + reply email${r.draft ? ` (${r.draft.language})` : ''}`);
  lines.push(tail);
  return lines.join('\n');
}
