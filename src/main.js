// Next Action for the web (v2.0.0): the same GTD app as on Android, for iPhone, iPad and any browser.
import * as M from "./model.js";
import { S, init } from "./store.js";
import { start, open, render } from "./ui.js";
import "./screens.js";
import { wireFileInputs } from "./pages.js";
import { initSync } from "./sync.js";

init();
wireFileInputs();
start();

initSync();

// First time with an empty app: one question and one box. Setup can wait.
if (!S.data.onboarded && S.data.items.length === 0 && S.data.projects.length === 0) open({ type: "welcome" });
if (S.loadError) { S.notice = [S.loadError, false]; render(); }

// Bring-forward dates and Today move on at midnight; check when the app comes back to the front.
let lastDay = M.todayStr();
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && M.todayStr() !== lastDay) {
    lastDay = M.todayStr();
    S.data = M.surfaceTickler(S.data);
    render();
  }
});

// Works offline once loaded, and updates itself when a new version is published.
if ("serviceWorker" in navigator && location.protocol === "https:") {
  navigator.serviceWorker.register("sw.js").then((reg) => reg.update().catch(() => {})).catch(() => {});
}
