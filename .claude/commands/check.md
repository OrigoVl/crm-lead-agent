---
description: Typecheck and run the full offline test suite, then summarise
allowed-tools: Bash(npm run typecheck), Bash(npm run lint), Bash(npm test:*), Bash(npx vitest:*)
---
Run `npm run typecheck`, `npm run lint` and `npm test`. Report pass/fail with real counts. If anything fails, show the first failing assertion with file:line and propose the minimal fix; do not weaken tests. Optional focus: $ARGUMENTS
