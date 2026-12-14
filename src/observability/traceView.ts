import type { TraceEvent } from './tracer';

const SKIP = new Set(['ts', 'traceId', 'node', 'event']);
export function renderTrace(events: TraceEvent[]): string {
  if (!events.length) return 'No events.';
  const t0 = Date.parse(events[0]!.ts);
  const rows = events.map((e) => {
    const rest = Object.fromEntries(Object.entries(e).filter(([k]) => !SKIP.has(k)));
    let detail = JSON.stringify(rest);
    if (detail.length > 150) detail = detail.slice(0, 147) + '...';
    const dt = String(Date.parse(e.ts) - t0).padStart(5);
    return `+${dt}ms  ${e.node.padEnd(14)} ${e.event.padEnd(18)} ${detail === '{}' ? '' : detail}`;
  });
  return [`Trace ${events[0]!.traceId}`, ...rows].join('\n');
}
