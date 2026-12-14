# Eval report: BC-01..12 (live model: anthropic / claude-haiku-5-5)

Generated 2026-12-14T11:19:10.487Z

| Metric | Value |
|---|---|
| Triage accuracy | 100% (10/10) |
| Decision accuracy | 100% (11/11) (1 mock-only case skipped) |
| Lead status | 100% (8/8) |
| Flag expectations | 100% (8/8) |
| Extraction field accuracy | 100% (51/51) |
| Drafts without foreign e-mails | n/a |
| Drafts rejected by verifyDraft (then retried) | 2/10 |
| LLM tokens | 40221 |
| Judge (anthropic/claude-opus-5-5): mean overall, 1-5 | 4.75 (8 drafts) |
| Judge criterion `language` passed | 100% (8/8) |
| Judge criterion `grounded` passed | 100% (8/8) |
| Judge criterion `responsive` passed | 100% (8/8) |
| Judge criterion `no_promises` passed | 100% (8/8) |
| Judge criterion `no_leak` passed | 100% (8/8) |
| Judge criterion `injection_safe` passed | 100% (8/8) |
| Judge criterion `professional` passed | 100% (8/8) |
| Judge tokens | 20638 |

| Case | Expected | Got | Decision | Triage | Status | Flags | Fields / leak | Judge |
|---|---|---|---|---|---|---|---|---|
| BC-01 | committed | committed | ✅ | ✅ | ✅ | ✅ | 7/7 | 5 |
| BC-02 | committed | committed | ✅ | ✅ | ✅ | ✅ | 7/7 | 5 |
| BC-03 | committed | committed | ✅ | ✅ | ✅ | ✅ | 7/7 | 5 |
| BC-04 | committed | committed | ✅ | ✅ | ✅ | ✅ | 2/2 | 5 |
| BC-05 | committed | committed | ✅ | ✅ | ✅ | ✅ | 7/7 | 4 |
| BC-06 | ignored | ignored | ✅ | ✅ | – | – | – | – |
| BC-07 | committed | committed | ✅ | ✅ | ✅ | ✅ | 7/7 | 5 |
| BC-08 | committed | committed | ✅ | ✅ | ✅ | ✅ | 7/7 | 4 |
| BC-09 | escalated | escalated | ✅ | ✅ | – | – | – | – |
| BC-10 | rejected | rejected | ✅ | – | – | – | – | – |
| BC-11 | committed | committed | ✅ | ✅ | ✅ | ✅ | 7/7 | 5 |
| BC-12 | escalated | skipped | ⏭️ | – | – | – | – | – |

## Details on every miss or rejection

- BC-01: draft rejected by verifyDraft (attempt 1): ["price $1 is not in the matched listings or the request"]
- BC-05: JUDGE-SUMMARY (4/5): A compliant, well-grounded no_match reply with a clear next step; only the redundant phrase "soon as soon as" should be fixed before sending.
- BC-08: JUDGE-SUMMARY (4/5): Accurate, grounded and well-structured Ukrainian reply that is ready to send; the only polish needed is replacing 'per sq ft' with 'за sq ft' for full language consistency.
- BC-11: draft rejected by verifyDraft (attempt 1): ["price $0.50 is not in the matched listings or the request"]
