export class AgentError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly retryable = false,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
  }
}
export class ValidationError extends AgentError {
  constructor(code: string, message: string, details?: unknown) {
    super(code, message, false, details);
  }
}
export class ToolError extends AgentError {
  constructor(code: string, message: string, retryable = true, details?: unknown) {
    super(code, message, retryable, details);
  }
}
export class LlmError extends AgentError {
  constructor(code: string, message: string, retryable = true) {
    super(code, message, retryable);
  }
}
export class LlmOutputError extends AgentError {
  constructor(message: string, details?: unknown) {
    super('LLM_INVALID_OUTPUT', message, true, details);
  }
}
export class PolicyViolation extends AgentError {
  constructor(code: string, message: string, details?: unknown) {
    super(code, message, false, details);
  }
}
export class BudgetExceeded extends AgentError {
  constructor(message: string) {
    super('BUDGET_EXCEEDED', message, false);
  }
}
export interface ErrorInfo {
  code: string;
  message: string;
  node?: string;
  retryable: boolean;
}
export function toErrorInfo(e: unknown, node?: string): ErrorInfo {
  if (e instanceof AgentError) return { code: e.code, message: e.message, node, retryable: e.retryable };
  return { code: 'UNEXPECTED', message: e instanceof Error ? e.message : String(e), node, retryable: false };
}
