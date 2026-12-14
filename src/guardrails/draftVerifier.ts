import type { LeadRequirements } from '../schemas';
import type { Facts } from './policyGate';

const STOP_WORDS = [
  'discount',
  'guarantee',
  'guaranteed',
  'free rent',
  'we promise',
  'waive',
  'знижк',
  'гарантуємо',
  'гарантія',
  'безкоштовн',
  'обіцяємо',
];
const INTERNAL = [
  /\blead score\b/i,
  /\bscore\s*[:=]?\s*\d/i,
  /\bhot lead\b/i,
  /\bpriority\b/i,
  /\bpossible duplicate\b/i,
  /\bскоринг/i,
];
const num = (s: string) => Number(s.replace(/,/g, '').replace(/\s/g, ''));

export interface DraftCheck {
  ok: boolean;
  violations: string[];
}

export function verifyDraft(
  draft: { subject: string; body: string },
  ctx: { facts: Facts; requirements: LeadRequirements; recipient: string; brokerEmail?: string | null },
): DraftCheck {
  const text = `${draft.subject}\n${draft.body}`;
  const lower = text.toLowerCase();
  const v: string[] = [];

  for (const w of STOP_WORDS) if (lower.includes(w)) v.push(`forbidden promise/term: "${w}"`);
  for (const re of INTERNAL) if (re.test(text)) v.push(`internal information must not be disclosed (${re.source})`);

  const allowed = new Set<number>();
  for (const l of ctx.facts.listings) {
    allowed.add(l.sizeSqft);
    allowed.add(l.pricePerSqft);
  }
  const r = ctx.requirements;
  for (const n of [r.sizeMin, r.sizeMax, r.budgetPerSqft]) if (n) allowed.add(n);

  for (const m of text.matchAll(/\$\s?(\d[\d,]*(?:\.\d+)?)/g)) {
    if (!allowed.has(num(m[1]!))) v.push(`price $${m[1]} is not in the matched listings or the request`);
  }
  // thousands may be separated by a comma or by (non-breaking) spaces, e.g. "3 200 кв. футів" in Ukrainian text
  for (const m of text.matchAll(
    /(\d{1,3}(?:[\s\u00a0\u202f]\d{3})+|\d[\d,]*(?:\.\d+)?)\s*(?:sq\.?\s?ft|sqft|square feet|кв\.?\s?фут)/gi,
  )) {
    if (!allowed.has(num(m[1]!))) v.push(`size ${m[1]} sqft is not in the matched listings or the request`);
  }
  const validIds = new Set(ctx.facts.listings.map((l) => l.id));
  for (const m of text.matchAll(/\bl_\d+\b/g)) if (!validIds.has(m[0])) v.push(`unknown listing id ${m[0]}`);
  // street-style addresses must belong to a matched listing title
  const titles = ctx.facts.listings.map((l) => l.title.toLowerCase());
  for (const m of text.matchAll(
    /\b\d{1,5}\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*\s+(?:Street|St|Avenue|Ave|Boulevard|Blvd|Road|Rd)\b/g,
  )) {
    if (!titles.some((t) => t.includes(m[0].toLowerCase()))) v.push(`address "${m[0]}" is not from a matched listing`);
  }
  const okEmails = new Set([ctx.recipient, ctx.brokerEmail].filter(Boolean).map((e) => e!.toLowerCase()));
  for (const m of text.matchAll(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g)) {
    if (!okEmails.has(m[0].toLowerCase())) v.push(`unexpected email address ${m[0]}`);
  }
  return { ok: v.length === 0, violations: [...new Set(v)] };
}
