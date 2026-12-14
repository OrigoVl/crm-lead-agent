import { randomUUID } from 'node:crypto';
export const newId = (prefix: string) => `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 8)}`;
export const newTraceId = () => `tr_${randomUUID().replace(/-/g, '').slice(0, 6)}`;
