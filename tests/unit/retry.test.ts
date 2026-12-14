import { describe, expect, it, vi } from 'vitest';
import { LlmError, ValidationError } from '../../src/errors';
import { withRetry, withTimeout } from '../../src/utils/retry';

describe('withRetry', () => {
  it('succeeds on the second attempt', async () => {
    const fn = vi.fn().mockRejectedValueOnce(new LlmError('X', 'boom')).mockResolvedValueOnce('ok');
    expect(await withRetry(fn, { baseMs: 1 })).toBe('ok');
    expect(fn).toHaveBeenCalledTimes(2);
  });
  it('gives up after retries are exhausted (1 + 2 attempts)', async () => {
    const fn = vi.fn().mockRejectedValue(new LlmError('X', 'always'));
    await expect(withRetry(fn, { retries: 2, baseMs: 1 })).rejects.toThrow('always');
    expect(fn).toHaveBeenCalledTimes(3);
  });
  it('does not retry non-retryable errors', async () => {
    const fn = vi.fn().mockRejectedValue(new ValidationError('BAD', 'nope'));
    await expect(withRetry(fn, { baseMs: 1 })).rejects.toThrow('nope');
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it('withTimeout rejects slow work', async () => {
    await expect(withTimeout(new Promise((r) => setTimeout(r, 200)), 10, () => new Error('slow'))).rejects.toThrow(
      'slow',
    );
  });
});
