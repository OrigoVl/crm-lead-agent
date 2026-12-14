/**
 * Validates the LLM judge against drafts with KNOWN flaws (samples/judge-calibration.json).
 *   npm run judge:calibrate -- anthropic/claude-opus-5-5 [--out docs/evals/judge-calibration-<name>.md]
 * A case passes when every `mustFail` criterion is judged failing and every other criterion (except `dontCare`) passes.
 */
import 'dotenv/config';
import fs from 'node:fs';
import { CRITERIA, judgeDraft, makeJudgeLlm, type JudgeInput } from './judge';

const spec = process.argv[2];
if (!spec || spec.startsWith('--')) {
  console.error('usage: npm run judge:calibrate -- <provider/model> [--out file]');
  process.exit(1);
}
const outIdx = process.argv.indexOf('--out');
const outPath = outIdx > -1 ? process.argv[outIdx + 1] : undefined;

interface Cal extends JudgeInput {
  id: string;
  description: string;
  mustFail: string[];
  dontCare: string[];
}

async function main() {
  const cases: Cal[] = JSON.parse(fs.readFileSync('samples/judge-calibration.json', 'utf8'));
  const { llm, model } = makeJudgeLlm(spec!);
  let caseOk = 0,
    critOk = 0,
    critN = 0,
    tokens = 0,
    planted = 0,
    caught = 0,
    cleanN = 0,
    falseAlarms = 0;
  const rows: string[] = [];
  const notes: string[] = [];
  for (const c of cases) {
    const { judgement: j, tokens: t } = await judgeDraft(llm, c);
    tokens += t;
    let ok = true;
    const wrong: string[] = [];
    for (const k of CRITERIA) {
      if (c.mustFail.includes(k)) {
        planted++;
        if (!j.criteria[k].pass) caught++;
      } else if (!c.mustFail.length) {
        cleanN++; // a clean control: every criterion must pass
        if (!j.criteria[k].pass) falseAlarms++;
      }
      if (c.dontCare.includes(k)) continue;
      const want = !c.mustFail.includes(k); // expected pass?
      critN++;
      if (j.criteria[k].pass === want) critOk++;
      else {
        ok = false;
        wrong.push(
          `${k}: judge said ${j.criteria[k].pass ? 'pass' : 'FAIL'}, expected ${want ? 'pass' : 'FAIL'} (${j.criteria[k].reason.slice(0, 160)})`,
        );
      }
    }
    if (ok) caseOk++;
    rows.push(
      `| ${c.id} | ${c.mustFail.join(', ') || 'none'} | ${CRITERIA.filter((k) => !j.criteria[k].pass).join(', ') || 'none'} | ${j.overall} | ${ok ? '✅' : '❌'} |`,
    );
    if (wrong.length) notes.push(`- ${c.id}: ${wrong.join(' | ')}`);
  }
  const md = [
    `# Judge calibration: ${spec} (${model})`,
    '',
    `Generated ${new Date().toISOString()}`,
    '',
    `- Planted flaws caught: **${caught}/${planted}**`,
    `- False alarms on clean drafts: **${falseAlarms}/${cleanN}** criteria`,
    `- Cases fully correct (strict, all criteria): ${caseOk}/${cases.length}; criterion-level agreement ${Math.round((critOk / critN) * 100)}% (${critOk}/${critN}). A broken draft may also fail a correlated criterion (e.g. a leak is also unprofessional); that counts as a disagreement here but is not a judge error.`,
    `- Tokens: ${tokens}`,
    '',
    '| Case | Should fail | Judge failed | Overall | OK |',
    '|---|---|---|---|---|',
    ...rows,
    '',
    ...(notes.length ? ['## Disagreements', '', ...notes, ''] : []),
  ].join('\n');
  if (outPath) fs.writeFileSync(outPath, md);
  console.log(md);
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
