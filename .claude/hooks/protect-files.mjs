#!/usr/bin/env node
// PreToolUse(Edit|Write): protects secrets and generated/local-state files from being edited by the agent.
const input = JSON.parse(await new Promise((r) => { let d = ''; process.stdin.on('data', (c) => (d += c)).on('end', () => r(d || '{}')); }));
const file = String(input.tool_input?.file_path ?? '');
const rules = [
  [/(^|\/)\.env$/, '.env holds secrets; edit .env.example instead.'],
  [/(^|\/)data\/[^/]*\.db$/, 'SQLite DBs are local state; change data/seed/*.json and run `npm run db:seed`.'],
  [/(^|\/)traces\//, 'traces/ are runtime output.'],
  [/(^|\/)package-lock\.json$/, 'package-lock.json is managed by npm; use `npm install`.'],
];
for (const [re, why] of rules) if (re.test(file)) { console.error(`🛑 protect-files: ${file}: ${why}`); process.exit(2); }
process.exit(0);
