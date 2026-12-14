#!/usr/bin/env node
// PostToolUse(Edit|Write): type-checks after TypeScript edits and feeds errors back to Claude (exit 2).
import { spawnSync } from 'node:child_process';

const input = JSON.parse(await new Promise((r) => { let d = ''; process.stdin.on('data', (c) => (d += c)).on('end', () => r(d || '{}')); }));
const file = String(input.tool_input?.file_path ?? '');
if (!/\.(ts|tsx)$/.test(file) || !/(^|\/)(src|tests|scripts)\//.test(file)) process.exit(0);

const r = spawnSync('npx', ['tsc', '--noEmit', '--pretty', 'false'], { cwd: process.env.CLAUDE_PROJECT_DIR || process.cwd(), encoding: 'utf8' });
if (r.status !== 0) {
  console.error(`tsc found type errors after editing ${file}:\n${(r.stdout + r.stderr).split('\n').slice(0, 25).join('\n')}`);
  process.exit(2);
}
process.exit(0);
