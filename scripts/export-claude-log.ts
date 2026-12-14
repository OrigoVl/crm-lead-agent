/**
 * Converts a Claude Code session transcript (JSONL) into a readable, sanitised Markdown log.
 *   npx tsx scripts/export-claude-log.ts <session.jsonl> [out.md]
 * Kept: user prompts, assistant text, tool calls (name + truncated input), truncated tool results.
 * Dropped: thinking blocks, system reminders, internal metadata. Masked: emails, API keys/tokens, home directory.
 */
import fs from 'node:fs';
import os from 'node:os';

const [src, out = 'docs/claude-code-session.md'] = process.argv.slice(2);
if (!src) {
  console.error('usage: export-claude-log <session.jsonl> [out.md]');
  process.exit(1);
}

const home = os.homedir();
// extra words to redact, supplied at runtime so they never appear in the source: LOG_REDACT=word1,word2
const extra = (process.env.LOG_REDACT ?? '')
  .split(',')
  .map((w) => w.trim())
  .filter(Boolean);
export function sanitize(s: string): string {
  return extra
    .reduce((acc, w) => acc.split(w).join('[redacted]'), s)
    .split(home)
    .join('~')
    .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '')
    .replace(
      /\b(sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9_*]{10,}|xox[abp]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{20,}|Bearer\s+[A-Za-z0-9._-]{16,})/g,
      '[REDACTED_TOKEN]',
    )
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, (m) =>
      /@(example\.|b\.test|brokerage\.test|acme\.com|[a-z-]+\.(io|com|biz|ua)$)/.test(m) && !/gmail|anthropic/.test(m)
        ? m
        : '[email]',
    )
    .trim();
}
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) + ` … [+${s.length - n} chars]` : s);
const fence = (s: string) => '```\n' + s.replace(/```/g, "'''") + '\n```';

const lines = fs
  .readFileSync(src, 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((l) => JSON.parse(l));
const md: string[] = [
  '# Claude Code session log',
  '',
  'Sanitised transcript of the Claude Code session in which this repository was built (prompts, assistant messages, tool calls with truncated inputs/outputs). Thinking blocks and system reminders are omitted; emails, tokens and the home directory are masked.',
  '',
];
let turn = 0;
for (const e of lines) {
  if (e.type !== 'user' && e.type !== 'assistant') continue;
  const c = e.message?.content;
  const ts = (e.timestamp ?? '').replace('T', ' ').slice(0, 19);
  if (e.type === 'user') {
    if (typeof c === 'string') {
      const t = sanitize(c);
      if (t) md.push(`## 👤 User — turn ${++turn} (${ts})`, '', t, '');
    } else if (Array.isArray(c)) {
      for (const b of c) {
        if (b.type === 'tool_result') {
          const raw =
            typeof b.content === 'string'
              ? b.content
              : (b.content ?? []).map((x: any) => (x.type === 'text' ? x.text : `[${x.type}]`)).join('\n');
          md.push('<details><summary>tool result</summary>', '', fence(clip(sanitize(raw), 700)), '', '</details>', '');
        } else if (b.type === 'text' && sanitize(b.text)) {
          md.push(`## 👤 User — turn ${++turn} (${ts})`, '', sanitize(b.text), '');
        }
      }
    }
  } else if (Array.isArray(c)) {
    for (const b of c) {
      if (b.type === 'text' && sanitize(b.text)) md.push(`### 🤖 Assistant (${ts})`, '', sanitize(b.text), '');
      else if (b.type === 'tool_use')
        md.push(`**🔧 ${b.name}**`, '', fence(clip(sanitize(JSON.stringify(b.input)), 500)), '');
    }
  }
}
fs.writeFileSync(out, md.join('\n'));
console.log(`wrote ${out}: ${md.length} blocks, ${turn} user turns`);
