---
description: Run the pre-release gate (tests, clean clone, privacy scan); push only if I say so
argument-hint: [--push]
---
Use the `release-checker` subagent to run the full gate. $ARGUMENTS
Without `--push` do NOT commit or push: just report PASS/FAIL per check. With `--push`, publish with a normal push only if every check passes. Never force-push.
