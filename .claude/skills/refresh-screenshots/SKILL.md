---
name: refresh-screenshots
description: Regenerate the README screenshots in docs/screenshots from real runs of the app. Use after changes to CLI/API output, the summary format, or the demo cases.
---
# Refresh screenshots

`npm run screenshots` (script: `scripts/screenshots.mjs`) runs the real commands in an isolated temp DB/trace dir, captures their output, renders it as a terminal-styled HTML page and screenshots it with headless Google Chrome into `docs/screenshots/*.png`.

- Requires Google Chrome (macOS path built in; override with `CHROME_BIN`).
- Everything shown is real output of the offline (MockLLM) mode. The README must say so.
- After running: open a couple of PNGs to check nothing is cut off, that no home paths or personal emails appear, then reference new files in README §7.
- To add a screen, append an entry to the `SHOTS` list in the script (title, shell commands, optional `maxLines`).
