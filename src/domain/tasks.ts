import type { CrmChange } from '../schemas';
import { newId } from '../utils/ids';

export type TaskType =
  'follow_up' | 'follow_up_missing_info' | 'manual_listing_search' | 'review_possible_duplicate' | 'call_within_1h';
export function makeTaskChange(p: {
  leadId: string;
  brokerId: string | null;
  type: TaskType;
  priority: 'normal' | 'high';
  note: string;
  dueInHours: number;
  now: Date;
}): CrmChange {
  return {
    op: 'create',
    entity: 'task',
    id: newId('t'),
    data: {
      lead_id: p.leadId,
      broker_id: p.brokerId,
      type: p.type,
      priority: p.priority,
      due_at: new Date(p.now.getTime() + p.dueInHours * 3_600_000).toISOString(),
      note: p.note,
    },
  };
}
