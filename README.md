# Next Action (Web, v1.6.0)

The web version of Next Action — a Getting Things Done app with an AI helper ("Sage") — matching version 1.6.0 of the Android app, for desktop browsers, iPhone, iPad and Android.

Open **https://jmcisaac101-ai.github.io/next-action-web/** (in Safari on iPhone/iPad: tap Share, then **Add to Home Screen**).

- **Same data format as Android (v3):** Export a backup JSON on Android or web and Import it on the other.
- **Readable source, zero build step:** All readable ES module source files live directly under `src/` (`main.js`, `model.js`, `store.js`, `ui.js`, `screens.js`, `pages.js`, `ai.js`, `device.js`, `quotes.js`, `unstick.js`, `workflow.js`, `mindmap.js`), served straight from GitHub Pages with offline PWA caching via `sw.js`.
- **v1.6.0 features included:**
  - Interactive **Mind Maps** (Everything, Project, Area/Goal, Person, or Topic asked from Sage; fold/open branches, pinch/scroll zoom, share or save as PNG).
  - **GTD Workflow Map** poster on page 1 of setup and from the map button at the top of every tab (with live counts and "YOU ARE HERE").
  - **Get unstuck** for projects with no progress for a week (quick starter steps + Sage's project-specific advice).
  - **121 verified quotes** with Back and Next navigation.
  - **Sage upgrades:** create items directly on any list (including Reference), start projects, persistent 30-minute Ask history, adjustable spoken-question silence pause (4.5s default), and voice picker (accent, speed, pitch).
