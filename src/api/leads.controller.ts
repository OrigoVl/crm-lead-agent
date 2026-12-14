import { Body, Controller, Get, HttpException, Inject, NotFoundException, Param, Post } from '@nestjs/common';
import type { Agent } from '../agent';
import type { Tracer } from '../observability/tracer';
import { ApprovalDecisionSchema } from '../schemas';

export const AGENT = 'AGENT';
export const TRACER = 'TRACER';

@Controller()
export class LeadsController {
  constructor(
    @Inject(AGENT) private readonly agent: Agent,
    @Inject(TRACER) private readonly tracer: Tracer,
  ) {}

  /** Runs the agent until it needs human approval (or finishes). `sampleId` is only used by the offline mock LLM. */
  @Post('leads/intake')
  async intake(@Body() body: Record<string, unknown>) {
    const { sampleId, ...message } = body ?? {};
    const out = await this.agent.run(message, { caseId: typeof sampleId === 'string' ? sampleId : undefined });
    if (out.result.decision === 'rejected') throw new HttpException({ ...out.result, summary: out.summary }, 400);
    return { ...out.result, summary: out.summary };
  }

  @Post('runs/:id/approve')
  async approve(@Param('id') id: string, @Body() body: unknown) {
    const parsed = ApprovalDecisionSchema.safeParse(body);
    if (!parsed.success) throw new HttpException({ error: 'INVALID_APPROVAL', issues: parsed.error.issues }, 400);
    if (!(await this.agent.isWaiting(id))) throw new NotFoundException(`Run ${id} is not waiting for approval`);
    const out = await this.agent.resume(id, parsed.data);
    return { ...out.result, summary: out.summary };
  }

  @Get('runs/:id/trace')
  trace(@Param('id') id: string) {
    const events = this.tracer.read(id);
    if (!events.length) throw new NotFoundException(`No trace ${id}`);
    return events;
  }
}
