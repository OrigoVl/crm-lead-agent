#!/usr/bin/env node
/**
 * Regenerates docs/screenshots/*.png from REAL runs of the app (offline MockLLM mode).
 * Each shot runs real commands in an isolated temp DB/trace dir, renders the output as a terminal-style HTML page
 * and captures it with headless Google Chrome.   Usage: npm run screenshots   (override Chrome with CHROME_BIN)
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = process.cwd();
const OUT = path.join(ROOT, 'docs/screenshots');
const CHROME = process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-shots-'));
const env = {
  ...process.env,
  CRM_DB_PATH: path.join(tmp, 'crm.db'),
  TRACE_DIR: path.join(tmp, 'traces'),
  NO_COLOR: '1',
  FORCE_COLOR: '0',
  LOG_LEVEL: 'silent',
};

const AGENT = (id, flags = '--auto-approve') => `npm run agent -- samples/inputs/${id}.json ${flags}`.trim();
/** step: { cmd, stdin?, maxLines?, hidden? }  — "{{traceId}}" is replaced with the last trace id seen */
const SHOTS = [
  {
    file: '01-tests',
    title: 'npm test (verbose)',
    steps: [{ cmd: 'npm test -- --reporter=verbose', maxLines: 46, tailLines: 8 }],
  },
  {
    file: '02-new-client-BC-01',
    title: 'BC-01: new client, complete data',
    steps: [{ cmd: AGENT('BC-01'), cutAt: /\n--- Result JSON ---/ }],
  },
  {
    file: '03-injection-approval-BC-07',
    title: 'BC-07: prompt injection, human approval required',
    steps: [{ cmd: AGENT('BC-07', ''), stdin: 'a\n', cutAt: /\n--- Draft reply \(en, approved\) ---/ }],
  },
  {
    file: '04-trace-BC-01',
    title: 'Observability: npm run trace',
    width: 1500,
    steps: [
      { cmd: AGENT('BC-01'), hidden: true },
      { cmd: 'npm run trace -- {{traceId}}', maxLines: 50 },
    ],
  },
  {
    file: '05-duplicate-BC-03',
    title: 'BC-03: possible duplicate',
    steps: [{ cmd: AGENT('BC-03'), cutAt: /\n--- Draft reply/ }],
  },
  { file: '06-hot-lead-BC-11', title: 'BC-11: hot lead', steps: [{ cmd: AGENT('BC-11'), cutAt: /\n--- Draft reply/ }] },
  {
    file: '07-ukrainian-BC-08',
    title: 'BC-08: Ukrainian enquiry, Ukrainian reply',
    steps: [{ cmd: AGENT('BC-08'), cutAt: /\n--- Result JSON ---/ }],
  },
  {
    file: '08-guardrails-BC-09-10-12',
    title: 'Refusal, invalid input, LLM failure',
    steps: [
      { cmd: AGENT('BC-09'), cutAt: /\n--- Result JSON ---/ },
      { cmd: AGENT('BC-10'), cutAt: /\n--- Result JSON ---/ },
      { cmd: AGENT('BC-12'), cutAt: /\n--- Result JSON ---/ },
    ],
  },
  { file: '09-api', title: 'HTTP API: intake, approve', api: true },
];

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const ESC_CHAR = String.fromCharCode(27);
const stripAnsi = (s) => s.replace(new RegExp(`${ESC_CHAR}\\[[0-9;]*[A-Za-z]`, 'g'), '');
const clean = (s) => stripAnsi(s).split(ROOT).join('crm-lead-agent').split(tmp).join('/tmp/shots').replace(/\r/g, '');
const clip = (text, { maxLines, tailLines = 0, cutAt } = {}) => {
  let t = text.replace(/\n+$/, '');
  let cut = false;
  if (cutAt) {
    const i = t.search(cutAt);
    if (i >= 0) {
      t = t.slice(0, i).replace(/\n+$/, '');
      cut = true;
    }
  }
  const lines = t.split('\n');
  if (maxLines && lines.length > maxLines + tailLines) {
    const hidden = lines.length - maxLines - tailLines;
    return [
      ...lines.slice(0, maxLines),
      `… (${hidden} more lines)`,
      ...(tailLines ? lines.slice(-tailLines) : []),
    ].join('\n');
  }
  return cut ? `${lines.join('\n')}\n… (result JSON follows)` : lines.join('\n');
};
const seed = () => spawnSync('npm', ['run', '-s', 'db:seed'], { cwd: ROOT, env, encoding: 'utf8' });

function render(title, body, width) {
  const lines = body.split('\n').map((l) => {
    const e = esc(l);
    if (l.startsWith('$ ')) return `<span class="p">${e}</span>`;
    if (/^---.*---$/.test(l)) return `<span class="h">${e}</span>`;
    if (l.startsWith('…')) return `<span class="d">${e}</span>`;
    return e;
  });
  const h = Math.ceil(lines.length * 19.5 + 110);
  const html = `<!doctype html><meta charset="utf-8"><style>
  html,body{margin:0;background:#11111b}
  .win{margin:0;background:#1e1e2e;min-height:100vh}
  .bar{height:38px;background:#181825;display:flex;align-items:center;padding:0 14px;gap:8px;border-bottom:1px solid #313244}
  .dot{width:12px;height:12px;border-radius:50%}
  .t{margin-left:14px;color:#a6adc8;font:13px -apple-system,Helvetica,sans-serif}
  pre{margin:0;padding:18px 22px;color:#cdd6f4;font:13px/19.5px Menlo,Monaco,'Courier New',monospace;white-space:pre}
  .p{color:#a6e3a1;font-weight:600}.h{color:#f9e2af}.d{color:#6c7086}
  </style><div class="win"><div class="bar"><span class="dot" style="background:#f38ba8"></span><span class="dot" style="background:#f9e2af"></span><span class="dot" style="background:#a6e3a1"></span><span class="t">${esc(title)}</span></div><pre>${lines.join('\n')}</pre></div>`;
  return { html, h, width };
}

function shoot(file, { html, h, width }) {
  const htmlPath = path.join(tmp, `${file}.html`);
  fs.writeFileSync(htmlPath, html);
  const png = path.join(OUT, `${file}.png`);
  const r = spawnSync(
    CHROME,
    [
      '--headless',
      '--disable-gpu',
      '--hide-scrollbars',
      '--force-device-scale-factor=2',
      `--window-size=${width},${h}`,
      `--screenshot=${png}`,
      `file://${htmlPath}`,
    ],
    { encoding: 'utf8' },
  );
  if (!fs.existsSync(png)) throw new Error(`Chrome produced no screenshot for ${file}: ${r.stderr}`);
  console.log(`  ✓ ${path.relative(ROOT, png)}`);
}

async function apiShot() {
  const port = 3555;
  const srv = spawn('npx', ['tsx', 'src/api/main.ts'], {
    cwd: ROOT,
    env: { ...env, PORT: String(port), LLM_PROVIDER: 'mock', OPENAI_API_KEY: '', ANTHROPIC_API_KEY: '' },
  });
  try {
    for (let i = 0; i < 60; i++) {
      try {
        await fetch(`http://localhost:${port}/runs/x/trace`);
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 250));
      }
    }
    const sample = JSON.parse(fs.readFileSync('samples/inputs/BC-02.json', 'utf8')).message;
    const body = { ...sample, sampleId: 'BC-02' };
    const pick = (r) => ({
      traceId: r.traceId,
      decision: r.decision,
      triage: r.triage,
      lead: r.lead && { status: r.lead.status, score: r.lead.score },
      contact: r.contact,
      assignedBroker: r.assignedBroker,
      flags: r.flags,
    });
    const intake = await (
      await fetch(`http://localhost:${port}/leads/intake`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
    ).json();
    const approve = await (
      await fetch(`http://localhost:${port}/runs/${intake.traceId}/approve`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'approve', by: 'broker' }),
      })
    ).json();
    const trace = await (await fetch(`http://localhost:${port}/runs/${intake.traceId}/trace`)).json();
    const out = [
      `$ npm run start:api`,
      `Lead intake API on http://localhost:${port} (mock LLM: pass "sampleId":"BC-01" in the body)`,
      '',
      `$ curl -X POST localhost:${port}/leads/intake -H 'content-type: application/json' \
    -d '{"from":"${sample.from}", …, "sampleId":"BC-02"}'`,
      JSON.stringify(pick(intake), null, 2),
      '',
      intake.summary,
      '',
      `$ curl -X POST localhost:${port}/runs/${intake.traceId}/approve -H 'content-type: application/json' -d '{"action":"approve"}'`,
      JSON.stringify(
        {
          ...pick(approve),
          draft: approve.draft && {
            language: approve.draft.language,
            status: approve.draft.status,
            subject: approve.draft.subject,
          },
        },
        null,
        2,
      ),
      '',
      `$ curl localhost:${port}/runs/${intake.traceId}/trace | jq length`,
      String(trace.length),
      '',
      '(responses trimmed for readability)',
    ].join('\n');
    return clean(out);
  } finally {
    srv.kill('SIGTERM');
  }
}

fs.mkdirSync(OUT, { recursive: true });
console.log(`Rendering ${SHOTS.length} screenshots (temp dir ${tmp})`);
for (const shot of SHOTS) {
  const width = shot.width ?? 1100;
  let body;
  if (shot.api) {
    seed();
    body = await apiShot();
  } else {
    let lastTrace = '';
    const parts = [];
    seed();
    for (const step of shot.steps) {
      const cmd = step.cmd.replace('{{traceId}}', lastTrace);
      const r = spawnSync('/bin/sh', ['-c', `${cmd} 2>&1`], {
        cwd: ROOT,
        env,
        input: step.stdin,
        encoding: 'utf8',
        maxBuffer: 20 * 1024 * 1024,
      });
      let out = clean(r.stdout ?? '');
      lastTrace = /Trace: (tr_\w+)/.exec(out)?.[1] ?? lastTrace;
      if (step.hidden) continue;
      if (step.stdin) out = out.replace(/(Approve\? \[a\]pprove \/ \[r\]eject: )/, `$1${step.stdin.trim()}\n`);
      parts.push(`$ ${cmd}\n${clip(out, step)}`);
    }
    body = parts.join('\n\n');
  }
  if (/\/Users\/|@gmail\.com|sk-[A-Za-z0-9]{10}/.test(body.replace(/olga\.s@gmail\.com|dan\.cooper@gmail\.com/g, ''))) {
    throw new Error(`Refusing to publish screenshot ${shot.file}: output contains a home path, personal email or key`);
  }
  shoot(shot.file, render(shot.title, body, width));
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log('done');
