import 'dotenv/config';
import { createAgent, type Agent } from './agent';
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

export interface LiveModel {
  provider: 'openai' | 'anthropic';
  model: string;
  label: string;
}

/** Models the browser UI / API may use in live mode. A fixed list: arbitrary model strings are never forwarded. */
const MODEL_CATALOG: LiveModel[] = [
  { provider: 'openai', model: 'gpt-4o-mini', label: 'OpenAI gpt-4o-mini (fast, cheap)' },
  { provider: 'anthropic', model: 'claude-haiku-5-5', label: 'Anthropic Claude Haiku 5.5 (fast, cheap)' },
  { provider: 'anthropic', model: 'claude-sonnet-5-5', label: 'Anthropic Claude Sonnet 5.5 (balanced)' },
  { provider: 'anthropic', model: 'claude-opus-5-5', label: 'Anthropic Claude Opus 5.5 (most capable, costs more)' },
];

export interface ApiRuntime {
  repo: CrmRepo;
  tracer: Tracer;
  mock: Agent;
  /** Live models whose API key is configured. Empty = live mode unavailable. */
  liveModels: LiveModel[];
  /** Returns the agent for an allowed live model, or undefined. Agents are created lazily and cached. */
  getLive(provider?: string, model?: string): Agent | undefined;
  /** Every agent created so far (used to find the one waiting for an approval). */
  allAgents(): Agent[];
}

function llmFor(m: LiveModel): LlmClient {
  if (m.provider === 'anthropic') return new AnthropicClient(process.env.ANTHROPIC_API_KEY!, m.model);
  return new OpenAiClient(process.env.OPENAI_API_KEY!, m.model);
}

/** Runtime for the HTTP API / browser UI: a free offline mock agent, plus live agents for every provider with a key. */
export function createApiRuntime(
  o: { dbPath?: string; traceDir?: string | null; env?: NodeJS.ProcessEnv } = {},
): ApiRuntime {
  const env = o.env ?? process.env;
  const repo = new CrmRepo(o.dbPath ?? env.CRM_DB_PATH ?? 'data/crm.db');
  if (!repo.isSeeded()) repo.seed();
  const tracer = new Tracer({
    dir: o.traceDir === undefined ? (env.TRACE_DIR ?? 'traces') : o.traceDir,
    logger: createLogger(),
  });
  const mock = createAgent({ llm: new MockLlmClient(), repo, tracer });
  const hasKey = (p: string) => !!(p === 'anthropic' ? env.ANTHROPIC_API_KEY : env.OPENAI_API_KEY);
  let liveModels = MODEL_CATALOG.filter((m) => hasKey(m.provider));
  // the provider/model configured in .env goes first, so it is the UI default
  const pref = (env.LLM_PROVIDER ?? 'openai').toLowerCase();
  liveModels = [...liveModels].sort((a, b) => Number(b.provider === pref) - Number(a.provider === pref));
  const cache = new Map<string, Agent>();
  return {
    repo,
    tracer,
    mock,
    liveModels,
    getLive(provider, model) {
      const m = provider ? liveModels.find((x) => x.provider === provider && x.model === model) : liveModels[0];
      if (!m) return undefined;
      const k = `${m.provider}/${m.model}`;
      if (!cache.has(k)) cache.set(k, createAgent({ llm: llmFor(m), repo, tracer }));
      return cache.get(k);
    },
    allAgents: () => [mock, ...cache.values()],
  };
}
