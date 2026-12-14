---
name: read-agent-trace
description: How to read this agent's JSONL traces and find the first point where a run went wrong. Use when a run gave an unexpected decision, flag, score, listing set, or draft, or when asked "why did the agent do X".
---
# Reading a trace

Traces are `traces/<traceId>.jsonl` (one JSON event per line); print with `npm run trace -- <traceId>`. Emails and phone numbers are masked (`j***@acme.com`, `***42`).

Node order: `validateInput → sanitize → extract → triageMessage → planSteps → validatePlan → execute → policyGate → draftReply → verifyDraft → humanApproval → commit → finalize`.

| Event | Meaning | Red flags |
|---|---|---|
| `node_start/node_end` | timing per node | missing `node_end` = exception or interrupt (waiting for approval) |
| `llm_call` | `promptVersion`, model, tokens, latency | `outputAttempt: 2` = first answer was invalid |
| `llm_invalid_output` | Zod/JSON failure (shows the error) | two in a row → `escalated LLM_INVALID_OUTPUT` |
| `llm_retry` / `tool_error` | transport/tool retry | `willRetry:false` = gave up |
| `injection_detected` | heuristic matches | check `matches` |
| `plan_validation` | `ok`, `errors`, `steps` | `ok:false` twice → fallback plan (`plan_fallback_used`) |
| `tool_call` | tool, args, result summary, latency, attempt | check `match` (existing / possible_duplicate / new), `relaxed`, scores |
| `decision` (policyGate) | approval reasons, flags | |
| `draft_verification` | `ok`, `violations` | invented price, promise words, foreign emails |
| `approval`, `committed`, `final` | outcome, tokens, steps | |

Find the FIRST deviating event, then reproduce the pure function (`scoreLead`, `findContactCandidates`, `searchListings`, `assignBroker`, `verifyDraft`) with `npx tsx -e` using values from the trace. For a fresh offline run: `npm run db:seed && npm run agent -- samples/inputs/BC-01.json --auto-approve`.
