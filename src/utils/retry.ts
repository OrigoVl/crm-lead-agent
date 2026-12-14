import { AgentError } from '../errors';

export interface RetryOptions {
  retries?: number; // extra attempts after the first
  baseMs?: number;
  backoff?: 'exp' | 'fixed';
  shouldRetry?: (e: unknown) => boolean;
  onRetry?: (e: unknown, attempt: number) => void;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function withRetry<T>(fn: (attempt: number) => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const { retries = 2, baseMs = 50, backoff = 'exp' } = opts;
  const shouldRetry = opts.shouldRetry ?? ((e) => !(e instanceof AgentError) || e.retryable);
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn(attempt);
    } catch (e) {
      if (attempt > retries || !shouldRetry(e)) throw e;
      opts.onRetry?.(e, attempt);
      await sleep(backoff === 'exp' ? baseMs * 2 ** (attempt - 1) : baseMs);
    }
  }
}

export async function withTimeout<T>(p: Promise<T>, ms: number, makeError: () => Error): Promise<T> {
  let t: NodeJS.Timeout;
  const timeout = new Promise<never>((_, rej) => (t = setTimeout(() => rej(makeError()), ms)));
  try {
    return await Promise.race([p, timeout]);
  } finally {
    clearTimeout(t!);
  }
}
