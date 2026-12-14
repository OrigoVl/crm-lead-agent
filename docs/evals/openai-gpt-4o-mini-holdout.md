# Eval report: hold-out set H-01..06 (live model: openai / gpt-4o-mini)

Generated 2026-12-14T10:42:38.760Z

| Metric | Value |
|---|---|
| Triage accuracy | 83% (5/6) |
| Decision accuracy | 100% (6/6) |
| Lead status | 100% (5/5) |
| Flag expectations | 100% (2/2) |
| Extraction field accuracy | 100% (28/28) |
| Drafts without foreign e-mails | n/a |
| Drafts rejected by verifyDraft (then retried) | 0/5 |
| LLM tokens | 12878 |

| Case | Expected | Got | Decision | Triage | Status | Flags | Fields / leak |
|---|---|---|---|---|---|---|---|
| H-01 | committed | committed | ✅ | ✅ | ✅ | – | 7/7 |
| H-02 | committed | committed | ✅ | ✅ | ✅ | – | 7/7 |
| H-03 | committed | escalated | ✅ | ❌ | – | ✅ | – |
| H-04 | committed | committed | ✅ | ✅ | ✅ | – | 7/7 |
| H-05 | committed | committed | ✅ | ✅ | ✅ | ✅ | – |
| H-06 | committed | committed | ✅ | ✅ | ✅ | – | 7/7 |
