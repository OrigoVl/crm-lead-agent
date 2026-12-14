import { LlmError } from '../errors';
import type { LlmClient, LlmRequest, LlmResponse } from './client';

async function post(url: string, headers: Record<string, string>, body: unknown, timeoutMs: number): Promise<any> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    throw new LlmError('LLM_TRANSPORT', `request failed: ${(e as Error).message}`, true);
  }
  if (!res.ok) {
    const retryable = res.status === 429 || res.status >= 500;
    throw new LlmError(`LLM_HTTP_${res.status}`, `HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`, retryable);
  }
  return res.json();
}

export class OpenAiClient implements LlmClient {
  constructor(
    private apiKey: string,
    private model = 'gpt-4o-mini',
    private timeoutMs = 20_000,
  ) {}
  async complete(req: LlmRequest): Promise<LlmResponse> {
    const j = await post(
      'https://api.openai.com/v1/chat/completions',
      { authorization: `Bearer ${this.apiKey}` },
      {
        model: this.model,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: req.system },
          { role: 'user', content: req.user },
        ],
      },
      this.timeoutMs,
    );
    return {
      text: j.choices?.[0]?.message?.content ?? '',
      model: this.model,
      inputTokens: j.usage?.prompt_tokens ?? 0,
      outputTokens: j.usage?.completion_tokens ?? 0,
    };
  }
}

export class AnthropicClient implements LlmClient {
  constructor(
    private apiKey: string,
    private model = 'claude-haiku-5-5',
    private timeoutMs = 20_000,
  ) {}
  async complete(req: LlmRequest): Promise<LlmResponse> {
    const j = await post(
      'https://api.anthropic.com/v1/messages',
      { 'x-api-key': this.apiKey, 'anthropic-version': '2023-06-01' },
      { model: this.model, max_tokens: 1500, system: req.system, messages: [{ role: 'user', content: req.user }] },
      this.timeoutMs,
    );
    const text = (j.content ?? [])
      .filter((b: any) => b.type === 'text')
      .map((b: any) => b.text)
      .join('');
    return {
      text,
      model: this.model,
      inputTokens: j.usage?.input_tokens ?? 0,
      outputTokens: j.usage?.output_tokens ?? 0,
    };
  }
}
