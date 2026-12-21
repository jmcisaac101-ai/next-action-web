// Core of the screen: navigation (with tab back-history), rendering, events and shared pieces.
import * as M from "./model.js";
import { S, subscribe, changed } from "./store.js";
import * as R from "./store.js";
import { Dictation, speaker, onVoicesChanged } from "./device.js";
import { quoteState, stepQuote } from "./quotes.js";
import { WORKFLOW_SVG } from "./workflow.js";
import { looksSensitive } from "./ai.js";

export const U = {
  tab: "OVERVIEW",
  tabHistory: [],
  stack: [],
  /** Per-tab state, like the Now filters. */
  tabs: { OVERVIEW: { group: "list" }, INBOX: {}, NOW: {}, PROJECTS: {}, PEOPLE: {}, MORE: {} },
  /** The capture dialog's state while it's open. */
  capture: null,
};

export const TABS = [
  ["OVERVIEW", "Overview", "☰", "#00897B"], ["INBOX", "Inbox", "✉", M.KIND_COLOR.REVIEW], ["NOW", "Now", "▶", M.KIND_COLOR.NEXT],
  ["PROJECTS", "Projects", "🔧", M.PROJECT_COLOR], ["PEOPLE", "People", "👤", "#EF6C00"], ["MORE", "More", "⋯", "#6D4C41"],
];

export const cur = () => U.stack[U.stack.length - 1] ?? U.tabs[U.tab];

// ---------- dictation shared by the page on screen ----------

let dictation = null;
export function listen(onPhrase, st = cur(), { onSpeech = null } = {}) {
  stopListening();
  st.listening = true; st.partial = ""; st.error = null;
  dictation = new Dictation({
    onPhrase: (p) => { onPhrase(p); render(); },
    onPartial: (p) => { st.partial = p; onSpeech?.(); renderPartial(st); },
    onSpeech: () => { onSpeech?.(); },
    onStopped: (e) => { st.listening = false; st.partial = ""; if (e) st.error = e; render(); },
  });
  dictation.start();
  render();
}
export function stopListening() { if (dictation) { const d = dictation; dictation = null; d.stop(); } }
function renderPartial(st) {
  const el = document.querySelector("[data-partial]");
  if (el) el.textContent = st.partial ?? "";
}

// ---------- navigation (with browser/phone Back support across pages and tabs) ----------

const PAGE_INIT = {};
export const pageInit = (type, f) => { PAGE_INIT[type] = f; };

let suppressHistoryPush = false;
function pushBrowserStep() {
  if (!suppressHistoryPush) {
    try { history.pushState({ na: true }, ""); } catch {}
  }
}

export function open(page) {
  stopListening(); speaker.stop();
  PAGE_INIT[page.type]?.(page);
  U.stack = [...U.stack, page];
  pushBrowserStep();
  scrollTopNext = true;
  render();
}

export function back() {
  stopListening(); speaker.stop();
  if (U.stack.length) {
    U.stack = U.stack.slice(0, -1);
    scrollTopNext = true;
    render();
    return true;
  }
  if (U.tabHistory.length || U.tab !== "OVERVIEW") {
    if (U.tabHistory.length) {
      U.tab = U.tabHistory[U.tabHistory.length - 1];
      U.tabHistory = U.tabHistory.slice(0, -1);
    } else {
      U.tab = "OVERVIEW";
    }
    scrollTopNext = true;
    render();
    return true;
  }
  return false;
}

export function toTop() { scrollTopNext = true; }

export function goTab(tab) {
  stopListening(); speaker.stop();
  U.stack = [];
  if (tab && tab !== U.tab) {
    U.tabHistory = [...U.tabHistory, U.tab].slice(-20);
    U.tab = tab;
    if (tab === "NOW") S.nowOpens++;
    pushBrowserStep();
  }
  scrollTopNext = true;
  render();
}

export function home(tab) {
  stopListening(); speaker.stop();
  U.stack = [];
  if (tab) {
    if (tab !== U.tab) U.tabHistory = [...U.tabHistory, U.tab].slice(-20);
    U.tab = tab;
    if (tab === "NOW") S.nowOpens++;
  }
  scrollTopNext = true;
  render();
}

// ---------- helpers for building HTML ----------

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const attr = (o) => Object.entries(o).filter(([, v]) => v != null && v !== false).map(([k, v]) => (v === true ? k : `${k}="${esc(v)}"`)).join(" ");

export const tag = (text, color) => `<span class="tag" style="--c:${color}">${esc(text)}</span>`;
export const dot = (color, icon) => `<span class="dot" style="--c:${color}">${icon}</span>`;
export const note = (text, cls = "") => `<p class="note ${cls}">${esc(text)}</p>`;
export const err = (text) => (text ? `<p class="error">${esc(text)}</p>` : "");

export function header(text, color, icon, count = null, act = null) {
  const a = act ? `data-act="${act[0]}" ${act[1] ?? ""}` : "";
  return `<div class="chead ${act ? "tap" : ""}" style="--c:${color}" ${a}><span class="bar"></span><span class="ic">${icon}</span><span class="t">${esc(text)}</span>${count != null ? `<span class="n">${count}</span>` : ""}</div>`;
}

export function btn(label, act, extra = {}, cls = "text") {
  return `<button class="btn ${cls}" ${attr({ "data-act": act, ...extra })}>${esc(label)}</button>`;
}

export function chips(key, options, selected, allowNone = true, multi = false) {
  return `<div class="chips">` + options.map(([v, label]) => {
    const on = multi ? selected.includes(v) : selected === v;
    return `<button class="chip ${on ? "on" : ""}" ${attr({ "data-act": multi ? "toggle" : "pick", "data-key": key, "data-val": v, "data-none": allowNone ? "1" : null })}>${esc(label)}</button>`;
  }).join("") + `</div>`;
}

export function field(label, key, value, { rows = 1, hint = null, type = "text", placeholder = "", inputmode = null } = {}) {
  const input = rows > 1
    ? `<textarea data-bind="${key}" rows="${rows}" placeholder="${esc(placeholder)}">${esc(value)}</textarea>`
    : `<input ${attr({ type, "data-bind": key, value: value ?? "", placeholder, inputmode, autocomplete: type === "password" ? "off" : null })}>`;
  return `<label class="field"><span>${esc(label)}</span>${input}${hint ? `<small>${esc(hint)}</small>` : ""}</label>`;
}

export function toggle(label, key, on) {
  return `<label class="switch"><span>${esc(label)}</span><input type="checkbox" data-bind="${key}" ${on ? "checked" : ""}><i></i></label>`;
}

export function card(inner, color = null, cls = "") {
  return `<div class="card ${cls}" ${color ? `style="--c:${color}"` : ""}>${inner}</div>`;
}

export function itemRow(item, { check = false, todayButton = false, act = "edit" } = {}) {
  const d = S.data;
  const today = M.todayStr();
  const project = M.projectFor(d, item);
  const tags = [];
  if (item.context) tags.push(tag("@" + item.context, M.KIND_COLOR.NEXT));
  if (item.person) tags.push(tag(item.person, M.KIND_COLOR.WAITING));
  if (project) tags.push(tag(project.title, M.PROJECT_COLOR));
  if (item.date) tags.push(tag(item.date, item.date < today && item.kind !== "DONE" ? "#d32f2f" : M.KIND_COLOR.CALENDAR));
  if (item.minutes != null) tags.push(tag(item.minutes + " min", "#666"));
  if (item.energy === "low") tags.push(tag("low energy", M.KIND_COLOR.SOMEDAY));
  if (item.whenWhere) tags.push(tag(item.whenWhere, M.KIND_COLOR.CALENDAR));
  const lead = check
    ? `<button class="check ${item.kind === "DONE" ? "on" : ""}" style="--c:${M.KIND_COLOR[item.kind]}" data-act="check" data-id="${item.id}" aria-label="Done"></button>`
    : dot(M.KIND_COLOR[item.kind], M.KIND_ICON[item.kind]);
  const picked = M.isToday(item);
  const todayBtn = todayButton && item.kind === "NEXT" ? btn(picked ? "Not today" : "☆ Today", "today", { "data-id": item.id }, "text small") : "";
  return `<div class="row">${lead}<div class="body tap" data-act="${act}" data-id="${item.id}"><div class="title ${item.kind === "DONE" ? "struck" : ""}">${esc(item.title)}</div>${tags.length ? `<div class="tags">${tags.join("")}</div>` : ""}</div>${todayBtn}</div>`;
}

/** Quote card with Back and Next, walking through a shuffled order of all 120 quotes without repeating. */
export function quoteCard(spot, force = false) {
  if (!force && !M.on(S.data, "quotes")) return "";
  const { quote, pos } = quoteState(spot);
  return `<div class="quote">
    <p>“${esc(quote.text)}”</p>
    <small>— ${esc(quote.who)}</small>
    <div class="qnav">
      ${btn("‹ Back", "quotePrev", { "data-spot": spot, disabled: pos <= 0 }, "text small")}
      <span class="grow"></span>
      ${btn("Next ›", "quoteNext", { "data-spot": spot }, "text small")}
    </div>
  </div>`;
}

export const noKey = (what = "get AI suggestions") => note(`Add your Claude API key in More > Settings to ${what}.`);

// ---------- actions ----------

export const ACTIONS = {
  back: () => { back(); },
  tab: (el) => goTab(el.dataset.tab),
  workflow: () => open({ type: "workflow", from: U.tab }),
  wfGo: (el) => {
    const k = el.dataset.to;
    if (k === "inbox") home("INBOX");
    else if (k === "now") home("NOW");
    else if (k === "projects") home("PROJECTS");
    else open({ type: "section", name: k });
  },
  quotePrev: (el) => stepQuote(+el.dataset.spot, -1),
  quoteNext: (el) => stepQuote(+el.dataset.spot, 1),
  pick: (el) => {
    const st = cur(); const k = el.dataset.key, v = el.dataset.val;
    st[k] = st[k] === v && el.dataset.none ? null : v;
  },
  toggle: (el) => {
    const st = cur(); const k = el.dataset.key, v = el.dataset.val;
    const list = st[k] ?? [];
    st[k] = list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
  },
  edit: (el) => open({ type: "edit", id: el.dataset.id }),
  clarify: (el) => open({ type: "clarify", id: el.dataset.id }),
  project: (el) => open({ type: "project", id: el.dataset.id }),
  section: (el) => open({ type: "section", name: el.dataset.name }),
  page: (el) => open({ type: el.dataset.page }),
  check: (el) => {
    const item = S.data.items.find((i) => i.id === el.dataset.id);
    if (item) R.complete(item, item.kind !== "DONE");
  },
  today: (el) => { const item = S.data.items.find((i) => i.id === el.dataset.id); if (item) R.setToday(item, !M.isToday(item)); },
  capture: () => {
    U.capture = { ctext: S.data.drafts.quick ?? "" };
    pushBrowserStep();
    render();
    setTimeout(() => document.querySelector(".dialog textarea")?.focus(), 50);
  },
  ask: () => open({ type: "ask" }),
  stopListening: () => stopListening(),
};

export const actions = (o) => Object.assign(ACTIONS, o);

// ---------- rendering ----------

let renderFns = { tabs: {}, pages: {}, titles: {}, colors: {} };
let afterRenderFns = [];
export const onAfterRender = (fn) => afterRenderFns.push(fn);
export const register = (o) => {
  Object.assign(renderFns.tabs, o.tabs ?? {}); Object.assign(renderFns.pages, o.pages ?? {});
  Object.assign(renderFns.titles, o.titles ?? {}); Object.assign(renderFns.colors, o.colors ?? {});
};

let scrollTopNext = false;
let celebrateTimer = null;

function title(page) {
  const d = S.data;
  if (!page) {
    if (U.tab === "INBOX") { const n = M.inbox(d).length + M.toReview(d).length; return n ? `Inbox: ${n} to zero` : "Inbox"; }
    return TABS.find((t) => t[0] === U.tab)[1];
  }
  const t = renderFns.titles[page.type];
  return typeof t === "function" ? t(page) : t ?? "";
}

function accent(page) {
  if (!page) return TABS.find((t) => t[0] === U.tab)[3];
  const c = renderFns.colors[page.type];
  return (typeof c === "function" ? c(page) : c) ?? TABS.find((t) => t[0] === U.tab)[3];
}

export function render() {
  const app = document.getElementById("app");
  const page = U.stack[U.stack.length - 1] ?? null;
  const a = document.activeElement;
  const focusKey = a?.dataset?.bind;
  const sel = focusKey && "selectionStart" in a ? [a.selectionStart, a.selectionEnd] : null;
  const main = document.querySelector("main");
  const oldScroll = main ? main.scrollTop : 0;

  let body;
  try {
    body = page ? renderFns.pages[page.type]?.(page) ?? "" : renderFns.tabs[U.tab]?.(U.tabs[U.tab]) ?? "";
  } catch (e) {
    console.error(e);
    body = `<div class="pad">${err("Something went wrong showing this page. " + e.message)}${btn("Go back", "back", {}, "filled")}</div>`;
  }
  if (body === null) { back(); return; }
  const color = accent(page);
  const d = S.data;
  const waiting = M.inbox(d).length + M.toReview(d).length;
  const noChrome = page?.type === "setup";

  app.style.setProperty("--accent", color);
  app.innerHTML = `
    <header>
      ${page ? `<button class="icon" data-act="back" aria-label="Back">‹</button>` : `<span class="w"></span>`}
      <h1>${esc(title(page))}</h1>
      ${!page ? `<button class="icon wf" data-act="workflow" title="How GTD works" aria-label="How GTD works">${WORKFLOW_SVG}</button>` : ""}
      ${!noChrome && page?.type !== "ask" ? `<button class="icon ask" data-act="ask" title="Ask ${esc(d.assistantName)}" aria-label="Ask ${esc(d.assistantName)}">☺</button>` : ""}
      ${!noChrome && page?.type !== "mindmap" ? `<button class="icon cap" data-act="capture" title="Capture" aria-label="Capture">✎</button>` : ""}
    </header>
    <main class="${page ? "page-" + page.type : "tab-" + U.tab.toLowerCase()}">${body}</main>
    ${!page ? `<nav>${TABS.map(([k, label, icon, c]) => `<button class="${U.tab === k ? "on" : ""}" style="--c:${c}" data-act="tab" data-tab="${k}"><span class="ni">${icon}${k === "INBOX" && waiting ? `<b>${waiting}</b>` : ""}</span><span>${label}</span></button>`).join("")}</nav>` : ""}
    ${!page || page.type === "section" ? `<button class="fab ${page ? "nonav" : ""}" data-act="capture" aria-label="Capture">✎</button>` : ""}
    ${backgroundBanner(!page, page?.type === "ask" || page?.type === "assist" || page?.type === "mindmap")}
    ${S.celebrate ? `<div class="celebrate" data-act="dismissCelebrate">${esc(S.celebrate)}</div>` : ""}
    ${U.capture ? captureDialog() : ""}
  `;

  const newMain = document.querySelector("main");
  if (scrollTopNext) { newMain.scrollTop = 0; scrollTopNext = false; } else newMain.scrollTop = oldScroll;
  if (focusKey) {
    const el = document.querySelector(`[data-bind="${CSS.escape(focusKey)}"]`);
    if (el) { el.focus({ preventScroll: true }); if (sel) try { el.setSelectionRange(sel[0], sel[1]); } catch {} }
  }
  if (S.celebrate && !celebrateTimer) celebrateTimer = setTimeout(() => { S.celebrate = null; celebrateTimer = null; render(); }, 4000);
  document.querySelectorAll("[data-autoscroll]").forEach((el) => { el.scrollIntoView({ block: "end" }); el.removeAttribute("data-autoscroll"); });
  afterRenderFns.forEach((fn) => fn());
}

let noticeTimer = null;
function backgroundBanner(withNav, top) {
  if (!S.working.length && !S.notice) return "";
  const cls = top ? "banner top" : withNav ? "banner" : "banner nonav";
  if (S.notice?.[1] && !S.working.length && !noticeTimer) noticeTimer = setTimeout(() => { noticeTimer = null; S.notice = null; render(); }, 8000);
  if (S.working.length) {
    return `<div class="${cls}" style="--c:${M.KIND_COLOR.REVIEW}"><b>${esc(S.working.join(", "))}...</b><small>Keep going; this finishes in the background.</small><div class="progress"><i></i></div></div>`;
  }
  const [msg, ok] = S.notice;
  return `<div class="${cls}" style="--c:${ok ? M.KIND_COLOR.DONE : "#c62828"}"><b>${esc(msg)}</b><div class="rowb">${ok ? btn("Open Inbox", "noticeInbox", {}, "text light") : ""}${btn("OK", "noticeOk", {}, "text light")}</div></div>`;
}

ACTIONS.noticeInbox = () => { S.notice = null; home("INBOX"); };
ACTIONS.noticeOk = () => { S.notice = null; };
ACTIONS.dismissCelebrate = () => { S.celebrate = null; clearTimeout(celebrateTimer); celebrateTimer = null; };

// ---------- capture dialog (with draft saving & >25-word AI split offer) ----------

let quickDraftTimer = null;
function saveQuickDraft(text) {
  clearTimeout(quickDraftTimer);
  quickDraftTimer = setTimeout(() => R.setDraft("quick", text), 400);
}

function captureAllText(c) {
  return [c.ctext, c.partial].filter((x) => x && x.trim()).join(" ").trim();
}

function captureDialog() {
  const c = U.capture;
  const name = S.data.assistantName;
  const all = captureAllText(c);
  const long = all.split(/\s+/).filter(Boolean).length > 25;
  const sens = looksSensitive(c.ctext, c.partial)
    ? `<p class="sensitive">This looks like a password or an account number. It's kept on this device and hidden before anything is sent to the AI, but a password manager is a safer home for it.</p>` : "";
  return `<div class="scrim" data-act="captureClose"></div>
  <div class="dialog" role="dialog">
    <h2>Capture</h2>
    <label class="field"><span>What's on your mind?</span><textarea class="cap-box" data-bind="ctext" data-scope="capture" rows="4">${esc(c.ctext)}</textarea>
    <small>One thing per line. Each line becomes its own inbox item.</small></label>
    ${c.listening ? `<p class="listening">Listening... <span data-partial>${esc(c.partial ?? "")}</span></p>` : ""}
    ${sens}
    ${err(c.error)}
    ${long && S.apiKey ? `<p class="small" style="color:${M.KIND_COLOR.REVIEW}">Sounds like more than one thing. The AI can split it into separate items for you to review in the Inbox.</p>
      ${btn("Find the actions with AI", "captureAiSplit", {}, "filled")}` : ""}
    <div class="stack">
      ${c.listening ? btn("Stop listening", "captureStop") : btn("Record (speak)", "captureListen")}
      ${btn("Talk for longer (brain dump)", "captureLong")}
      ${btn(`Ask ${name} a question`, "captureAsk", {}, "text ask")}
    </div>
    <div class="actions">
      ${c.ctext.trim() ? btn("Discard", "captureDiscard") : btn("Cancel", "captureClose")}
      ${btn(long ? "Save as one item" : "Add to inbox", "captureSave", { disabled: !all }, "filled")}
    </div>
  </div>`;
}

actions({
  captureClose: () => {
    if (U.capture) R.setDraft("quick", captureAllText(U.capture));
    stopListening(); U.capture = null;
  },
  captureDiscard: () => { stopListening(); R.setDraft("quick", ""); U.capture = null; },
  captureSave: () => {
    const said = captureAllText(U.capture);
    stopListening();
    R.setDraft("quick", "");
    R.capture(said);
    U.capture = null;
  },
  captureAiSplit: () => {
    const dump = captureAllText(U.capture);
    stopListening();
    U.capture = null;
    if (!dump) return;
    R.setDraft("brain", dump);
    R.setDraft("quick", "");
    R.runBackground("Sorting your brain dump", async () => {
      const ps = await R.ai().extract("a spoken brain dump (speech-to-text, so expect some wrong words)", dump, [], R.aiContext());
      R.addProposals(ps, `Brain dump ${M.todayStr()}`);
      if (S.data.drafts.brain === dump) R.setDraft("brain", "");
      return ps.length ? `Found ${ps.length} action(s) in what you said. They're at the top of your Inbox.`
        : "Your brain dump was sorted, but no actions were found. Your text is still saved in Brain dump.";
    });
  },
  captureListen: () => listen((p) => {
    U.capture.ctext = U.capture.ctext.trim() ? U.capture.ctext + "\n" + p : p;
    saveQuickDraft(U.capture.ctext);
  }, U.capture),
  captureStop: () => stopListening(),
  captureLong: () => {
    if (U.capture?.ctext?.trim() && !S.data.drafts.brain) R.setDraft("brain", U.capture.ctext);
    R.setDraft("quick", "");
    stopListening(); U.capture = null; open({ type: "mindsweep" });
  },
  captureAsk: () => { stopListening(); U.capture = null; open({ type: "ask", listen: true }); },
});

// Save capture draft immediately if user switches tabs/apps.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden" && U.capture) {
    R.setDraft("quick", captureAllText(U.capture));
  }
});

// ---------- events ----------

export function start() {
  const app = document.getElementById("app");
  app.addEventListener("click", (e) => {
    const el = e.target.closest("[data-act]");
    if (!el || el.disabled) return;
    const f = ACTIONS[el.dataset.act];
    if (!f) return;
    e.preventDefault();
    const r = f(el, e);
    if (r instanceof Promise) r.finally(render);
    render();
  });
  app.addEventListener("input", (e) => {
    const el = e.target;
    const key = el.dataset?.bind;
    if (!key) return;
    const st = el.dataset.scope === "capture" ? U.capture : cur();
    st[key] = el.type === "checkbox" ? el.checked : el.value;
    if (el.dataset.scope === "capture") {
      saveQuickDraft(st.ctext ?? "");
      // Redraw when crossing the 25-word AI-split threshold.
      const wc = String(st.ctext ?? "").split(/\s+/).filter(Boolean).length;
      if ((wc > 25) !== !!st._wasLong) { st._wasLong = wc > 25; render(); return; }
    }
    if (el.type === "checkbox" || el.type === "range" || el.dataset.live !== undefined || needsLive(el)) render();
  });
  app.addEventListener("change", (e) => {
    const el = e.target;
    if (el.dataset?.changeAct) {
      ACTIONS[el.dataset.changeAct]?.(el, e);
      render();
    }
  });
  app.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && e.target.dataset?.enter) {
      e.preventDefault();
      ACTIONS[e.target.dataset.enter]?.(e.target);
      render();
    }
  });
  subscribe(render);
  onVoicesChanged(() => { if (cur()?.type === "section" && cur()?.name === "Settings") render(); });
  window.addEventListener("popstate", () => {
    suppressHistoryPush = true;
    try {
      if (U.capture) { R.setDraft("quick", captureAllText(U.capture)); stopListening(); U.capture = null; render(); }
      else back();
    } finally { suppressHistoryPush = false; }
  });
  window.addEventListener("resize", () => { if (cur()?.type === "mindmap") render(); });
  render();
}

function needsLive(el) {
  const scope = el.closest(".dialog, main");
  scope?.querySelectorAll("[data-needs]").forEach((b) => {
    const keys = b.dataset.needs.split(",");
    const st = el.dataset.scope === "capture" ? U.capture : cur();
    b.disabled = keys.some((k) => !String(st[k] ?? "").trim());
  });
  if (el.dataset.scope === "capture") {
    const b = document.querySelector('[data-act="captureSave"]');
    if (b) b.disabled = !captureAllText(U.capture);
  }
  document.querySelectorAll("[data-count]").forEach((c) => {
    const v = String(cur()[c.dataset.count] ?? "");
    const n = v.split(/\s+/).filter(Boolean).length;
    c.textContent = n ? `${n} words` : "";
  });
  return false;
}

export { changed };
