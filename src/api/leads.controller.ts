import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpException,
  Inject,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Agent } from '../agent';
import type { CrmRepo } from '../crm/repo';
import type { Tracer } from '../observability/tracer';
import type { ApiRuntime } from '../runtime';
import { ApprovalDecisionSchema } from '../schemas';

export const RUNTIME = 'RUNTIME';
export const TRACER = 'TRACER';
export const REPO = 'REPO';

const UI_HTML = fs.readFileSync(new URL('./ui.html', import.meta.url), 'utf8');
const SAMPLES_DIR = fileURLToPath(new URL('../../samples/inputs/', import.meta.url));

@Controller()
export class LeadsController {
  constructor(
    @Inject(RUNTIME) private readonly rt: ApiRuntime,
    @Inject(TRACER) private readonly tracer: Tracer,
    @Inject(REPO) private readonly repo: CrmRepo,
  ) {}

  // ---------- browser UI ----------
  @Get()
  @Header('content-type', 'text/html; charset=utf-8')
  ui() {
    return UI_HTML;
  }

  @Get('api/config')
  config() {
    return { liveAvailable: this.rt.liveModels.length > 0, models: this.rt.liveModels };
  }

  @Get('api/samples')
  samples() {
    return fs
      .readdirSync(SAMPLES_DIR)
      .filter((f) => f.endsWith('.json'))
      .sort()
      .map((f) => JSON.parse(fs.readFileSync(SAMPLES_DIR + f, 'utf8')));
  }

  @Get('api/crm')
  crm() {
    return this.repo.snapshot();
  }

  /** Re-seeds the demo database so manual testing is repeatable. */
  @Post('api/reset')
  reset() {
    this.repo.seed();
    return this.repo.snapshot();
  }

  // ---------- agent API ----------
  /**
   * Runs the agent until it needs human approval (or finishes).
   * `mode`: "mock" (default, needs `sampleId`) or "live" (optional `provider` + `model`, from GET /api/config).
   */
  @Post('leads/intake')
  async intake(@Body() body: Record<string, unknown>) {
    const { sampleId, mode, provider, model, ...message } = body ?? {};
    let agent: Agent;
    let used: string | null = null;
    if (mode === 'live') {
      if (!this.rt.liveModels.length)
        throw new BadRequestException('Live mode is unavailable: no API key configured on the server');
      const live = this.rt.getLive(
        typeof provider === 'string' ? provider : undefined,
        typeof model === 'string' ? model : undefined,
      );
      if (!live)
        throw new BadRequestException('Unknown or unavailable model. See GET /api/config for the allowed list');
      agent = live;
      used = typeof model === 'string' ? model : this.rt.liveModels[0]!.model;
    } else {
      if (typeof sampleId !== 'string' || !sampleId)
        throw new BadRequestException('Mock mode needs "sampleId" (e.g. BC-01)');
      agent = this.rt.mock;
    }
    const out = await agent.run(message, { caseId: typeof sampleId === 'string' ? sampleId : undefined });
    if (out.result.decision === 'rejected') throw new HttpException({ ...out.result, summary: out.summary }, 400);
    return { ...out.result, summary: out.summary, mode: mode === 'live' ? 'live' : 'mock', model: used };
  }

  @Post('runs/:id/approve')
  async approve(@Param('id') id: string, @Body() body: unknown) {
    const parsed = ApprovalDecisionSchema.safeParse(body);
    if (!parsed.success) throw new HttpException({ error: 'INVALID_APPROVAL', issues: parsed.error.issues }, 400);
    for (const a of this.rt.allAgents()) {
      if (await a.isWaiting(id)) {
        const out = await a.resume(id, parsed.data);
        return { ...out.result, summary: out.summary };
      }
    }
    throw new NotFoundException(`Run ${id} is not waiting for approval`);
  }

  @Get('runs/:id/trace')
  trace(@Param('id') id: string) {
    const events = this.tracer.read(id);
    if (!events.length) throw new NotFoundException(`No trace ${id}`);
    return events;
  }
}
