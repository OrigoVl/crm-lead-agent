---
name: refresh-screenshots
description: Regenerate the README screenshots (terminal and browser UI) in docs/screenshots from real runs of the app. Use after changes to CLI/API output, the summary format, the browser UI, or the demo cases.
---
# Refresh screenshots

`npm run screenshots` (script: `scripts/screenshots.mjs`) runs the real commands in an isolated temp DB/trace dir, captures their output, renders it as a terminal-styled HTML page and screenshots it with headless Google Chrome into `docs/screenshots/*.png`.

- Requires Google Chrome (macOS path built in; override with `CHROME_BIN`).
- Everything shown is real output of the offline (MockLLM) mode. The README must say so.
- After running: open a couple of PNGs to check nothing is cut off, that no home paths or personal emails appear, then reference new files in README §7.
- To add a screen, append an entry to the `SHOTS` list in the script (title, shell commands, optional `maxLines`).

## Browser UI screenshots

`npm run screenshots:ui` (script: `scripts/ui-screenshots.mjs`, files `docs/screenshots/ui-*.png`) starts the API on port 3101 with a temp DB and **no API keys** (offline, reproducible), drives the real page in headless Chrome over the DevTools protocol (select sample, Analyse, Approve/Reject, Reset) and captures page regions.
- Re-run it after any change to `src/api/ui.html`, then look at a few images for cut-off text.
- To add a shot: add `await analyse('BC-xx'); await shot('ui-NN-name', '#c2', '#c3');` in the script (selectors are the section ids in `ui.html`).
- Live-model results are not part of this script (they cost money and are not deterministic); capture those by hand and say so in the README.

