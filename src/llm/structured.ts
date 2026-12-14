import type { z } from 'zod';
import { AgentError, LlmOutputError } from '../errors';
import type { Tracer } from '../observability/tracer';
import { withRetry } from '../utils/retry';
import type { LlmClient } from './client';
import type { Prompt } from './prompts';

export function extractJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const candidate = (fenced?.[1] ?? text).trim();
  try {
    return JSON.parse(candidate);
  } catch {
    /* fall through to brace scan */
  }
  const s = candidate.indexOf('{'),
    e = candidate.lastIndexOf('}');
  if (s >= 0 && e > s) return JSON.parse(candidate.slice(s, e + 1));
  throw new Error('no JSON object found');
}

export interface StructuredOpts<T> {
  llm: LlmClient;
  tracer: Tracer;
  traceId: string;
  node: string;
  prompt: Prompt;
  user: string;
  schema: z.ZodType<T>;
  caseId?: string | null;
  transportRetries?: number;
}

/** One logical LLM call: transport retries, JSON parsing, Zod validation, one corrective retry on bad output. */
export async function structuredCall<T>(o: StructuredOpts<T>): Promise<{ data: T; tokens: number }> {
  let user = o.user;
  let tokens = 0;
  for (let outputAttempt = 1; outputAttempt <= 2; outputAttempt++) {
    const t0 = Date.now();
    const res = await withRetry(
      () => o.llm.complete({ node: o.node, system: o.prompt.text, user, traceId: o.traceId, caseId: o.caseId }),
      {
        retries: o.transportRetries ?? 2,
        baseMs: 50,
        shouldRetry: (e) => !(e instanceof AgentError) || e.retryable,
        onRetry: (e, attempt) =>
          o.tracer.emit(o.traceId, o.node, 'llm_retry', { attempt, error: (e as Error).message }),
      },
    );
    tokens += res.inputTokens + res.outputTokens;
    let error: string | null = null;
    try {
      const parsed = o.schema.safeParse(extractJson(res.text));
      if (parsed.success) {
        o.tracer.emit(o.traceId, o.node, 'llm_call', {
          promptVersion: o.prompt.tag,
          model: res.model,
          inputTokens: res.inputTokens,
          outputTokens: res.outputTokens,
          latencyMs: Date.now() - t0,
          outputAttempt,
        });
        return { data: parsed.data, tokens };
      }
      error = parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ');
    } catch (e) {
      error = `not valid JSON (${(e as Error).message})`;
    }
    o.tracer.emit(o.traceId, o.node, 'llm_invalid_output', { promptVersion: o.prompt.tag, outputAttempt, error });
    user = `${o.user}\n\nYour previous answer was rejected: ${error}\nReturn ONLY a valid JSON object that matches the required shape.`;
  }
  throw new LlmOutputError(`${o.node}: LLM returned invalid output twice`);
}
