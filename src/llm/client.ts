export interface LlmRequest {
  node: string;
  system: string;
  user: string;
  traceId: string;
  caseId?: string | null; // used by the mock client only
}
export interface LlmResponse {
  text: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
}
export interface LlmClient {
  complete(req: LlmRequest): Promise<LlmResponse>;
}
