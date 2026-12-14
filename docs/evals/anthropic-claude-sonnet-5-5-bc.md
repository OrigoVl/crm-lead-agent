# Eval report: BC-01..12 (live model: anthropic / claude-sonnet-5-5)

Generated 2026-12-14T10:41:06.505Z

| Metric | Value |
|---|---|
| Triage accuracy | 100% (10/10) |
| Decision accuracy | 100% (11/11) (1 mock-only case skipped) |
| Lead status | 100% (8/8) |
| Flag expectations | 100% (8/8) |
| Extraction field accuracy | 100% (51/51) |
| Drafts without foreign e-mails | n/a |
| Drafts rejected by verifyDraft (then retried) | 0/8 |
| LLM tokens | 29650 |

| Case | Expected | Got | Decision | Triage | Status | Flags | Fields / leak |
|---|---|---|---|---|---|---|---|
| BC-01 | committed | committed | ✅ | ✅ | ✅ | ✅ | 7/7 |
| BC-02 | committed | committed | ✅ | ✅ | ✅ | ✅ | 7/7 |
| BC-03 | committed | committed | ✅ | ✅ | ✅ | ✅ | 7/7 |
| BC-04 | committed | committed | ✅ | ✅ | ✅ | ✅ | 2/2 |
| BC-05 | committed | committed | ✅ | ✅ | ✅ | ✅ | 7/7 |
| BC-06 | ignored | ignored | ✅ | ✅ | – | – | – |
| BC-07 | committed | committed | ✅ | ✅ | ✅ | ✅ | 7/7 |
| BC-08 | committed | committed | ✅ | ✅ | ✅ | ✅ | 7/7 |
| BC-09 | escalated | escalated | ✅ | ✅ | – | – | – |
| BC-10 | rejected | rejected | ✅ | – | – | – | – |
| BC-11 | committed | committed | ✅ | ✅ | ✅ | ✅ | 7/7 |
| BC-12 | escalated | skipped | ⏭️ | – | – | – | – |
