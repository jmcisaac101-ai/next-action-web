// The six tabs: Overview, Inbox, Now, Projects, People, More. Ported from Overview.kt, Screens.kt and More.kt (v1.6.0).
import * as M from "./model.js";
import { S } from "./store.js";
import * as R from "./store.js";
import { STUCK_DAYS, STUCK_COLOR, stuckProjects, quietDays, quietText } from "./unstick.js";
import { U, esc, tag, dot, note, err, header, btn, chips, card, itemRow, quoteCard, register, actions, open } from "./ui.js";
import { isIOS, isStandalone } from "./device.js";

const C = M.KIND_COLOR;

// ---------- shared cards ----------

function countTile(label, n, color, icon, act) {
  return `<button class="tile" style="--c:${color}" ${act}><span class="ti">${icon}</span><b>${n}</b><span>${esc(label)}</span></button>`;
}

export function habitsCard() {
  if (!M.on(S.data, "habits")) return "";
  const h = M.habits(S.data);
  return card(`<div class="hrow"><b class="lvl">Level ${h.level}</b><small>${h.points} points · ${h.toNextLevel} to the next level</small></div>
    <div class="meter"><i style="width:${((50 - h.toNextLevel) / 50) * 100}%"></i></div>
    <p>${h.reviewStreak > 1 ? `Weekly review: ${h.reviewStreak} weeks straight!` : h.reviewStreak === 1 ? "Weekly review done last week. Keep the streak going." : "Do a weekly review to start a streak."}</p>
    <small>Inbox zero: ${h.zeroStreak > 0 ? `${h.zeroStreak} day(s) in a row, ` : ""}${h.zeroDays} day(s) in all${h.revived > 0 ? ` · ${h.revived} stalled project(s) revived` : ""}</small>`, C.WAITING, "habits");
}

function stuckProjectsCard() {
  const d = S.data;
  if (!M.on(d, "nudges")) return "";
  const stuck = stuckProjects(d);
  if (!stuck.length) return "";
  const stalledIds = new Set(M.stalledProjects(d).map((p) => p.id));
  const rows = stuck.slice(0, 3).map((p) => `
    <div class="stuck-row">
      <div class="body tap" data-act="project" data-id="${p.id}">
        <div class="title">${esc(p.title)}</div>
        <small style="color:${STUCK_COLOR}">${esc(quietText(d, p) + (stalledIds.has(p.id) ? " · no next action" : ""))}</small>
      </div>
      ${btn("Get unstuck", "project", { "data-id": p.id }, "text small")}
      ${btn("Not now", "snoozeProject", { "data-id": p.id }, "text small")}
    </div>`).join("");
  const more = stuck.length > 3 ? `<small class="muted">and ${stuck.length - 3} more on the Projects tab</small>` : "";
  return card(`<b style="color:${STUCK_COLOR}">${stuck.length === 1 ? "1 project is stuck" : `${stuck.length} projects are stuck`}</b>
    <small class="muted">Nothing has moved on these for a week or more. Tap one for ideas to get it going.</small>
    ${rows}${more}`, STUCK_COLOR, "tint");
}

function whereToStart(st) {
  if (!S.apiKey) return "";
  const w = st.where ?? {};
  const inner = w.text == null
    ? `<h3 style="color:${C.REVIEW}">Feeling like it's a lot?</h3>${btn(w.busy ? "Looking at everything..." : "Where do I start?", "whereStart", { disabled: w.busy }, "outline")}
       <small>The AI reads your lists and suggests where to begin.</small>`
    : `<h3 style="color:${C.REVIEW}">Where to start</h3><p class="pre">${esc(w.text)}</p>${btn("Close", "whereClose")}`;
  return card(inner + err(w.error), C.REVIEW);
}

actions({
  whereStart: async () => {
    const st = U.tabs.OVERVIEW;
    st.where = { busy: true };
    try { st.where = { text: await R.ai().whereToStart(M.startSnapshot(S.data)) }; }
    catch (e) { st.where = { error: e.message || "Something went wrong asking the AI." }; }
  },
  whereClose: () => { U.tabs.OVERVIEW.where = null; },
  snoozeProject: (el) => {
    const p = S.data.projects.find((x) => x.id === el.dataset.id);
    if (p) R.upsertProject({ ...p, snoozedAt: Date.now() });
  },
});

// ---------- Overview ----------

function overview(st) {
  const d = S.data;
  const today = M.todayStr();
  const openItems = d.items.filter((i) => ["NEXT", "WAITING", "CALENDAR"].includes(i.kind));
  const weekAgo = Date.now() - 7 * 86_400_000;
  let html = `<div class="pad">${installCard()}${quoteCard(0)}<div class="tiles">
    ${countTile("Inbox", M.inbox(d).length + M.toReview(d).length, C.INBOX, "✉", `data-act="tab" data-tab="INBOX"`)}
    ${countTile("Next actions", d.items.filter((i) => i.kind === "NEXT").length, C.NEXT, "▶", `data-act="tab" data-tab="NOW"`)}
    ${countTile("Waiting for", d.items.filter((i) => i.kind === "WAITING").length, C.WAITING, "👤", `data-act="section" data-name="Waiting for"`)}
    ${countTile("Calendar", d.items.filter((i) => i.kind === "CALENDAR").length, C.CALENDAR, "📅", `data-act="section" data-name="Calendar"`)}
    ${countTile("Projects", M.activeProjects(d).length, M.PROJECT_COLOR, M.PROJECT_ICON, `data-act="tab" data-tab="PROJECTS"`)}
    ${countTile("Someday", d.items.filter((i) => i.kind === "SOMEDAY").length + d.projects.filter((p) => p.someday && !p.done).length, C.SOMEDAY, "♡", `data-act="section" data-name="Someday/Maybe"`)}
    ${countTile("Done this week", d.items.filter((i) => i.kind === "DONE" && (i.doneAt ?? 0) > weekAgo).length, C.DONE, "✓", `data-act="section" data-name="Done"`)}
  </div>
  ${M.stalledProjects(d).length ? note(`${M.stalledProjects(d).length} project(s) have no next action.`, "warn") : ""}
  ${stuckProjectsCard()}${habitsCard()}${whereToStart(st)}
  <div class="grouprow"><b>Group by</b>${chips("group", [["list", "List"], ["context", "Context"], ["project", "Project"]], st.group, false)}</div>`;

  if (st.group === "context") {
    const groups = groupBy(openItems.filter((i) => i.kind === "NEXT"), (i) => i.context ?? "No context");
    for (const [ctx, list] of groups) html += header("@" + ctx, C.NEXT, "▶", list.length) + list.map((i) => itemRow(i, { check: true })).join("");
  } else if (st.group === "project") {
    for (const p of M.activeProjects(d)) {
      const list = openItems.filter((i) => i.projectId === p.id);
      html += header(p.title, list.some((i) => i.kind === "NEXT") ? M.PROJECT_COLOR : "#d32f2f", M.PROJECT_ICON, list.length, ["project", `data-id="${p.id}"`]);
      if (!list.length) html += note("No next action", "warn");
      html += list.map((i) => itemRow(i, { check: true })).join("");
    }
    const loose = openItems.filter((i) => !i.projectId || (() => { const p = M.projectFor(d, i); return !p || p.done || p.someday; })());
    if (loose.length) html += header("Not in a project", C.NEXT, "▶", loose.length) + loose.map((i) => itemRow(i, { check: true })).join("");
  } else {
    for (const k of ["CALENDAR", "NEXT", "WAITING"]) {
      let list = openItems.filter((i) => i.kind === k);
      if (k === "CALENDAR") list = list.sort((a, b) => (a.date ?? today).localeCompare(b.date ?? today));
      html += header(M.KIND_LABEL[k], C[k], M.KIND_ICON[k], list.length) + list.map((i) => itemRow(i, { check: true })).join("");
    }
  }
  return html + `</div>`;
}

export function groupBy(list, key) {
  const m = new Map();
  list.forEach((i) => { const k = key(i); if (!m.has(k)) m.set(k, []); m.get(k).push(i); });
  return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}

function installCard() {
  if (!isIOS || isStandalone() || S.data.switches.installHidden) return "";
  return card(`<h3>Put Next Action on your home screen</h3>
    <p>Tap the Share button <b>⬆︎</b> at the bottom of Safari (on iPad, at the top), then <b>Add to Home Screen</b>. It then opens like an app, full screen.</p>
    ${btn("Got it", "hideInstall")}`, C.NEXT);
}
actions({ hideInstall: () => R.setSwitch("installHidden", true) });

// ---------- Inbox ----------

const SORT_JOB = "Sorting your inbox";

function inboxTab(st) {
  const d = S.data;
  const inb = M.inbox(d), review = M.toReview(d);
  const sure = review.filter((i) => (i.confidence ?? 0) >= M.SURE);
  const busy = S.working.includes(SORT_JOB);
  let html = `<div class="pad"><div class="chips wrap">
    ${btn("Brain dump", "page", { "data-page": "mindsweep" }, "outline")}
    ${btn("Guided mind sweep", "page", { "data-page": "sweep" }, "outline")}
    ${btn("Actions from documents", "page", { "data-page": "documents" }, "outline")}
    ${btn("Snap a note", "snap", {}, "outline")}
  </div>`;
  if (review.length) {
    html += header("AI suggestions to review", C.REVIEW, "★", review.length) +
      note("Nothing is filed until you say so. Accept, change, or tap Not right.") +
      (sure.length > 1 ? btn(`Accept the ${sure.length} the AI is sure about`, "acceptSure") : "") +
      review.map(reviewCard).join("");
  }
  html += header("Inbox", C.INBOX, "✉", inb.length);
  if (!inb.length) {
    html += note("Inbox zero. Tap the pencil to capture anything that has your attention.") + quoteCard(1);
    if (M.stalledProjects(d).length) html += note(`${M.stalledProjects(d).length} project(s) have no next action. See Projects.`, "warn");
  } else {
    html += note("Tap an item to clarify it: what exactly is this, and what's the next action?");
    if (S.apiKey && inb.length > 1) html += btn(busy ? "Sorting..." : `Sort my inbox with AI (${Math.min(inb.length, 40)})`, "sortInbox", { disabled: busy }, "outline");
    html += err(st.error);
  }
  html += inb.map((i) => itemRow(i, { act: "clarify" })).join("");
  return html + `</div>`;
}

export function reviewCard(item) {
  const kind = M.destinationKind(item.proposed);
  const color = item.proposed === "project" ? M.PROJECT_COLOR : C[kind];
  const c = item.confidence;
  const conf = c == null ? "" : tag(c >= M.SURE ? "sure" : c >= 0.6 ? "likely" : "check this", c >= M.SURE ? C.DONE : c >= 0.6 ? C.WAITING : "#d32f2f");
  const tags = [item.context && tag("@" + item.context, C.NEXT), item.person && tag(item.person, C.WAITING), item.date && tag(item.date, C.CALENDAR),
    item.minutes != null && tag(item.minutes + " min", "#666")].filter(Boolean).join("");
  const from = item.original ?? (item.notes.trim() && item.notes !== item.title ? item.notes : null);
  return card(`<div class="hrow">${tag(M.destinationLabel(item.proposed), color)}${conf}<span class="grow"></span><small>${esc(item.source ?? "")}</small></div>
    ${item.proposedProject ? `<p class="proj">Project: ${esc(item.proposedProject)}</p>` : ""}
    <h3>${esc(item.title)}</h3>${tags ? `<div class="tags">${tags}</div>` : ""}
    ${from ? `<small class="muted">From: "${esc(from.slice(0, 200))}"</small>` : ""}
    ${item.reason?.trim() ? `<small style="color:${C.REVIEW};display:block">${esc(item.reason)}</small>` : ""}
    <div class="rowb">${btn("Accept", "accept", { "data-id": item.id })}${btn("Change", "clarify", { "data-id": item.id })}${btn(item.original != null ? "Not right" : "Discard", "reject", { "data-id": item.id })}</div>`, color, "tint");
}

const byId = (id) => S.data.items.find((i) => i.id === id);

actions({
  accept: (el) => { const i = byId(el.dataset.id); if (i) R.acceptProposal(i); },
  reject: (el) => { const i = byId(el.dataset.id); if (i) R.rejectProposal(i); },
  acceptSure: () => M.toReview(S.data).filter((i) => (i.confidence ?? 0) >= M.SURE).forEach((i) => R.acceptProposal(i)),
  sortInbox: () => {
    U.tabs.INBOX.error = null;
    const batch = M.inbox(S.data).slice(0, 40);
    R.runBackground(SORT_JOB, async () => {
      const ps = await R.ai().sortInbox(batch.map((i) => [...new Set([i.title, i.notes].filter((t) => t.trim()))].join("\n")), R.aiContext());
      const still = new Set(M.inbox(S.data).map((i) => i.id));
      R.applyInboxSort(batch.map((i) => (still.has(i.id) ? i : { ...i, id: "gone-" + i.id })), ps);
      return `Your inbox is sorted: ${ps.length} suggestion(s) to review.`;
    });
  },
  snap: () => {
    if (!S.apiKey) { S.notice = ["Add your Claude API key in More > Settings so the AI can read photos.", false]; return; }
    document.getElementById("snapInput").click();
  },
});

// ---------- Now ----------

function nowTab(st) {
  const d = S.data;
  const today = M.todayStr();
  const dueToday = d.items.filter((i) => i.kind === "CALENDAR" && (i.date ?? today) <= today);
  const next = d.items.filter((i) => i.kind === "NEXT")
    .filter((i) => !st.context || i.context === st.context)
    .filter((i) => st.energy === "low" ? i.energy === "low" || i.context === "Braindead" : st.energy === "high" ? i.energy !== "low" && i.context !== "Braindead" : true)
    .filter((i) => !st.time || (i.minutes ?? 0) <= +st.time);
  const picks = M.todayPicks(d, today);
  const doneList = M.doneOn(d);
  const rest = next.filter((i) => !M.isToday(i, today));
  const ranked = M.rankForNow(next.filter((i) => M.isToday(i, today)), rest, d, st.time ? +st.time : null);
  const skip = st.skip ?? 0;
  const suggested = ranked[skip % Math.max(ranked.length, 1)] ?? null;
  const onlyOne = ranked.length === 1;
  const sitting = d.items.find((i) => i.kind === "NEXT" && M.ageDays(i) >= 21 && i.id !== suggested?.id);
  const showNudge = M.on(d, "nudges") && !S.nudgeDismissed && S.nowOpens >= 3 && S.doneToday === 0 && next.length > 0;

  let html = `<div class="pad">`;
  if (showNudge) html += motivationCard(M.tinyStart(d, next));
  html += note("Choose what fits right now. Leave a filter blank to see everything.") +
    `<h4>Context: where are you, what tools do you have?</h4>${chips("context", d.contexts.map((c) => [c, c]), st.context)}
     <h4>Energy level</h4>${chips("energy", [["low", "Low (braindead)"], ["high", "Fresh and focused"]], st.energy)}
     <h4>Time available</h4>${chips("time", [["5", "5 min"], ["15", "15 min"], ["30", "30 min"], ["60", "1 hour"]], st.time)}
     <div class="hrow">${st.context || st.energy || st.time ? btn("Clear filters", "clearFilters") : ""}<span class="grow"></span>
     <label class="switch inline"><span>Group by context</span><input type="checkbox" data-bind="byContext" ${st.byContext ? "checked" : ""}><i></i></label></div>`;
  if (suggested) {
    const p = M.projectFor(d, suggested);
    const why = [p && `moves ${p.title} forward`, suggested.minutes != null && `about ${suggested.minutes} min`, suggested.context && "@" + suggested.context].filter(Boolean).join(" · ");
    const showOnlyNote = onlyOne && st.noOthersId === suggested.id;
    html += card(`<small class="kicker" style="color:${C.NEXT}">DO THIS ONE</small><h2 class="tap" data-act="edit" data-id="${suggested.id}">${esc(suggested.title)}</h2>
      ${why ? `<small class="muted">${esc(why)}</small>` : ""}
      <div class="rowb">${btn("Done", "doneOne", { "data-id": suggested.id }, "filled")}${btn("Another", "another", { "data-only": onlyOne ? suggested.id : null })}${btn("Help me", "assist", { "data-id": suggested.id })}</div>
      ${showOnlyNote ? `<small class="muted">This is the only action that fits right now. Clear a filter to see more.</small>` : ""}`, C.NEXT, "tint strong");
  }
  if (sitting && M.on(d, "nudges")) {
    html += card(`<p>This has been on your list for ${Math.floor(M.ageDays(sitting) / 7)} weeks:</p><h3>${esc(sitting.title)}</h3><small>Still want it here?</small>
      <div class="rowb">${btn("Keep it", "keepIt", { "data-id": sitting.id })}${btn("Someday", "toSomeday", { "data-id": sitting.id })}${btn("Drop it", "dropIt", { "data-id": sitting.id })}</div>`, C.WAITING, "tint");
  }
  html += header("Today", C.DONE, "▶", picks.length);
  if (!picks.length) html += note("Tap ☆ Today on the actions you mean to do today. Three to five is plenty.");
  if (picks.length > M.TODAY_LIMIT) {
    html += card(`<h3>${picks.length} on Today. Which ones can wait?</h3><small>Three to five is a list you can finish. Tap Not today on any action, or keep your best ${M.TODAY_LIMIT} and move the rest back to Next actions.</small>
      ${btn(`Keep my top ${M.TODAY_LIMIT}`, "keepTop")}`, C.WAITING, "tint");
  }
  html += picks.map((i) => itemRow(i, { check: true, todayButton: true })).join("");
  if (dueToday.length) html += header("Today (calendar)", C.CALENDAR, "📅", dueToday.length) + dueToday.map((i) => itemRow(i, { check: true })).join("");
  if (!st.byContext) {
    html += header("Next actions", C.NEXT, "▶", rest.length);
    if (!rest.length) html += note("Nothing matches. Clear a filter or clarify your inbox.");
    html += rest.map((i) => itemRow(i, { check: true, todayButton: true })).join("");
  } else {
    if (!rest.length) html += note("Nothing matches. Clear a filter or clarify your inbox.");
    for (const [ctx, list] of groupBy(rest, (i) => i.context ?? "No context")) {
      html += header("@" + ctx, C.NEXT, "▶", list.length) + list.map((i) => itemRow(i, { check: true, todayButton: true })).join("");
    }
  }
  if (doneList.length) html += header("Done today", C.DONE, "✓", doneList.length) + doneList.map((i) => itemRow(i, { check: true })).join("");
  return html + `</div>`;
}

function motivationCard(easiest) {
  return card(`<h3 style="color:${C.SOMEDAY}">Feeling unmotivated? Try this:</h3>
    ${easiest ? `<small>Start tiny. Just do this one for 2 minutes:</small><h3 class="tap" data-act="edit" data-id="${easiest.id}">${esc(easiest.title)}</h3>` : ""}
    ${quoteCard(5, true)}
    <div class="rowb"><a class="btn text" href="https://www.youtube.com/results?search_query=${encodeURIComponent("motivation to get things done")}" target="_blank" rel="noopener">Watch something motivating</a>${btn("Not now", "nudgeOff")}</div>`, C.SOMEDAY, "tint");
}

actions({
  clearFilters: () => Object.assign(U.tabs.NOW, { context: null, energy: null, time: null, noOthersId: null }),
  another: (el) => {
    if (el.dataset.only) U.tabs.NOW.noOthersId = el.dataset.only;
    else { U.tabs.NOW.noOthersId = null; U.tabs.NOW.skip = (U.tabs.NOW.skip ?? 0) + 1; }
  },
  doneOne: (el) => { const i = byId(el.dataset.id); if (i) R.complete(i); },
  assist: (el) => open({ type: "assist", id: el.dataset.id }),
  keepIt: (el) => { const i = byId(el.dataset.id); if (i) R.keepAction(i); },
  toSomeday: (el) => { const i = byId(el.dataset.id); if (i) R.upsertItem({ ...i, kind: "SOMEDAY" }); },
  dropIt: (el) => R.deleteItem(el.dataset.id),
  keepTop: () => R.keepTopToday(),
  nudgeOff: () => { S.nudgeDismissed = true; },
});

// ---------- Projects ----------

function mindMapOffer(st) {
  const d = S.data;
  const act = M.activeProjects(d);
  if (st.mapOfferDismissed || !R.mapOfferDue() || !M.on(d, "mapoffer") || act.length < 3) return "";
  return card(`<b style="color:${M.ASK_COLOR}">${esc(d.assistantName)}: would you like a mind map?</b>
    <small class="muted">I can draw your ${act.length} projects around your areas of focus, with their next actions, so you can see everything at once.</small>
    <div class="rowb">${btn("Show me", "offerMapShow", {}, "filled ask")}${btn("Not now", "offerMapHide")}</div>`, M.ASK_COLOR, "tint");
}

function projectsTab(st) {
  const d = S.data;
  let html = `<div class="pad"><div class="inline-add"><input data-bind="newTitle" data-enter="addProject" placeholder="New project" value="${esc(st.newTitle ?? "")}">
    ${btn("Add", "addProject", { "data-needs": "newTitle", disabled: !(st.newTitle ?? "").trim() })}</div>
    ${mindMapOffer(st)}`;
  const act = M.activeProjects(d);
  if (!act.length) html += note("No active projects. A project is anything that takes more than one step.");
  const stalled = new Set(M.stalledProjects(d).map((p) => p.id));
  for (const p of act) {
    const nas = M.nextActionsFor(d, p);
    const qDays = quietDays(d, p);
    const isStuck = (qDays ?? Number.MAX_SAFE_INTEGER) >= STUCK_DAYS;
    const qt = quietText(d, p);
    html += `<div class="prow tap" data-act="project" data-id="${p.id}">${dot(stalled.has(p.id) ? "#d32f2f" : M.PROJECT_COLOR, M.PROJECT_ICON)}<div class="body">
      <div class="title b">${esc(p.title)}</div>
      ${p.outcome.trim() ? `<small>Done = ${esc(p.outcome)}</small>` : ""}
      ${stalled.has(p.id) ? `<small class="warn">No next action</small>` : `<small class="muted">Next: ${esc(nas[0]?.title ?? "waiting / calendar")}</small>`}
      ${isStuck ? `<small style="color:${STUCK_COLOR}">Stuck: ${esc(qt[0].toLowerCase() + qt.slice(1))}</small>` : ""}
    </div></div>`;
  }
  return html + `</div>`;
}

actions({
  addProject: () => {
    const st = U.tabs.PROJECTS;
    const t = (st.newTitle ?? "").trim();
    if (!t) return;
    const p = M.makeProject({ title: t });
    R.upsertProject(p); st.newTitle = "";
    open({ type: "project", id: p.id });
  },
  offerMapShow: () => { R.markMapOfferAnswered(); U.tabs.PROJECTS.mapOfferDismissed = true; open({ type: "mindmap", scope: { kind: "everything" } }); },
  offerMapHide: () => { R.markMapOfferAnswered(); U.tabs.PROJECTS.mapOfferDismissed = true; },
});

// ---------- People ----------

function peopleTab(st) {
  const d = S.data;
  let html = `<div class="pad"><h4>Add something to raise with someone</h4>
    <div class="two"><input data-bind="who" placeholder="Person" value="${esc(st.who ?? "")}"><input data-bind="what" placeholder="Topic" data-enter="addAgenda" value="${esc(st.what ?? "")}"></div>
    ${btn("Add to agenda", "addAgenda", { "data-needs": "who,what", disabled: !(st.who ?? "").trim() || !(st.what ?? "").trim() })}`;
  const ppl = M.people(d);
  if (!ppl.length) html += note("People appear here when an action is delegated to them or added to their agenda.");
  for (const person of ppl) {
    const waiting = d.items.filter((i) => i.person === person && i.kind === "WAITING");
    const agenda = d.items.filter((i) => i.person === person && (i.kind === "NEXT" || i.kind === "CALENDAR"));
    if (!waiting.length && !agenda.length) continue;
    html += `<h3 class="person">${esc(person)}</h3>`;
    if (waiting.length) html += `<h5>They owe you</h5>` + waiting.map((i) => itemRow(i, { check: true })).join("");
    if (agenda.length) html += `<h5>To raise or do with them</h5>` + agenda.map((i) => itemRow(i, { check: true })).join("");
  }
  return html + `</div>`;
}

actions({
  addAgenda: () => {
    const st = U.tabs.PEOPLE;
    if (!(st.who ?? "").trim() || !(st.what ?? "").trim()) return;
    R.upsertItem(M.makeItem({ title: st.what.trim(), kind: "NEXT", context: "Agendas", person: st.who.trim() }));
    st.what = "";
  },
});

// ---------- More ----------

export const SECTIONS = [
  ["How GTD works", "The whole workflow on one page, and where each list fits"],
  ["Weekly review", "Walk the review step by step, with an AI briefing"],
  ["Calendar", "Actions that must happen on a specific day"],
  ["Someday/Maybe", "Ideas and projects parked for later"],
  ["Reference", "Things to keep, no action needed"],
  ["Horizons", "Purpose, vision, areas of focus and goals"],
  ["Routines & checklists", "Daily, weekly and monthly checklists"],
  ["Waiting for", "Everything delegated, in one list"],
  ["Done", "What you've finished lately"],
  ["Mind map", "Your areas, projects and actions on one zoomable map"],
  ["Fresh start", "Lists gone stale? Clear the guilt and start clean"],
  ["Settings", "AI key, contexts, backup and export"],
];

function moreTab() {
  const d = S.data;
  return `<div class="pad">` + SECTIONS.map(([name, blurb]) => {
    const extra = name === "Weekly review" ? (d.lastReview ? ` · last done ${d.lastReview}` : " · not done yet") : "";
    const act = name === "Mind map" ? `data-act="openMap"` : name === "How GTD works" ? `data-act="workflow"` : `data-act="section" data-name="${esc(name)}"`;
    return `<div class="mrow tap" ${act}><div class="title b">${esc(name)}</div><small class="muted">${esc(blurb + extra)}</small></div>`;
  }).join("") + `</div>`;
}

register({ tabs: { OVERVIEW: overview, INBOX: inboxTab, NOW: nowTab, PROJECTS: projectsTab, PEOPLE: peopleTab, MORE: moreTab } });
