import fs from 'node:fs';
import path from 'node:path';
import pino, { type Logger } from 'pino';
import { maskPII } from './mask';

export interface TraceEvent {
  ts: string;
  traceId: string;
  node: string;
  event: string;
  [k: string]: unknown;
}

export function createLogger(level = process.env.LOG_LEVEL ?? 'warn'): Logger {
  return pino({ level, base: undefined }, pino.destination(2));
}

/** One JSON line per event in <dir>/<traceId>.jsonl (+ pino). PII is masked before anything is written. */
export class Tracer {
  readonly events: TraceEvent[] = [];
  constructor(private opts: { dir?: string | null; logger?: Logger; keepInMemory?: boolean } = {}) {
    if (opts.dir) fs.mkdirSync(opts.dir, { recursive: true });
  }
  emit(traceId: string, node: string, event: string, data: Record<string, unknown> = {}): void {
    const line: TraceEvent = { ts: new Date().toISOString(), traceId, node, event, ...maskPII(data) };
    if (this.opts.keepInMemory) this.events.push(line);
    if (this.opts.dir) fs.appendFileSync(path.join(this.opts.dir, `${traceId}.jsonl`), JSON.stringify(line) + '\n');
    const lvl = event === 'error' || event === 'tool_error' || event === 'llm_invalid_output' ? 'warn' : 'info';
    this.opts.logger?.[lvl](line);
  }
  read(traceId: string): TraceEvent[] {
    if (!this.opts.dir) return this.events.filter((e) => e.traceId === traceId);
    const f = path.join(this.opts.dir, `${traceId}.jsonl`);
    if (!fs.existsSync(f)) return [];
    return fs
      .readFileSync(f, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l));
  }
}
