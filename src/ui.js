// Core of the screen: navigation (with tab back-history), rendering, events and shared pieces.
import * as M from "./model.js";
import { S, subscribe, changed } from "./store.js";
import * as R from "./store.js";
import { Dictation, speaker, onVoicesChanged } from "./device.js";
import { quoteState, stepQuote } from "./quotes.js";
import { WORKFLOW_SVG } from "./workflow.js";
import { looksSensitive } from "./ai.js";
import { w, say, plural, contextTag } from "./words.js";
import { tabIds, advanced } from "./modes.js";

export const U = {
  tab: "OVERVIEW",
  tabHistory: [],
  stack: [],
  /** Per-tab state, like the Do next filters. */
  tabs: { OVERVIEW: { group: "list" }, INBOX: {}, NOW: {}, PROJECTS: {}, PEOPLE: {}, MORE: {} },
  /** The capture dialog's state while it's open. */
  capture: null,
};

export const TABS = [
  ["OVERVIEW", "Overview", "☰", "#00897B"], ["INBOX", "Inbox", "✉", M.KIND_COLOR.REVIEW], ["NOW", "Do next", "▶", M.KIND_COLOR.NEXT],
  ["PROJECTS", "Projects", "🔧", M.PROJECT_COLOR], ["PEOPLE", "People", "👤", "#EF6C00"], ["MORE", "More", "⋯", "#6D4C41"],
];

const tabsShown = () => { const ids = tabIds(S.data); return TABS.filter(([k]) => ids.includes(k)); };
/** A tab that Basic leaves out is still a page, under More. */
const HIDDEN_TAB = { PROJECTS: "Projects", PEOPLE: "People" };
const PEOPLE_TITLE = "People to talk to";
/** A page's name on screen. Its id stays the GTD name, whatever words the app is showing. */
export const sectionTitle = (id) => (id === "People" ? PEOPLE_TITLE : w(id));

// ---------- icons ----------

const svg = (size, inner) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">${inner}</svg>`;
const line = (...paths) => paths.map((p) => `<path d="${p}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`).join("");
/** The assistant. */
export const robot = (size = 26) => svg(size, line("M7 8h10a3 3 0 0 1 3 3v6a3 3 0 0 1 -3 3H7a3 3 0 0 1 -3 -3v-6a3 3 0 0 1 3 -3z", "M12 8V4.5M12 3.5h.01M1.5 13v2M22.5 13v2", "M9 12.5v.5M15 12.5v.5M9.5 16.5q2.5 1.4 5 0"));
/** On anything that uses the AI. */
export const sparkle = (size = 16) => `<span class="spark" role="img" aria-label="Uses AI:">${svg(size, `<path fill="currentColor" d="M10 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM19 14l1 3 3 1-3 1-1 3-1-3-3-1 3-1zM19 2l.8 2.2L22 5l-2.2 .8L19 8l-.8-2.2L16 5l2.2-.8z"/>`)}</span>`;
export const micIcon = svg(24, line("M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1 -6 0V6a3 3 0 0 1 3 -3z", "M5 11.5a7 7 0 0 0 14 0M12 18.5V22"));
const searchIcon = svg(22, line("M10.5 4a6.5 6.5 0 1 1 0 13a6.5 6.5 0 0 1 0 -13z", "M15.5 15.5L21 21"));
export const branchIcon = (size = 22) => svg(size, line("M6 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0 -5z", "M18 3.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0 -5z", "M18 15.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0 -5z", "M8.3 10.9L15.7 7.1M8.3 13.1L15.7 16.9"));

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

/** Swaps the page on screen for another, so Back goes to where both came from. */
export function replace(page) {
  stopListening(); speaker.stop();
  PAGE_INIT[page.type]?.(page);
  U.stack = [...U.stack.slice(0, -1), page];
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
  U.tabHistory = U.tabHistory.filter((t) => tabIds(S.data).includes(t));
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
  if (tab && !tabIds(S.data).includes(tab)) { U.stack = []; open({ type: "section", name: HIDDEN_TAB[tab] }); return; }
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
  if (tab && !tabIds(S.data).includes(tab)) { goTab(tab); return; }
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

/** A button that uses the AI. */
export const aiBtn = (label, act, extra = {}, cls = "text") => btn(label, act, extra, cls).replace(">", ">" + sparkle());

// Pieces of a page that follow what's being typed without redrawing the page, so the keyboard is never interrupted.
const PARTS = {};
export const part = (name, f) => { PARTS[name] = f; };
export const livePart = (name, st) => `<div data-part="${name}">${PARTS[name](st)}</div>`;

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
  if (item.context) tags.push(tag(contextTag(item.context), M.KIND_COLOR.NEXT));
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

/** A quote, with arrows beside the name, inside the card, so they clearly turn the quote and not the page. */
export function quoteCard(spot, force = false) {
  if (!force && !M.on(S.data, "quotes")) return "";
  const { quote, pos } = quoteState(spot);
  return `<div class="quote">
    <p>“${esc(quote.text)}”</p>
    <div class="qnav"><small>— ${esc(quote.who)}</small>
      ${btn("‹", "quotePrev", { "data-spot": spot, disabled: pos <= 0, "aria-label": "Previous quote" }, "qarrow")}
      ${btn("›", "quoteNext", { "data-spot": spot, "aria-label": "Next quote" }, "qarrow")}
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
    if (!item) return;
    if (item.kind === "DONE") R.complete(item, false); else R.undoable("Done. Nice.", () => R.complete(item));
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
    if (U.tab === "INBOX") { const n = M.inbox(d).length + M.toReview(d).length; return n ? `Inbox: ${n} to ${say("zero", "sort")}` : "Inbox"; }
    if (U.tab === "PEOPLE") return PEOPLE_TITLE;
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
  if (!tabIds(S.data).includes(U.tab)) U.tab = "MORE";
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
  const welcome = page?.type === "welcome";
  const undo = undoBar();
  // While sorting, the choices are at the bottom, so Undo goes to the top.
  const undoTop = page?.type === "clarify";

  app.style.setProperty("--accent", color);
  app.innerHTML = `
    ${welcome ? "" : `<header>
      ${page ? `<button class="icon" data-act="back" aria-label="Back">‹</button>` : `<span class="w"></span>`}
      <h1>${esc(title(page))}</h1>
      ${!page || page.type === "section" ? `<button class="icon" data-act="page" data-page="search" title="Search everything" aria-label="Search everything">${searchIcon}</button>` : ""}
      ${!page && advanced(d) ? `<button class="icon wf" data-act="workflow" title="${w("How GTD works")}" aria-label="${w("How GTD works")}">${WORKFLOW_SVG}</button>` : ""}
      ${!noChrome && page?.type !== "ask" ? `<button class="icon ask" data-act="ask" title="Ask ${esc(d.assistantName)}" aria-label="Ask ${esc(d.assistantName)}">${robot()}</button>` : ""}
      ${!noChrome && page?.type !== "mindmap" ? `<button class="icon cap" data-act="capture" title="Capture" aria-label="Capture">✎</button>` : ""}
    </header>`}
    ${undoTop ? undo : ""}
    <main class="${page ? "page-" + page.type : "tab-" + U.tab.toLowerCase()}">${body}</main>
    ${undoTop ? "" : undo}
    ${!page ? `<nav>${tabsShown().map(([k, label, icon, c]) => `<button class="${U.tab === k ? "on" : ""}" style="--c:${c}" data-act="tab" data-tab="${k}"><span class="ni">${icon}${k === "INBOX" && waiting ? `<b>${waiting}</b>` : ""}</span><span>${label}</span></button>`).join("")}</nav>` : ""}
    ${!page || page.type === "section" ? `<button class="fab ${page ? "nonav" : ""} ${undo ? "up" : ""}" data-act="capture" aria-label="Capture">✎</button>` : ""}
    ${backgroundBanner(!page, page?.type === "ask" || page?.type === "assist" || page?.type === "mindmap")}
    ${S.celebrate && !S.undo ? `<div class="celebrate" data-act="dismissCelebrate">${esc(S.celebrate)}</div>` : ""}
    ${U.capture ? captureDialog() : ""}
  `;

  const newMain = document.querySelector("main");
  if (scrollTopNext) { newMain.scrollTop = 0; scrollTopNext = false; } else newMain.scrollTop = oldScroll;
  if (focusKey) {
    const el = document.querySelector(`[data-bind="${CSS.escape(focusKey)}"]`);
    if (el) { el.focus({ preventScroll: true }); if (sel) try { el.setSelectionRange(sel[0], sel[1]); } catch {} }
  }
  if (S.celebrate && !S.undo && !celebrateTimer) celebrateTimer = setTimeout(() => { S.celebrate = null; celebrateTimer = null; render(); }, 4000);
  document.querySelectorAll("[data-autoscroll]").forEach((el) => { el.scrollIntoView({ block: "end" }); el.removeAttribute("data-autoscroll"); });
  afterRenderFns.forEach((fn) => fn());
}

let undoTimer = null, undoShown = null;
/** For a few seconds after sorting, ticking or logging something, so a wrong tap is never a problem. */
function undoBar() {
  if (S.undo !== undoShown) {
    clearTimeout(undoTimer);
    undoShown = S.undo;
    if (S.undo) undoTimer = setTimeout(() => { S.undo = null; render(); }, 7000);
  }
  return S.undo ? `<div class="undo" role="status"><span>${esc(S.undo.text)}</span>${btn("Undo", "undo")}</div>` : "";
}
ACTIONS.undo = () => { const u = S.undo; S.undo = null; S.celebrate = null; u?.run(); };

let noticeTimer = null;
function backgroundBanner(withNav, top) {
  if (!S.working.length && !S.notice) return "";
  const cls = top ? "banner top" : withNav ? "banner" : "banner nonav";
  if (S.notice?.[1] && !S.working.length && !noticeTimer) noticeTimer = setTimeout(() => { noticeTimer = null; S.notice = null; render(); }, 8000);
  if (S.working.length) {
    return `<div class="${cls}" style="--c:${M.KIND_COLOR.REVIEW}"><b>${esc(S.working.join(", "))}...</b><small>Keep going; this finishes in the background.</small><div class="progress"><i></i></div></div>`;
  }
  const [msg, ok, undo] = S.notice;
  return `<div class="${cls}" style="--c:${ok ? M.KIND_COLOR.DONE : "#c62828"}"><b>${esc(msg)}</b><div class="rowb">${undo ? btn("Undo", "noticeUndo", {}, "text light") : ok ? btn("Open Inbox", "noticeInbox", {}, "text light") : ""}${btn("OK", "noticeOk", {}, "text light")}</div></div>`;
}

ACTIONS.noticeInbox = () => { S.notice = null; home("INBOX"); };
ACTIONS.noticeUndo = () => { const undo = S.notice?.[2]; S.notice = null; undo?.(); };
ACTIONS.noticeOk = () => { S.notice = null; };
ACTIONS.dismissCelebrate = () => { S.celebrate = null; clearTimeout(celebrateTimer); celebrateTimer = null; };

// ---------- capture dialog (with draft saving & >25-word AI split offer) ----------

let quickDraftTimer = null;
function saveQuickDraft(text) {
  clearTimeout(quickDraftTimer);
  quickDraftTimer = setTimeout(() => R.setDraft("quick", text), 400);
}

export function dropQuickDraft() { clearTimeout(quickDraftTimer); R.setDraft("quick", ""); }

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
    <h2>${say("Capture", "Add to your inbox")}</h2>
    <label class="field"><span>What's on your mind?</span><textarea class="cap-box" data-bind="ctext" data-scope="capture" rows="4">${esc(c.ctext)}</textarea>
    <small>You can add several at once, one per line.</small></label>
    ${livePart("captureLog", c)}
    ${c.listening ? `<p class="listening">Listening... <span data-partial>${esc(c.partial ?? "")}</span></p>` : ""}
    ${sens}
    ${err(c.error)}
    ${long && S.apiKey ? `<p class="small" style="color:${M.KIND_COLOR.REVIEW}">Sounds like more than one thing. The AI can split it into separate items for you to review in the Inbox.</p>
      ${aiBtn("Find the actions with AI", "captureAiSplit", {}, "filled")}` : ""}
    <div class="stack">
      ${c.listening ? btn("Stop listening", "captureStop") : btn("Record (speak)", "captureListen")}
      ${aiBtn("Talk for longer (brain dump)", "captureLong")}
      ${btn(`Ask ${name}, the AI helper`, "captureAsk", {}, "text ask").replace(">", ">" + robot(20))}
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
  captureDiscard: () => { stopListening(); dropQuickDraft(); U.capture = null; },
  captureSave: () => {
    const said = captureAllText(U.capture);
    stopListening();
    dropQuickDraft();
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
      return ps.length ? `Found ${plural(ps.length, "action")} in what you said. They're at the top of your Inbox.`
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
  scope?.querySelectorAll("[data-part]").forEach((p) => {
    const html = PARTS[p.dataset.part](el.dataset.scope === "capture" ? U.capture : cur());
    if (p.innerHTML !== html) p.innerHTML = html;
  });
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
