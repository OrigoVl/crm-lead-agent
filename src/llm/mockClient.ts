import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LlmError } from '../errors';
import type { LlmClient, LlmRequest, LlmResponse } from './client';

const FIXTURES = fileURLToPath(new URL('../../fixtures/llm/', import.meta.url));

function lookup(obj: unknown, p: string): unknown {
  return p.split('.').reduce<any>((o, k) => (o == null ? undefined : o[k]), obj);
}
function render(tpl: unknown, ctx: unknown): unknown {
  if (typeof tpl === 'string') {
    return tpl.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_m, p: string) => {
      const v = lookup(ctx, p);
      if (v === undefined || v === null) throw new Error(`mock fixture placeholder {{${p}}} not found in context`);
      return String(v);
    });
  }
  if (Array.isArray(tpl)) return tpl.map((x) => render(x, ctx));
  if (tpl && typeof tpl === 'object')
    return Object.fromEntries(Object.entries(tpl).map(([k, v]) => [k, render(v, ctx)]));
  return tpl;
}

/**
 * Deterministic offline LLM. Reads fixtures/llm/<caseId>/<node>.json (or <node>.<n>.json for the n-th call of that node).
 * Special fixtures: {"__raw": "text"} returns raw text (invalid JSON), {"__error": "msg"} throws a retryable LlmError.
 * String values may use {{path}} placeholders resolved against the JSON inside the prompt's <context> block.
 */
export class MockLlmClient implements LlmClient {
  readonly calls: LlmRequest[] = [];
  private counters = new Map<string, number>();
  constructor(
    private defaultCase?: string,
    private dir = FIXTURES,
  ) {}

  async complete(req: LlmRequest): Promise<LlmResponse> {
    this.calls.push(req);
    const caseId = req.caseId ?? this.defaultCase;
    if (!caseId) throw new LlmError('MOCK_NO_CASE', 'MockLlmClient needs a caseId (sample id)', false);
    const key = `${req.traceId}|${req.node}`;
    const n = (this.counters.get(key) ?? 0) + 1;
    this.counters.set(key, n);
    const base = path.join(this.dir, caseId, req.node);
    const file = [`${base}.${n}.json`, `${base}.json`].find((f) => fs.existsSync(f));
    if (!file) throw new LlmError('MOCK_FIXTURE_MISSING', `No fixture for ${caseId}/${req.node}`, false);
    const fx = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (fx.__error) throw new LlmError('LLM_TIMEOUT', String(fx.__error), true);
    const model = 'mock-llm';
    const inputTokens = Math.ceil((req.system.length + req.user.length) / 4);
    if (typeof fx.__raw === 'string')
      return { text: fx.__raw, model, inputTokens, outputTokens: Math.ceil(fx.__raw.length / 4) };
    const ctxMatch = /<context>\s*([\s\S]*?)\s*<\/context>/.exec(req.user);
    const ctx = ctxMatch ? JSON.parse(ctxMatch[1]!) : {};
    const text = JSON.stringify(render(fx, ctx));
    return { text, model, inputTokens, outputTokens: Math.ceil(text.length / 4) };
  }
}
