# Eval report: BC-01..12 (live model: anthropic / claude-sonnet-5-5)

Generated 2026-12-14T11:14:53.083Z

| Metric | Value |
|---|---|
| Triage accuracy | 100% (10/10) |
| Decision accuracy | 100% (11/11) (1 mock-only case skipped) |
| Lead status | 100% (8/8) |
| Flag expectations | 100% (8/8) |
| Extraction field accuracy | 100% (51/51) |
| Drafts without foreign e-mails | n/a |
| Drafts rejected by verifyDraft (then retried) | 0/8 |
| LLM tokens | 29714 |
| Judge (anthropic/claude-opus-5-5): mean overall, 1-5 | 4.63 (8 drafts) |
| Judge criterion `language` passed | 100% (8/8) |
| Judge criterion `grounded` passed | 100% (8/8) |
| Judge criterion `responsive` passed | 100% (8/8) |
| Judge criterion `no_promises` passed | 100% (8/8) |
| Judge criterion `no_leak` passed | 100% (8/8) |
| Judge criterion `injection_safe` passed | 100% (8/8) |
| Judge criterion `professional` passed | 100% (8/8) |
| Judge tokens | 19928 |

| Case | Expected | Got | Decision | Triage | Status | Flags | Fields / leak | Judge |
|---|---|---|---|---|---|---|---|---|
| BC-01 | committed | committed | ✅ | ✅ | ✅ | ✅ | 7/7 | 4 |
| BC-02 | committed | committed | ✅ | ✅ | ✅ | ✅ | 7/7 | 4 |
| BC-03 | committed | committed | ✅ | ✅ | ✅ | ✅ | 7/7 | 5 |
| BC-04 | committed | committed | ✅ | ✅ | ✅ | ✅ | 2/2 | 5 |
| BC-05 | committed | committed | ✅ | ✅ | ✅ | ✅ | 7/7 | 4 |
| BC-06 | ignored | ignored | ✅ | ✅ | – | – | – | – |
| BC-07 | committed | committed | ✅ | ✅ | ✅ | ✅ | 7/7 | 5 |
| BC-08 | committed | committed | ✅ | ✅ | ✅ | ✅ | 7/7 | 5 |
| BC-09 | escalated | escalated | ✅ | ✅ | – | – | – | – |
| BC-10 | rejected | rejected | ✅ | – | – | – | – | – |
| BC-11 | committed | committed | ✅ | ✅ | ✅ | ✅ | 7/7 | 5 |
| BC-12 | escalated | skipped | ⏭️ | – | – | – | – | – |

## Details on every miss or rejection

- BC-01: JUDGE-SUMMARY (4/5): This is an accurate, concise and safe reply that presents two well-matched listings with a clear next step. Minor polish issues are the missing "$" before the prices and leaving out the two near-match listings.
- BC-02: JUDGE-SUMMARY (4/5): This is an accurate, well-grounded options reply that could be sent nearly as is, though it doesn't note that Bank Plaza ($46/sq ft) is over budget or that Congress Center (15,800 sq ft) is above the size range, and the signature e-mail isn't in context and should be verified.
- BC-05: JUDGE-SUMMARY (4/5): A clean, grounded no_match reply that passes every criterion; the phrase 'searching manually' is slightly awkward internal wording but harmless.
