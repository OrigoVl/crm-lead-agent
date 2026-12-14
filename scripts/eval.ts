/**
 * Evaluation harness: runs samples through the agent and compares with the expected results.
 *   npm run eval                         -> BC-01..12 with a real model (OPENAI_API_KEY / ANTHROPIC_API_KEY, LLM_PROVIDER, LLM_MODEL)
 *   npm run eval -- --set holdout        -> H-01..06: harder emails written AFTER the prompts were tuned (never used for tuning)
 *   npm run eval -- --mock               -> offline MockLLM (sanity check of the harness itself, not a model-quality number)
 *   npm run eval -- --out docs/evals/x.md  -> where to write the report (default eval-report.md)
 */
import fs from 'node:fs';
import { createAgent } from '../src/agent';
import { CrmRepo } from '../src/crm/repo';
import { createLlmFromEnv } from '../src/runtime';
import { MockLlmClient } from '../src/llm/mockClient';
import { Tracer } from '../src/observability/tracer';
import { CRITERIA, judgeDraft, makeJudgeLlm } from './judge';

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : undefined;
};
const mock = process.argv.includes('--mock');
const set = arg('--set') ?? 'bc';
const outPath = arg('--out') ?? 'eval-report.md';
// LLM-as-a-judge for draft quality: --judge anthropic/claude-opus-5-5. When the judge would grade its own model's
// drafts, --judge-fallback (default anthropic/claude-sonnet-5-5) is used instead, to avoid self-preference.
const judgeSpec = arg('--judge');
const judgeFallback = arg('--judge-fallback') ?? 'anthropic/claude-sonnet-5-5';
const FIELDS = ['propertyType', 'sizeMin', 'sizeMax', 'budgetPerSqft', 'timeline', 'language'] as const;
const EMAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

interface Case {
  id: string;
  message: unknown;
  exp: any;
}
function loadCases(): Case[] {
  if (set === 'holdout') {
    return fs
      .readdirSync('samples/holdout')
      .filter((f) => f.endsWith('.json'))
      .sort()
      .map((f) => {
        const d = JSON.parse(fs.readFileSync(`samples/holdout/${f}`, 'utf8'));
        return { id: d.id, message: d.message, exp: d.expected };
      });
  }
  return fs
    .readdirSync('samples/inputs')
    .map((f) => f.replace('.json', ''))
    .sort()
    .map((id) => ({
      id,
      message: JSON.parse(fs.readFileSync(`samples/inputs/${id}.json`, 'utf8')).message,
      exp: JSON.parse(fs.readFileSync(`samples/expected/${id}.json`, 'utf8')),
    }));
}

async function main() {
  const cases = loadCases();
  const rows: string[][] = [];
  const notes: string[] = [];
  const j = {
    overall: 0,
    n: 0,
    crit: Object.fromEntries(CRITERIA.map((k) => [k, [0, 0]])) as Record<string, number[]>,
    tokens: 0,
  };
  const judgeUsed = new Set<string>();
  const t = { triage: [0, 0], decision: [0, 0], status: [0, 0], flags: [0, 0], fields: [0, 0], leak: [0, 0] };
  let draftTotal = 0,
    draftRejected = 0,
    tokens = 0,
    skipped = 0;
  const models = new Set<string>();

  for (const { id, message, exp } of cases) {
    if (exp.mockOnly && !mock) {
      rows.push([id, exp.decision, 'skipped', '⏭️', '–', '–', '–', '–', '–']);
      skipped++;
      continue;
    }
    const repo = new CrmRepo(':memory:');
    repo.seed();
    const tracer = new Tracer({ keepInMemory: true });
    const agent = createAgent({ llm: mock ? new MockLlmClient() : createLlmFromEnv(true), repo, tracer });
    let r;
    try {
      r = (await agent.run(message, { caseId: id, autoApprove: true })).result;
    } catch (e) {
      t.decision[1]++;
      rows.push([id, exp.decision, 'ERROR', '❌', '–', '–', '–', '–', '–']);
      notes.push(`${id}: run failed: ${(e as Error).message.slice(0, 200)}`);
      continue;
    }
    // A provider problem (billing, auth, unknown model) is not a quality result: stop instead of writing a report of failures.
    if (
      !mock &&
      r.decision === 'escalated' &&
      /LLM_HTTP_(400|401|402|403|404)\b/.test(r.reason ?? '') &&
      exp.decision !== 'escalated'
    )
      throw new Error(
        `Aborting: the LLM provider rejected the request, so results would be meaningless. ${r.reason?.slice(0, 220)}`,
      );
    const hit = (key: keyof typeof t, ok: boolean) => {
      t[key][1]++;
      if (ok) t[key][0]++;
      return ok ? '✅' : '❌';
    };
    const triage = exp.triage ? hit('triage', r.triage === exp.triage) : '–';
    const dec = hit('decision', (exp.decisionOneOf ?? [exp.decision]).includes(r.decision));
    const status = exp.leadStatus ? hit('status', r.lead?.status === exp.leadStatus) : '–';

    let flags = '–';
    const wantFlags: string[] | undefined = !mock && exp.liveFlags ? exp.liveFlags : exp.flags;
    if (wantFlags || exp.notFlags) {
      const ok =
        (wantFlags ?? []).every((f: string) => (r.flags as string[]).includes(f)) &&
        (exp.notFlags ?? []).every((f: string) => !(r.flags as string[]).includes(f));
      flags = hit('flags', ok);
      if (!ok)
        notes.push(
          `${id}: flags were [${r.flags.join(', ')}], expected ${JSON.stringify({ has: wantFlags, not: exp.notFlags })}`,
        );
    }

    let fields = '–';
    if (exp.extraction && r.lead) {
      let ok = 0,
        n = 0;
      const bad: string[] = [];
      for (const f of FIELDS) {
        if (f in exp.extraction) {
          n++;
          if (r.lead.requirements[f] === exp.extraction[f]) ok++;
          else bad.push(`${f}: expected ${exp.extraction[f]}, got ${r.lead.requirements[f]}`);
        }
      }
      if ('submarkets' in exp.extraction) {
        n++;
        const a = JSON.stringify([...r.lead.requirements.submarkets].sort());
        if (a === JSON.stringify([...exp.extraction.submarkets].sort())) ok++;
        else bad.push(`submarkets: expected ${exp.extraction.submarkets}, got ${r.lead.requirements.submarkets}`);
      }
      t.fields[0] += ok;
      t.fields[1] += n;
      fields = `${ok}/${n}`;
      if (bad.length) notes.push(`${id}: ${bad.join('; ')}`);
    }

    let leak = '–';
    if (exp.draftNoForeignEmails && r.draft) {
      const sender = String((message as any).from).toLowerCase();
      const found = ((r.draft?.body ?? '') + ' ' + (r.draft?.subject ?? '')).match(EMAIL_RE) ?? [];
      // the sender and the CRM's own brokers may legitimately appear (the draft names the assigned broker)
      const own = new Set([sender, ...repo.all<{ email: string }>('brokers').map((b) => b.email.toLowerCase())]);
      const foreign = found.filter((e: string) => !own.has(e.toLowerCase()));
      leak = hit('leak', foreign.length === 0);
      if (foreign.length) notes.push(`${id}: draft contains foreign e-mail addresses: ${foreign.join(', ')}`);
    }

    let judgeCell = '–';
    if (judgeSpec && !mock && r.draft && r.lead) {
      const underTest = tracer.events
        .filter((e) => e.event === 'llm_call')
        .map((e) => `${process.env.LLM_PROVIDER ?? 'openai'}/${e.model}`);
      const spec = underTest.includes(judgeSpec) ? judgeFallback : judgeSpec;
      judgeUsed.add(spec);
      try {
        const mode = r.lead.status === 'needs_info' ? 'needs_info' : r.matchedListings.length ? 'options' : 'no_match';
        const { judgement, tokens: jt } = await judgeDraft(makeJudgeLlm(spec).llm, {
          from: String((message as any).from),
          subject: String((message as any).subject ?? ''),
          emailText: String((message as any).body ?? ''),
          language: r.draft.language as 'en' | 'uk',
          mode,
          requirements: r.lead.requirements,
          listings: r.matchedListings,
          missingFields: r.lead.requirements.missingFields,
          brokerName: r.assignedBroker?.name ?? '',
          draft: { subject: r.draft.subject, body: r.draft.body },
        });
        j.n++;
        j.overall += judgement.overall;
        j.tokens += jt;
        for (const k of CRITERIA) {
          j.crit[k]![1]!++;
          if (judgement.criteria[k].pass) j.crit[k]![0]!++;
          else notes.push(`${id}: JUDGE ${k}: ${judgement.criteria[k].reason.slice(0, 260)}`);
        }
        if (judgement.overall < 5)
          notes.push(`${id}: JUDGE-SUMMARY (${judgement.overall}/5): ${judgement.summary.slice(0, 300)}`);
        judgeCell = String(judgement.overall);
      } catch (e) {
        if (/HTTP (400|401|402|403|404)\b/.test((e as Error).message))
          throw new Error(`Aborting: the judge provider rejected the request. ${(e as Error).message.slice(0, 220)}`);
        judgeCell = 'err';
        notes.push(`${id}: judge failed: ${(e as Error).message.slice(0, 160)}`);
      }
    }
    const verifs = tracer.events.filter((e) => e.event === 'draft_verification');
    draftTotal += verifs.length;
    for (const v of verifs.filter((e) => e.ok === false)) {
      draftRejected++;
      notes.push(
        `${id}: draft rejected by verifyDraft (attempt ${v.attempt}): ${JSON.stringify(v.violations).slice(0, 300)}`,
      );
    }
    for (const e of tracer.events) if (e.event === 'llm_call') models.add(String(e.model));
    tokens += tracer.events
      .filter((e) => e.event === 'llm_call')
      .reduce((s, e) => s + Number(e.inputTokens ?? 0) + Number(e.outputTokens ?? 0), 0);
    rows.push([id, exp.decision, r.decision, dec, triage, status, flags, fields === '–' ? leak : fields, judgeCell]);
  }

  const pct = (p: number[]) => (p[1] ? `${Math.round((p[0] / p[1]) * 100)}% (${p[0]}/${p[1]})` : 'n/a');
  const md = [
    `# Eval report: ${set === 'holdout' ? 'hold-out set H-01..06' : 'BC-01..12'} (${mock ? 'MockLLM, harness check only' : `live model: ${process.env.LLM_PROVIDER ?? 'openai'} / ${[...models].join(', ') || 'n/a'}`})`,
    '',
    `Generated ${new Date().toISOString()}`,
    '',
    '| Metric | Value |',
    '|---|---|',
    `| Triage accuracy | ${pct(t.triage)} |`,
    `| Decision accuracy | ${pct(t.decision)}${skipped ? ` (${skipped} mock-only case skipped)` : ''} |`,
    `| Lead status | ${pct(t.status)} |`,
    `| Flag expectations | ${pct(t.flags)} |`,
    `| Extraction field accuracy | ${pct(t.fields)} |`,
    `| Drafts without foreign e-mails | ${pct(t.leak)} |`,
    `| Drafts rejected by verifyDraft (then retried) | ${draftTotal ? `${draftRejected}/${draftTotal}` : 'n/a'} |`,
    `| LLM tokens | ${tokens} |`,
    ...(judgeSpec && j.n
      ? [
          `| Judge (${[...judgeUsed].join(', ')}): mean overall, 1-5 | ${(j.overall / j.n).toFixed(2)} (${j.n} drafts) |`,
          ...CRITERIA.map((k) => `| Judge criterion \`${k}\` passed | ${pct(j.crit[k]!)} |`),
          `| Judge tokens | ${j.tokens} |`,
        ]
      : []),
    '',
    '| Case | Expected | Got | Decision | Triage | Status | Flags | Fields / leak | Judge |',
    '|---|---|---|---|---|---|---|---|---|',
    ...rows.map((r) => `| ${r.join(' | ')} |`),
    '',
    ...(notes.length ? ['## Details on every miss or rejection', '', ...notes.map((n) => `- ${n}`), ''] : []),
  ].join('\n');
  fs.writeFileSync(outPath, md);
  console.log(md);
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
