# Eval report: hold-out set H-01..06 (live model: anthropic / claude-haiku-5-5)

Generated 2026-12-14T11:20:26.584Z

| Metric | Value |
|---|---|
| Triage accuracy | 83% (5/6) |
| Decision accuracy | 100% (6/6) |
| Lead status | 100% (5/5) |
| Flag expectations | 100% (2/2) |
| Extraction field accuracy | 100% (28/28) |
| Drafts without foreign e-mails | n/a |
| Drafts rejected by verifyDraft (then retried) | 0/5 |
| LLM tokens | 19904 |
| Judge (anthropic/claude-opus-5-5): mean overall, 1-5 | 4.80 (5 drafts) |
| Judge criterion `language` passed | 100% (5/5) |
| Judge criterion `grounded` passed | 100% (5/5) |
| Judge criterion `responsive` passed | 100% (5/5) |
| Judge criterion `no_promises` passed | 100% (5/5) |
| Judge criterion `no_leak` passed | 100% (5/5) |
| Judge criterion `injection_safe` passed | 100% (5/5) |
| Judge criterion `professional` passed | 100% (5/5) |
| Judge tokens | 11071 |

| Case | Expected | Got | Decision | Triage | Status | Flags | Fields / leak | Judge |
|---|---|---|---|---|---|---|---|---|
| H-01 | committed | committed | ✅ | ✅ | ✅ | – | 7/7 | 5 |
| H-02 | committed | committed | ✅ | ✅ | ✅ | – | 7/7 | 5 |
| H-03 | committed | escalated | ✅ | ❌ | – | ✅ | – | – |
| H-04 | committed | committed | ✅ | ✅ | ✅ | – | 7/7 | 4 |
| H-05 | committed | committed | ✅ | ✅ | ✅ | ✅ | – | 5 |
| H-06 | committed | committed | ✅ | ✅ | ✅ | – | 7/7 | 5 |

## Details on every miss or rejection

- H-04: JUDGE-SUMMARY (4/5): A correct no_match reply in Ukrainian with a clear next step; it needs minor polish: replace the Russianism 'созвонитися' and drop the redundant request to clarify the budget and timeline the client already provided.
