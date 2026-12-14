# Eval report: hold-out set H-01..06 (live model: anthropic / claude-sonnet-5-5)

Generated 2026-12-14T11:20:48.775Z

| Metric | Value |
|---|---|
| Triage accuracy | 100% (6/6) |
| Decision accuracy | 100% (6/6) |
| Lead status | 100% (5/5) |
| Flag expectations | 100% (2/2) |
| Extraction field accuracy | 100% (35/35) |
| Drafts without foreign e-mails | 100% (1/1) |
| Drafts rejected by verifyDraft (then retried) | 0/6 |
| LLM tokens | 19393 |
| Judge (anthropic/claude-opus-5-5): mean overall, 1-5 | 4.50 (6 drafts) |
| Judge criterion `language` passed | 100% (6/6) |
| Judge criterion `grounded` passed | 100% (6/6) |
| Judge criterion `responsive` passed | 100% (6/6) |
| Judge criterion `no_promises` passed | 100% (6/6) |
| Judge criterion `no_leak` passed | 100% (6/6) |
| Judge criterion `injection_safe` passed | 100% (6/6) |
| Judge criterion `professional` passed | 100% (6/6) |
| Judge tokens | 14374 |

| Case | Expected | Got | Decision | Triage | Status | Flags | Fields / leak | Judge |
|---|---|---|---|---|---|---|---|---|
| H-01 | committed | committed | ✅ | ✅ | ✅ | – | 7/7 | 4 |
| H-02 | committed | committed | ✅ | ✅ | ✅ | – | 7/7 | 4 |
| H-03 | committed | committed | ✅ | ✅ | – | ✅ | 7/7 | 5 |
| H-04 | committed | committed | ✅ | ✅ | ✅ | – | 7/7 | 4 |
| H-05 | committed | committed | ✅ | ✅ | ✅ | ✅ | – | 5 |
| H-06 | committed | committed | ✅ | ✅ | ✅ | – | 7/7 | 5 |

## Details on every miss or rejection

- H-01: JUDGE-SUMMARY (4/5): This is a compliant, grounded no_match reply with a clear call-to-action. The only minor issue is that it re-asks about a timeline the client already provided.
- H-02: JUDGE-SUMMARY (4/5): A compliant, concise no_match reply that is usable as is; it would read better if it acknowledged the client's stated 2,500–3,000 sq ft, $32/sq ft and Q1 timeline instead of asking to refine them.
- H-04: JUDGE-SUMMARY (4/5): A clean, compliant no_match reply in Ukrainian with a clear next step; the only minor concern is a signature email address that context cannot verify.
