import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { createAppModule } from './app.module';

async function bootstrap() {
  const live = !!(process.env.OPENAI_API_KEY || process.env.ANTHROPIC_API_KEY) && process.env.LLM_PROVIDER !== 'mock';
  const app = await NestFactory.create(createAppModule({ live }), { logger: ['error', 'warn'] });
  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  console.log(
    `Lead intake API on http://localhost:${port} (${live ? 'live LLM' : 'mock LLM: pass "sampleId":"BC-01" in the body'})`,
  );
}
bootstrap();
