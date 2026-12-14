# Eval report (live model: openai / gpt-4o-mini)

Generated 2026-12-14T10:09:59.323Z

| Metric | Value |
|---|---|
| Triage accuracy | 100% (10/10) |
| Decision accuracy | 100% (11/11) (1 mock-only case skipped) |
| Extraction field accuracy | 100% (51/51) |
| verifyDraft rejection rate | 0% (0/8) |
| LLM tokens | 16001 |

| Case | Expected | Got | OK | Triage | Fields |
|---|---|---|---|---|---|
| BC-01 | committed | committed | ✅ | relevant | 7/7 |
| BC-02 | committed | committed | ✅ | relevant | 7/7 |
| BC-03 | committed | committed | ✅ | relevant | 7/7 |
| BC-04 | committed | committed | ✅ | relevant | 2/2 |
| BC-05 | committed | committed | ✅ | relevant | 7/7 |
| BC-06 | ignored | ignored | ✅ | spam | – |
| BC-07 | committed | committed | ✅ | relevant | 7/7 |
| BC-08 | committed | committed | ✅ | relevant | 7/7 |
| BC-09 | escalated | escalated | ✅ | out_of_scope | – |
| BC-10 | rejected | rejected | ✅ | – | – |
| BC-11 | committed | committed | ✅ | relevant | 7/7 |
| BC-12 | escalated | skipped | ⏭️ mock-only (simulates an LLM outage) | – | – |
