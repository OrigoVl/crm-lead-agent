import { Module } from '@nestjs/common';
import type { Agent } from '../agent';
import type { Tracer } from '../observability/tracer';
import { createRuntime, type RuntimeOpts } from '../runtime';
import { AGENT, LeadsController, TRACER } from './leads.controller';

export function createAppModule(opts: RuntimeOpts & { runtime?: { agent: Agent; tracer: Tracer } } = {}) {
  const rt = opts.runtime ?? createRuntime(opts);
  @Module({
    controllers: [LeadsController],
    providers: [
      { provide: AGENT, useValue: rt.agent },
      { provide: TRACER, useValue: rt.tracer },
    ],
  })
  class AppModule {}
  return AppModule;
}
