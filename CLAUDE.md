# CRM Lead Intake Agent — project guide for Claude Code

TypeScript + LangGraph.js agent that turns an inbound real-estate enquiry into staged CRM changes, listings, a broker and a **draft** reply. Public test-assignment repo: keep it clean, honest and secret-free.

## Commands
- `npm run typecheck` · `npm run lint` · `npm test` (offline, ~142 tests) · `npm run screenshots` · `npm run screenshots:ui` · `npm run demo` · `npm run eval -- --mock`
- `npm run agent -- samples/inputs/BC-01.json --auto-approve` · `npm run trace -- <traceId>` · `npm run start:api` (browser UI at http://localhost:3000; UI source `src/api/ui.html`)

## Architecture (read README §4 for the diagram)
`src/graph` (state/nodes/wiring) · `src/tools` (8 Zod-typed tools) · `src/domain` (pure logic) · `src/guardrails` · `src/llm` (+ `src/prompts/*.md`) · `src/crm` (SQLite) · `src/observability` · `src/api` (NestJS) · `samples/` · `fixtures/llm/` · `tests/{unit,integration,e2e}`

## Invariants — never break these
1. **LLM decides what, code decides whether.** The LLM never supplies tool arguments; `execute` builds them from state. Tool names must pass `validatePlan`.
2. Write tools only **stage** `CrmChange`s; only `commit` writes, in one transaction. There is **no delete path**; keep the column allowlist in `src/crm/repo.ts`.
3. Invalid input (`validateInbound`) must never reach the LLM.
4. Emails are never sent: drafts only, and a human approves before commit.
5. Untrusted email text is only ever passed inside `<untrusted_email>`; `draftReply` never receives scores or other clients' data.
6. PII (emails/phones) is masked in traces (`src/observability/mask.ts`).
7. Prompts live in `src/prompts/*.md` with a `<!-- version: vX.Y -->` header; bump it on every change.

## Conventions
- Strict TS, Zod at every boundary, no `any` outside tool-registry plumbing. Bundler module resolution (no `.js` import suffixes).
- Every behaviour change ships with a test. New business case = sample + expected + fixtures + e2e (see `/new-case`).
- MockLLM fixtures are hand-authored; real-model quality claims must come from a live `npm run eval` (see README §6); the committed runs are in `docs/evals/` (4 models, one run each; H-01..06 is now a regression set, not held-out).
- NestJS uses explicit `@Inject(...)` tokens (tsx/esbuild emits no decorator metadata).

## Safety rules for this repo
- Never commit `.env`, `data/*.db`, `traces/`, or anything with real emails/tokens. Git identity is the GitHub noreply address; do not put personal emails in commits, docs or logs.
- No force-push or history rewrites without explicit user approval (a hook blocks it).
- The session log `docs/claude-code-session.md` is produced by `scripts/export-claude-log.ts`; always run it with `LOG_REDACT=<words>` and grep the result before committing.

## Project subagents and commands (`.claude/`)
Agents: `test-writer`, `case-author`, `guardrail-auditor`, `prompt-engineer`, `trace-debugger`, `release-checker`, `docs-keeper`.
Skills (`.claude/skills/`): `add-business-case`, `read-agent-trace`, `change-a-prompt`, `pre-release-checklist`, `refresh-screenshots`.
Commands: `/check`, `/new-case`, `/audit`, `/debug-run`, `/release`, `/docs-sync`.
