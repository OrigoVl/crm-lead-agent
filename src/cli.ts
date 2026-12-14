import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import type { Agent, RunOutput } from './agent';
import { renderTrace } from './observability/traceView';
import { createRuntime } from './runtime';

const DEMO_CASES = ['BC-01', 'BC-03', 'BC-04', 'BC-07', 'BC-09'];

function parse(argv: string[]) {
  const flags = new Set(argv.filter((a) => a.startsWith('--')));
  return { flags, pos: argv.filter((a) => !a.startsWith('--')) };
}
function readSample(file: string): { id: string; message: unknown } {
  const j = JSON.parse(fs.readFileSync(file, 'utf8'));
  return { id: j.id ?? path.basename(file, '.json'), message: j.message ?? j };
}

async function askApproval(agent: Agent, out: RunOutput): Promise<RunOutput> {
  const r = out.result;
  console.log('\n--- Proposed CRM changes ---');
  for (const c of r.changeset.filter((c) => c.entity !== 'email_draft')) console.log(`  ${c.op} ${c.entity} ${c.id}`);
  if (r.draft)
    console.log(`\n--- Draft reply (${r.draft.language}) ---\nSubject: ${r.draft.subject}\n\n${r.draft.body}\n`);
  if (r.flags.length) console.log(`Flags: ${r.flags.join(', ')}`);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ans = (await rl.question('Approve? [a]pprove / [r]eject: ')).trim().toLowerCase();
  rl.close();
  return agent.resume(
    r.traceId,
    ans.startsWith('a')
      ? { action: 'approve', by: 'cli-user' }
      : { action: 'reject', by: 'cli-user', reason: 'rejected in CLI' },
  );
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const { flags, pos } = parse(rest);
  if (cmd === 'trace') {
    const { tracer } = createRuntime({ dbPath: ':memory:' });
    if (!pos[0]) throw new Error('usage: npm run trace -- <traceId>');
    console.log(renderTrace(tracer.read(pos[0])));
    return;
  }
  if (cmd === 'run') {
    if (!pos[0]) throw new Error('usage: npm run agent -- <sample.json> [--live] [--auto-approve] [--dry-run]');
    const { id, message } = readSample(pos[0]);
    const { agent } = createRuntime({ live: flags.has('--live') });
    let out = await agent.run(message, {
      caseId: id,
      autoApprove: flags.has('--auto-approve'),
      dryRun: flags.has('--dry-run'),
    });
    if (out.pendingApproval) out = await askApproval(agent, out);
    console.log('\n' + out.summary + '\n');
    if (out.result.draft)
      console.log(
        `--- Draft reply (${out.result.draft.language}, ${out.result.draft.status}) ---\nSubject: ${out.result.draft.subject}\n\n${out.result.draft.body}\n`,
      );
    console.log('--- Result JSON ---\n' + JSON.stringify(out.result, null, 2));
    return;
  }
  if (cmd === 'demo') {
    // isolated in-memory DB so the demo is repeatable and never touches data/crm.db
    const { agent } = createRuntime({ dbPath: ':memory:', freshDb: true });
    for (const id of DEMO_CASES) {
      const { description, message } = JSON.parse(fs.readFileSync(`samples/inputs/${id}.json`, 'utf8'));
      console.log(`\n=== ${id}: ${description} ===`);
      const out = await agent.run(message, { caseId: id, autoApprove: true });
      console.log(out.summary);
      if (out.result.draft)
        console.log(
          `\n  Draft (${out.result.draft.language}) — ${out.result.draft.subject}\n  ${out.result.draft.body.replace(/\n/g, '\n  ')}`,
        );
    }
    console.log('\nTraces are in ./traces — view one with: npm run trace -- <traceId>');
    return;
  }
  console.log('Commands: demo | run <sample.json> [--live] [--auto-approve] [--dry-run] | trace <traceId>');
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
