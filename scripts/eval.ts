/**
 * Evaluation harness: runs every sample through the agent and compares with samples/expected/*.json.
 *   npm run eval            -> real model (needs OPENAI_API_KEY or ANTHROPIC_API_KEY + LLM_PROVIDER)
 *   npm run eval -- --mock  -> offline MockLLM (sanity check of the harness itself, not a model-quality number)
 */
import fs from 'node:fs';
import { createAgent } from '../src/agent';
import { CrmRepo } from '../src/crm/repo';
import { createLlmFromEnv } from '../src/runtime';
import { MockLlmClient } from '../src/llm/mockClient';
import { Tracer } from '../src/observability/tracer';

const mock = process.argv.includes('--mock');
const ids = fs
  .readdirSync('samples/inputs')
  .map((f) => f.replace('.json', ''))
  .sort();
const FIELDS = ['propertyType', 'sizeMin', 'sizeMax', 'budgetPerSqft', 'timeline', 'language'] as const;

async function main() {
  const rows: string[][] = [];
  let triageOk = 0,
    triageN = 0,
    decisionOk = 0,
    fieldOk = 0,
    fieldN = 0,
    draftTotal = 0,
    draftRejected = 0,
    tokens = 0,
    skipped = 0;
  const models = new Set<string>();
  for (const id of ids) {
    const exp = JSON.parse(fs.readFileSync(`samples/expected/${id}.json`, 'utf8'));
    const sample = JSON.parse(fs.readFileSync(`samples/inputs/${id}.json`, 'utf8'));
    if (exp.mockOnly && !mock) {
      rows.push([id, exp.decision, 'skipped', '⏭️ mock-only (simulates an LLM outage)', '–', '–']);
      skipped++;
      continue;
    }
    const repo = new CrmRepo(':memory:');
    repo.seed();
    const tracer = new Tracer({ keepInMemory: true });
    const agent = createAgent({ llm: mock ? new MockLlmClient() : createLlmFromEnv(true), repo, tracer });
    const out = await agent.run(sample.message, { caseId: id, autoApprove: true });
    const r = out.result;
    if (exp.triage) {
      triageN++;
      if (r.triage === exp.triage) triageOk++;
    }
    const dOk = r.decision === exp.decision;
    if (dOk) decisionOk++;
    let fields = '–';
    if (exp.extraction && r.lead) {
      let ok = 0,
        n = 0;
      for (const f of FIELDS) {
        if (f in exp.extraction) {
          n++;
          if (r.lead.requirements[f] === exp.extraction[f]) ok++;
        }
      }
      if ('submarkets' in exp.extraction) {
        n++;
        if (JSON.stringify(r.lead.requirements.submarkets) === JSON.stringify(exp.extraction.submarkets)) ok++;
      }
      fieldOk += ok;
      fieldN += n;
      fields = `${ok}/${n}`;
    }
    const verifs = tracer.events.filter((e) => e.event === 'draft_verification');
    draftTotal += verifs.length;
    draftRejected += verifs.filter((e) => e.ok === false).length;
    for (const e of tracer.events) if (e.event === 'llm_call') models.add(String(e.model));
    tokens += tracer.events
      .filter((e) => e.event === 'llm_call')
      .reduce((s, e) => s + Number(e.inputTokens ?? 0) + Number(e.outputTokens ?? 0), 0);
    rows.push([id, exp.decision, r.decision, dOk ? '✅' : '❌', r.triage ?? '–', fields]);
  }
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}% (${a}/${b})` : 'n/a');
  const md = [
    `# Eval report (${mock ? 'MockLLM — harness check only' : `live model: ${process.env.LLM_PROVIDER ?? 'openai'} / ${[...models].join(', ') || 'n/a'}`})`,
    '',
    `Generated ${new Date().toISOString()}`,
    '',
    '| Metric | Value |',
    '|---|---|',
    `| Triage accuracy | ${pct(triageOk, triageN)} |`,
    `| Decision accuracy | ${pct(decisionOk, ids.length - skipped)}${skipped ? ` (${skipped} mock-only case skipped)` : ''} |`,
    `| Extraction field accuracy | ${pct(fieldOk, fieldN)} |`,
    `| verifyDraft rejection rate | ${pct(draftRejected, draftTotal)} |`,
    `| LLM tokens | ${tokens} |`,
    '',
    '| Case | Expected | Got | OK | Triage | Fields |',
    '|---|---|---|---|---|---|',
    ...rows.map((r) => `| ${r.join(' | ')} |`),
    '',
  ].join('\n');
  fs.writeFileSync('eval-report.md', md);
  console.log(md);
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
