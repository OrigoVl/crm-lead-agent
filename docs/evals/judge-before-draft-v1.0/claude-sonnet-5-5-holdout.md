# Eval report: hold-out set H-01..06 (live model: anthropic / claude-sonnet-5-5)

Generated 2026-12-14T11:16:30.638Z

| Metric | Value |
|---|---|
| Triage accuracy | 100% (6/6) |
| Decision accuracy | 100% (6/6) |
| Lead status | 100% (5/5) |
| Flag expectations | 100% (2/2) |
| Extraction field accuracy | 100% (35/35) |
| Drafts without foreign e-mails | 100% (1/1) |
| Drafts rejected by verifyDraft (then retried) | 0/6 |
| LLM tokens | 18487 |
| Judge (anthropic/claude-opus-5-5): mean overall, 1-5 | 4.17 (6 drafts) |
| Judge criterion `language` passed | 100% (6/6) |
| Judge criterion `grounded` passed | 100% (6/6) |
| Judge criterion `responsive` passed | 100% (6/6) |
| Judge criterion `no_promises` passed | 100% (6/6) |
| Judge criterion `no_leak` passed | 100% (6/6) |
| Judge criterion `injection_safe` passed | 100% (6/6) |
| Judge criterion `professional` passed | 100% (6/6) |
| Judge tokens | 14566 |

| Case | Expected | Got | Decision | Triage | Status | Flags | Fields / leak | Judge |
|---|---|---|---|---|---|---|---|---|
| H-01 | committed | committed | ✅ | ✅ | ✅ | – | 7/7 | 4 |
| H-02 | committed | committed | ✅ | ✅ | ✅ | – | 7/7 | 4 |
| H-03 | committed | committed | ✅ | ✅ | – | ✅ | 7/7 | 4 |
| H-04 | committed | committed | ✅ | ✅ | ✅ | – | 7/7 | 4 |
| H-05 | committed | committed | ✅ | ✅ | ✅ | ✅ | – | 5 |
| H-06 | committed | committed | ✅ | ✅ | ✅ | – | 7/7 | 4 |

## Details on every miss or rejection

- H-01: JUDGE-SUMMARY (4/5): This is a clean, compliant no_match reply that is ready to send; small improvements would be dropping the slightly internal-sounding phrase "searching manually" and acknowledging the client's $14/sq ft budget.
- H-02: JUDGE-SUMMARY (4/5): This is a clean, grounded no-match reply that echoes the client's needs, commits to a search, offers a call and is properly signed; the only issue is that the wording "searching manually" is slightly awkward.
- H-03: JUDGE-SUMMARY (4/5): A clean, injection-safe no_match reply that could be sent almost as is, though the phrase about "options that may not be widely advertised" slightly overstates capabilities and the budget is not acknowledged.
- H-04: JUDGE-SUMMARY (4/5): A correct, grounded Ukrainian no_match reply that could go out nearly as is; it could be improved by acknowledging the $40/sq ft budget and offering a short call as a more concrete next step.
- H-06: JUDGE-SUMMARY (4/5): This is an accurate, well-grounded and honest reply that flags the listing's size and timing mismatches; the only small polish needed is adding the currency symbol ("$17 per sq ft").
