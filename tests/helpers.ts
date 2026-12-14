import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createAgent } from '../src/agent';
import { CrmRepo } from '../src/crm/repo';
import type { LlmClient } from '../src/llm/client';
import { MockLlmClient } from '../src/llm/mockClient';
import { Tracer } from '../src/observability/tracer';

const root = fileURLToPath(new URL('../', import.meta.url));
export const loadSample = (id: string) => JSON.parse(fs.readFileSync(`${root}samples/inputs/${id}.json`, 'utf8'));
export const loadExpected = (id: string) => JSON.parse(fs.readFileSync(`${root}samples/expected/${id}.json`, 'utf8'));
export const sampleIds = () =>
  fs
    .readdirSync(`${root}samples/inputs`)
    .map((f) => f.replace('.json', ''))
    .sort();

export function makeAgent(llm?: LlmClient) {
  const repo = new CrmRepo(':memory:');
  repo.seed();
  const tracer = new Tracer({ keepInMemory: true });
  const mock = new MockLlmClient();
  const agent = createAgent({ llm: llm ?? mock, repo, tracer, limits: { toolBaseMs: 1 } });
  return { agent, repo, tracer, mock };
}
export const TABLES = ['contacts', 'companies', 'leads', 'tasks', 'email_drafts'] as const;
export const counts = (repo: CrmRepo) =>
  Object.fromEntries(TABLES.map((t) => [t, repo.count(t)])) as Record<(typeof TABLES)[number], number>;
