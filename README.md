# Next Action (Web, v2.0.0)

The web version of Next Action, a to-do app with an AI helper ("Sage"), based on Getting Things Done. It matches version 2.0.0 of the Android app and works in desktop browsers and on iPhone, iPad and Android.

Open **https://jmcisaac101-ai.github.io/next-action-web/** (in Safari on iPhone/iPad: tap Share, then **Add to Home Screen**).

- **Same data format as Android (v3):** Export a backup on one and Import it on the other, or sign in to sync.
- **Readable source, zero build step:** ES modules under `src/`, served straight from GitHub Pages, with offline use through `sw.js`.
- **Tests:** `node --test tests/*.test.mjs`

What 2.0.0 adds:

- **A simpler start.** New people are asked one question, sort what they typed with a tap each, and see one thing to do.
- **Basic and Advanced**, switched any time in Settings. Basic hides only what isn't in use, and search finds everything in both.
- **Plain words**, with a "Use GTD terminology" switch for people who know Getting Things Done.
- **Projects and next actions.** Sorting spots tasks that are really projects and suggests a next action to keep or type over.
- **Logs for goals and projects**, such as weigh-ins, distances or savings, typed in the capture box or told to Sage.
- **Undo** after sorting, ticking or logging something.

| File | What it does |
| --- | --- |
| `model.js`, `store.js` | The data and its rules, and saving it |
| `sync-core.js`, `sync.js` | Merging and syncing lists between devices |
| `words.js`, `modes.js` | Plain and GTD wording, Basic and Advanced, search |
| `first-step.js`, `logs.js` | Spotting projects, suggesting next actions, and logs |
| `ui.js`, `screens.js`, `pages.js`, `sort.js`, `beginner.js` | What's on screen |
| `ai.js`, `device.js` | Claude, and the browser's voice, files and sharing |
| `mindmap.js`, `workflow.js`, `unstick.js`, `quotes.js` | Mind maps, the workflow map, help for stuck projects, quotes |
