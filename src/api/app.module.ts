import { Module } from '@nestjs/common';
import { createApiRuntime, type ApiRuntime } from '../runtime';
import { REPO, RUNTIME, LeadsController, TRACER } from './leads.controller';

export function createAppModule(opts: { runtime?: ApiRuntime } = {}) {
  const rt = opts.runtime ?? createApiRuntime();
  @Module({
    controllers: [LeadsController],
    providers: [
      { provide: RUNTIME, useValue: rt },
      { provide: TRACER, useValue: rt.tracer },
      { provide: REPO, useValue: rt.repo },
    ],
  })
  class AppModule {}
  return AppModule;
}
