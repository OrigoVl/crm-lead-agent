#!/usr/bin/env node
// PreToolUse(Bash): blocks risky git operations and secret leaks. Exit 2 = block, stderr is shown to Claude.
import { execSync } from 'node:child_process';

const input = JSON.parse(await new Promise((r) => { let d = ''; process.stdin.on('data', (c) => (d += c)).on('end', () => r(d || '{}')); }));
const cmd = String(input.tool_input?.command ?? '');
const block = (msg) => { console.error(`🛑 guard-bash: ${msg}`); process.exit(2); };

if (/\bgit\s+push\b[^\n;&|]*(--force\b|--force-with-lease|\s-f\b|\s\+\S)/.test(cmd)) block('force-push needs explicit user approval; ask the user (or let them run it with the ! prefix).');
if (/\bgit\s+reset\s+--hard\b/.test(cmd)) block('git reset --hard discards work; ask the user first.');
if (/\bgit\s+add\b[^\n;&|]*(\s-A\b|\s--all\b|\s\.(\s|$))/.test(cmd) && !/\.gitignore/.test(cmd)) {
  // allowed, but make sure nothing sensitive would be swept in
  try {
    const status = execSync('git status --porcelain', { encoding: 'utf8' });
    if (/^\?\?\s+(\.env|data\/.*\.db|traces\/)/m.test(status)) block('untracked .env / data/*.db / traces/ present; add files explicitly instead of `git add -A/.`');
  } catch { /* not a git repo */ }
}
if (/\bgit\s+add\b[^\n;&|]*(\.env(?!\.example)\b|data\/[^\s]*\.db|traces\/)/.test(cmd)) block('refusing to stage .env, SQLite DBs or traces.');

if (/\bgit\s+(commit|push)\b/.test(cmd)) {
  let diff = '';
  try { diff = execSync('git diff --cached -U0', { encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 }); } catch { /* ignore */ }
  const added = diff.split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).join('\n');
  const patterns = [
    [/\bsk-[A-Za-z0-9_-]{20,}/, 'OpenAI-style API key'],
    [/\bgh[pousr]_[A-Za-z0-9]{20,}/, 'GitHub token'],
    [/\bAIza[0-9A-Za-z_-]{30,}/, 'Google API key'],
    [/\bxox[abp]-[A-Za-z0-9-]{10,}/, 'Slack token'],
    [/-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/, 'private key'],
    [/\b(OPENAI|ANTHROPIC)_API_KEY\s*=\s*\S{12,}/, 'API key assignment'],
    [/[A-Za-z0-9._%+-]+@(gmail|outlook|hotmail|yahoo|icloud)\.com/i, 'personal email address (use the noreply address or [email])'],
  ];
  for (const [re, name] of patterns) if (re.test(added)) block(`staged changes contain a ${name}. Remove it before committing/pushing.`);
}
process.exit(0);
