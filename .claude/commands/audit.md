---
description: Security/guardrail audit of the agent (prompt injection, write safety, PII) via guardrail-auditor
argument-hint: [focus area or changed files]
---
Use the `guardrail-auditor` subagent on the current repo state. Focus: ${ARGUMENTS:-everything changed since the last commit, plus the CLAUDE.md invariants}.
Summarise CONFIRMED findings first with file:line and a fix. For each CONFIRMED finding, ask whether to have `test-writer` add a failing regression test before fixing.
