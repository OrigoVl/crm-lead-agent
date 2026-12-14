import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAppModule } from '../../src/api/app.module';
import { makeAgent, loadSample } from '../helpers';

let app: INestApplication;
let base: string;
let repo: ReturnType<typeof makeAgent>['repo'];
beforeAll(async () => {
  const rt = makeAgent();
  repo = rt.repo;
  const runtime = {
    repo: rt.repo,
    tracer: rt.tracer,
    mock: rt.agent,
    liveModels: [],
    getLive: () => undefined,
    allAgents: () => [rt.agent],
  };
  app = await NestFactory.create(createAppModule({ runtime }), { logger: false });
  await app.listen(0);
  base = await app.getUrl();
});
afterAll(() => app.close());
const post = (path: string, body: unknown) =>
  fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

describe('HTTP API', () => {
  it('intake → pending_approval → approve → committed, and the trace is readable', async () => {
    const res = await post('/leads/intake', { ...loadSample('BC-02').message, sampleId: 'BC-02' });
    expect(res.status).toBe(201);
    const run = await res.json();
    expect(run.decision).toBe('pending_approval');
    expect(run.summary).toContain('Pending approval');
    expect(repo.count('leads')).toBe(0);

    const ok = await post(`/runs/${run.traceId}/approve`, { action: 'approve', by: 'api-test' });
    expect((await ok.json()).decision).toBe('committed');
    expect(repo.count('leads')).toBe(1);

    const trace = await (await fetch(`${base}/runs/${run.traceId}/trace`)).json();
    expect(trace.some((e: any) => e.event === 'tool_call')).toBe(true);
  });
  it('invalid input → 400 with a validation code', async () => {
    const res = await post('/leads/intake', { subject: 'x', body: '', sampleId: 'BC-10' });
    expect(res.status).toBe(400);
    expect((await res.json()).reason).toContain('MISSING_FROM');
  });
  it('approving an unknown run → 404; malformed approval → 400', async () => {
    expect((await post('/runs/tr_nope/approve', { action: 'approve' })).status).toBe(404);
    expect((await post('/runs/tr_nope/approve', { action: 'maybe' })).status).toBe(400);
  });
  it('mock mode without sampleId → 400; live mode without a key → 400', async () => {
    expect((await post('/leads/intake', { ...loadSample('BC-01').message })).status).toBe(400);
    const live = await post('/leads/intake', { ...loadSample('BC-01').message, mode: 'live' });
    expect(live.status).toBe(400);
    expect((await live.json()).message).toContain('Live mode is unavailable');
  });
});

describe('browser UI endpoints', () => {
  it('GET / serves the UI page; /api/config, /api/samples and /api/crm work', async () => {
    const html = await (await fetch(base + '/')).text();
    expect(html).toContain('Lead Intake Agent');
    const cfg = await (await fetch(base + '/api/config')).json();
    expect(cfg).toEqual({ liveAvailable: false, models: [] });
    const samples = await (await fetch(base + '/api/samples')).json();
    expect(samples).toHaveLength(12);
    expect(samples[0].message.from).toBeTruthy();
    const crm = await (await fetch(base + '/api/crm')).json();
    expect(crm.counts.brokers).toBe(5);
    expect(Array.isArray(crm.leads)).toBe(true);
  });
  it('POST /api/reset re-seeds the database', async () => {
    const run = await (await post('/leads/intake', { ...loadSample('BC-01').message, sampleId: 'BC-01' })).json();
    await post(`/runs/${run.traceId}/approve`, { action: 'approve', by: 'ui-test' });
    expect((await (await fetch(base + '/api/crm')).json()).counts.leads).toBeGreaterThan(0);
    const after = await (await post('/api/reset', {})).json();
    expect(after.counts.leads).toBe(0);
  });
});

describe('live model selection (no network: fake LLM)', () => {
  it('only models from the allow-list can be selected; unknown model → 400', async () => {
    const { createApiRuntime } = await import('../../src/runtime');
    const rt = createApiRuntime({
      dbPath: ':memory:',
      traceDir: null,
      env: { ANTHROPIC_API_KEY: 'k', OPENAI_API_KEY: 'k', LLM_PROVIDER: 'anthropic' } as NodeJS.ProcessEnv,
    });
    expect(rt.liveModels.map((m) => m.model)).toEqual([
      'claude-haiku-5-5',
      'claude-sonnet-5-5',
      'claude-opus-5-5',
      'gpt-4o-mini',
    ]);
    expect(rt.getLive('anthropic', 'claude-sonnet-5-5')).toBeDefined();
    expect(rt.getLive('anthropic', 'claude-sonnet-5-5')).toBe(rt.getLive('anthropic', 'claude-sonnet-5-5'));
    expect(rt.getLive('anthropic', 'evil-model')).toBeUndefined();
    expect(rt.getLive('openai', 'claude-opus-5-5')).toBeUndefined();
    const none = createApiRuntime({ dbPath: ':memory:', traceDir: null, env: {} as NodeJS.ProcessEnv });
    expect(none.liveModels).toEqual([]);
  });
});
