import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { createApiRuntime } from '../runtime';
import { createAppModule } from './app.module';

async function bootstrap() {
  const runtime = createApiRuntime();
  const app = await NestFactory.create(createAppModule({ runtime }), { logger: ['error', 'warn'] });
  const port = Number(process.env.PORT ?? 3000);
  // bind to localhost only: live mode spends API credits, so never expose it on the network by default
  await app.listen(port, process.env.HOST ?? '127.0.0.1');
  const live = runtime.liveModels.length
    ? `live: ${runtime.liveModels.map((m) => m.model).join(', ')}`
    : 'live: unavailable (no API key)';
  console.log(`Lead intake UI + API on http://localhost:${port}  (mock: always available, ${live})`);
}
bootstrap();
