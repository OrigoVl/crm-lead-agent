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
  app = await NestFactory.create(createAppModule({ runtime: rt }), { logger: false });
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
    const res = await post('/leads/intake', { subject: 'x', body: '' });
    expect(res.status).toBe(400);
    expect((await res.json()).reason).toContain('MISSING_FROM');
  });
  it('approving an unknown run → 404; malformed approval → 400', async () => {
    expect((await post('/runs/tr_nope/approve', { action: 'approve' })).status).toBe(404);
    expect((await post('/runs/tr_nope/approve', { action: 'maybe' })).status).toBe(400);
  });
});
