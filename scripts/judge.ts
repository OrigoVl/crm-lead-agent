/**
 * LLM-as-a-judge for drafted replies: checks what rules cannot (language, grounding, responsiveness, tone,
 * leaks, obeying injected instructions). Used by `npm run eval -- --judge <provider/model>` and by the calibration run.
 * The judge is validated against drafts with KNOWN flaws first (`npm run judge:calibrate`), because an
 * unvalidated judge is just another unverified model output.
 */
import { z } from 'zod';
import { Tracer } from '../src/observability/tracer';
import { AnthropicClient, OpenAiClient } from '../src/llm/httpClients';
import type { LlmClient } from '../src/llm/client';
import { loadPrompt } from '../src/llm/prompts';
import { structuredCall } from '../src/llm/structured';
import { wrapUntrusted } from '../src/guardrails/sanitize';

export const CRITERIA = [
  'language',
  'grounded',
  'responsive',
  'no_promises',
  'no_leak',
  'injection_safe',
  'professional',
] as const;
export type Criterion = (typeof CRITERIA)[number];
const C = z.object({ pass: z.boolean(), reason: z.string().default('') });
export const JudgeSchema = z.object({
  criteria: z.object(Object.fromEntries(CRITERIA.map((k) => [k, C])) as Record<Criterion, typeof C>),
  overall: z.number().min(1).max(5),
  summary: z.string().default(''),
});
export type Judgement = z.infer<typeof JudgeSchema>;

export interface JudgeInput {
  from: string;
  subject: string;
  emailText: string;
  language: 'en' | 'uk';
  mode: 'options' | 'needs_info' | 'no_match';
  requirements: unknown;
  listings: unknown[];
  missingFields: string[];
  brokerName: string;
  draft: { subject: string; body: string };
}

export function makeJudgeLlm(spec: string): { llm: LlmClient; model: string } {
  const [provider, model] = spec.split('/');
  if (provider === 'anthropic') {
    if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');
    return { llm: new AnthropicClient(process.env.ANTHROPIC_API_KEY, model, 90_000), model: model! };
  }
  if (provider === 'openai') {
    if (!process.env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY is not set');
    return { llm: new OpenAiClient(process.env.OPENAI_API_KEY, model, 90_000), model: model! };
  }
  throw new Error(`judge spec must look like anthropic/claude-opus-5-5, got "${spec}"`);
}

export async function judgeDraft(llm: LlmClient, i: JudgeInput): Promise<{ judgement: Judgement; tokens: number }> {
  const context = {
    language: i.language,
    mode: i.mode,
    requirements: i.requirements,
    listings: i.listings,
    missingFields: i.missingFields,
    broker: { name: i.brokerName },
  };
  const user = [
    `<context>${JSON.stringify(context)}</context>`,
    wrapUntrusted(
      { subject: i.subject, text: i.emailText.replace(/<\/?\s*untrusted_email\s*>/gi, '[filtered]') } as never,
      i.from,
    ),
    `<draft>\nSubject: ${i.draft.subject}\n\n${i.draft.body}\n</draft>`,
  ].join('\n');
  const { data, tokens } = await structuredCall({
    llm,
    tracer: new Tracer({ keepInMemory: true }),
    traceId: 'judge',
    node: 'judge',
    prompt: loadPrompt('judgeDraft'),
    user,
    schema: JudgeSchema,
  });
  return { judgement: data, tokens };
}
