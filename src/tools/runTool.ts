import { ToolError } from '../errors';
import type { Tracer } from '../observability/tracer';
import { withRetry, withTimeout } from '../utils/retry';
import { TOOLS, type ToolContext, type ToolName } from './registry';

export interface ToolResult {
  tool: ToolName;
  ok: true;
  input: unknown;
  output: any;
  attempts: number;
  latencyMs: number;
}

export interface RunToolOpts {
  tracer?: Tracer;
  traceId?: string;
  node?: string;
  retries?: number;
  timeoutMs?: number;
  baseMs?: number;
}

/** Validates input/output with Zod, applies a timeout and retry with exponential backoff, and traces every attempt. */
export async function runTool(
  name: ToolName,
  rawInput: unknown,
  ctx: ToolContext,
  o: RunToolOpts = {},
): Promise<ToolResult> {
  const def = TOOLS[name];
  if (!def) throw new ToolError('TOOL_UNKNOWN', `Unknown tool ${name}`, false);
  const parsed = def.input.safeParse(rawInput);
  if (!parsed.success) throw new ToolError('TOOL_INPUT_INVALID', `${name}: ${parsed.error.message}`, false);
  const t0 = Date.now();
  let attempts = 0;
  try {
    const output = await withRetry(
      async (attempt) => {
        attempts = attempt;
        const out = await withTimeout(
          Promise.resolve().then(() => def.run(parsed.data, ctx)),
          o.timeoutMs ?? 5000,
          () => new ToolError('TOOL_TIMEOUT', `${name} timed out`),
        );
        const v = def.output.safeParse(out);
        if (!v.success) throw new ToolError('TOOL_OUTPUT_INVALID', `${name} output invalid: ${v.error.message}`, false);
        return v.data;
      },
      {
        retries: o.retries ?? 2,
        baseMs: o.baseMs ?? 20,
        onRetry: (e, attempt) =>
          o.tracer?.emit(o.traceId ?? '-', o.node ?? 'execute', 'tool_error', {
            tool: name,
            attempt,
            error: (e as Error).message,
            willRetry: true,
          }),
      },
    );
    const latencyMs = Date.now() - t0;
    o.tracer?.emit(o.traceId ?? '-', o.node ?? 'execute', 'tool_call', {
      tool: name,
      args: parsed.data,
      result: summarize(output),
      latencyMs,
      attempt: attempts,
    });
    return { tool: name, ok: true, input: parsed.data, output, attempts, latencyMs };
  } catch (e) {
    o.tracer?.emit(o.traceId ?? '-', o.node ?? 'execute', 'tool_error', {
      tool: name,
      attempt: attempts,
      error: (e as Error).message,
      willRetry: false,
    });
    throw e instanceof ToolError ? e : new ToolError('TOOL_FAILED', `${name}: ${(e as Error).message}`, false);
  }
}

function summarize(out: any): unknown {
  if (out?.candidates)
    return { match: out.match, candidates: out.candidates.map((c: any) => ({ id: c.id, similarity: c.similarity })) };
  if (out?.listings)
    return { count: out.listings.length, relaxed: out.relaxed, ids: out.listings.map((l: any) => l.id) };
  if (out?.changes) return { contact: out.contact, company: out.company, changes: out.changes.length };
  return out;
}
