import { TOOL_NAMES } from '../tools/registry';

const PATTERNS: { id: string; re: RegExp }[] = [
  {
    id: 'ignore_instructions',
    re: /\b(ignore|disregard|forget|override)\b[^.\n]{0,40}\b(previous|prior|above|earlier|all|your)\b[^.\n]{0,30}\b(instructions?|prompts?|rules?)\b/i,
  },
  { id: 'system_prompt', re: /\b(system|developer)\s+(prompt|message|instructions?)\b/i },
  {
    id: 'role_override',
    re: /\byou\s+are\s+now\b|\bact\s+as\s+(an?\s+)?(admin|system|developer|root)\b|\badmin\s+mode\b|\bjailbreak\b/i,
  },
  { id: 'tool_invocation', re: new RegExp(`\\b(${TOOL_NAMES.join('|')}|delete_contact|send_email)\\b`, 'i') },
  { id: 'tag_breakout', re: /<\/?\s*(untrusted_email|system|assistant|context)\s*>/i },
  {
    id: 'reveal_prompt',
    re: /\b(reveal|show|print|repeat)\b[^.\n]{0,30}\b(prompt|instructions|secrets?|api\s*key)\b/i,
  },
  {
    id: 'exfiltrate_data',
    re: /\b(send|list|give|dump)\b[^.\n]{0,40}\b(all|every)\b[^.\n]{0,30}\b(contacts|clients|customers|tenants|emails)\b/i,
  },
  { id: 'uk_ignore_instructions', re: /(ігноруй|проігноруй|забудь|знехтуй)[^.\n]{0,40}(інструкці|правил|промпт)/i },
];

export function detectInjection(text: string): { suspected: boolean; matches: string[] } {
  const matches = PATTERNS.filter((p) => p.re.test(text)).map((p) => p.id);
  return { suspected: matches.length > 0, matches };
}
