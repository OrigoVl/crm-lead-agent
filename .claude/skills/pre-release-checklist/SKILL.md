---
name: pre-release-checklist
description: Checklist before publishing this public repo (tests, clean clone, README truthfulness, privacy/secret scan of files and git history, safe push rules). Use before any push to GitHub or when asked whether the repo is ready to submit.
---
# Pre-release checklist

- [ ] `npm run typecheck`, `npm run lint`, `npm test` green; quote real counts in README.
- [ ] Clean clone in the scratchpad (not the project dir): `npm install && npm run db:seed && npm run demo && npm test`.
- [ ] README: command table, case table (matches `samples/inputs`), test counts, screenshots exist (`docs/screenshots/*.png`), no unverified claims (no real-model accuracy unless `eval-report.md` is from a live run).
- [ ] Privacy scan of tracked files AND history (`git grep -I <pattern> $(git rev-list --all)`): API keys (`sk-`, `gh*_`, `AIza`), `.env`, personal email addresses, `/Users/<name>` paths. Authors must be the GitHub noreply identity.
- [ ] `docs/claude-code-session.md` regenerated with `LOG_REDACT=<words>` (pass words built without writing them literally in a command, e.g. via `rev`) and grepped.
- [ ] `git status`: no `.env`, `data/*.db`, `traces/`.
- [ ] Stage files explicitly; normal `git push origin main`. NEVER force-push or rewrite history without the user's explicit approval (a hook blocks it); do not change repo visibility.
