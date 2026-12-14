import 'dotenv/config';
import { createAgent } from './agent';
import { CrmRepo } from './crm/repo';
import type { LlmClient } from './llm/client';
import { AnthropicClient, OpenAiClient } from './llm/httpClients';
import { MockLlmClient } from './llm/mockClient';
import { createLogger, Tracer } from './observability/tracer';

export interface RuntimeOpts {
  live?: boolean;
  dbPath?: string;
  traceDir?: string | null;
  freshDb?: boolean;
}

export function createLlmFromEnv(live: boolean): LlmClient {
  if (!live) return new MockLlmClient();
  const provider = (process.env.LLM_PROVIDER ?? 'openai').toLowerCase();
  const model = process.env.LLM_MODEL || undefined;
  if (provider === 'anthropic') {
    if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');
    return new AnthropicClient(process.env.ANTHROPIC_API_KEY, model);
  }
  if (!process.env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY is not set (see .env.example)');
  return new OpenAiClient(process.env.OPENAI_API_KEY, model);
}

export function createRuntime(o: RuntimeOpts = {}) {
  const repo = new CrmRepo(o.dbPath ?? process.env.CRM_DB_PATH ?? 'data/crm.db');
  if (o.freshDb || !repo.isSeeded()) repo.seed();
  const tracer = new Tracer({
    dir: o.traceDir === undefined ? (process.env.TRACE_DIR ?? 'traces') : o.traceDir,
    logger: createLogger(),
    keepInMemory: true,
  });
  const llm = createLlmFromEnv(!!o.live);
  const agent = createAgent({ llm, repo, tracer });
  return { agent, repo, tracer, llm };
}
