---
name: add-business-case
description: Step-by-step recipe for adding a business case (BC-NN) to this agent: sample input, expected output, MockLLM fixtures, seed-data check, README row. Use whenever a new scenario, edge case or regression sample is requested.
---
# Add a business case

1. **Pick the id**: next free `BC-NN` in `samples/inputs/`.
2. **Input** `samples/inputs/BC-NN.json`: `{ id, description, message: { from, subject, body, receivedAt: "2026-12-12T09:00:00Z" } }`. A fixed `receivedAt` keeps timeline scoring deterministic.
3. **Expected** `samples/expected/BC-NN.json`: write what the business rules REQUIRE (decision, triage, flags, notFlags, contact/company action, leadStatus, score, listings {min|max}, broker, taskTypes, `db` row deltas, draftLanguage, optional `reasonContains`, `llmCalls`, `extraction`). Never copy numbers from the current output without checking them against the rules in README §4.
4. **Fixtures** `fixtures/llm/BC-NN/`: `extract.json`, `triage.json`, and, if the lead proceeds, `plan.json` and `draftReply.json`. Copy the closest existing case. Drafts use `{{path}}` placeholders resolved from the prompt's `<context>` JSON (`listings.0.title`, `broker.name`, `contactFirstName`, …). Failure simulations: `{"__raw":"text"}` = invalid JSON, `{"__error":"msg"}` = timeout; `<node>.2.json` is used for the second call of that node.
5. **Seed check**: confirm `data/seed/*.json` has what the case needs (e.g. ≥3 listings for a 3-item draft). If you add seed rows, re-run the whole suite: other cases must not change.
6. **Run** `npx vitest run tests/e2e` then `npm test`. `tests/e2e/cases.test.ts` auto-discovers the sample.
7. **Docs**: add the row to README §3 and update test counts; mention in `docs/examples` only if it is a showcase.
If the system disagrees with the rules you wrote, that is a potential bug: investigate before changing the expectation.
