// Pages opened on top of a tab: clarify, editors, Get Unstuck, More sections, voice settings, capture tools, Ask Sage, Workflow Map, Mind Map.
import * as M from "./model.js";
import { S } from "./store.js";
import * as R from "./store.js";
import { sync, signIn, signOut, answerOwner, beforeCopy, run as syncNow } from "./sync.js";
import { looksSensitive } from "./ai.js";
import * as A from "./ai.js";
import { randomQuote } from "./quotes.js";
import { STUCK_DAYS, STUCK_COLOR, quietDays, quietText, starters, unstickBrief } from "./unstick.js";
import { renderWorkflowMap, workflowPage } from "./workflow.js";
import { initMindMapPage, mindMapPage, mindMapTitle, mountMindMapCanvas, mindMapActions } from "./mindmap.js";
import { cur, esc, tag, note, err, header, btn, chips, field, toggle, card, itemRow, quoteCard, register, actions, open, back, home, pageInit, listen, stopListening, noKey, render, toTop, onAfterRender } from "./ui.js";
import { saveFile, addToCalendar, copyText, shareText, readAttachment, MAX_FILE_BYTES, speaker, canListen, canSpeak, usableVoices, chooseVoice, VoicePrefs, isIOS } from "./device.js";

const C = M.KIND_COLOR;
const byId = (id) => S.data.items.find((i) => i.id === id);
const projById = (id) => S.data.projects.find((p) => p.id === id);
const sensitiveWarning = (...t) => (looksSensitive(...t)
  ? `<p class="sensitive">This looks like a password or an account number. It's kept on this device and hidden before anything is sent to the AI, but a password manager is a safer home for it.</p>` : "");
const micHint = () => (canListen ? "" : note("Tip: tap the microphone on your keyboard to talk instead of typing."));

onAfterRender(mountMindMapCanvas);
actions(mindMapActions());

// ---------- Clarify ----------

pageInit("clarify", (pg) => {
  const d = S.data, item = byId(pg.id);
  if (!item) return;
  const isReview = item.kind === "REVIEW";
  const reviewProject = item.proposedProject ? M.activeProjects(d).find((p) => p.title.toLowerCase() === item.proposedProject.toLowerCase()) : null;
  Object.assign(pg, {
    destination: !isReview ? "next" : item.proposed === "next" && item.proposedProject && !reviewProject ? "project" : item.proposed ?? "next",
    nextAction: item.title,
    context: item.context ? d.contexts.find((c) => c.toLowerCase() === item.context.toLowerCase()) ?? null : null,
    person: item.person ?? "", date: item.date ?? "", lowEnergy: item.energy === "low", minutes: item.minutes?.toString() ?? "",
    projectId: item.projectId ?? reviewProject?.id ?? null, projectTitle: reviewProject ? "" : item.proposedProject ?? "",
    projectOutcome: item.proposedOutcome ?? "", whenWhere: item.whenWhere ?? "", suggestion: null,
  });
  pg.aiPick = isReview ? { destination: pg.destination, title: item.title, context: pg.context, project: item.proposedProject } : null;
});

function clarify(pg) {
  const d = S.data, item = byId(pg.id);
  if (!item) return null;
  const isReview = item.kind === "REVIEW";
  const captured = item.original ?? (isReview && item.notes.trim() ? item.notes : null) ?? item.title;
  const dest = pg.destination;
  let h = `<div class="pad">` + card(`<small>${isReview ? `The AI suggests (${esc(item.source ?? "AI")})` : "What exactly is this?"}</small>
    <h3>${esc(isReview ? captured : item.title)}</h3>
    ${!isReview && item.notes.trim() && item.notes !== item.title ? `<p class="small pre">${esc(item.notes.slice(0, 600))}</p>` : ""}
    ${isReview && item.reason ? `<small style="color:${C.REVIEW}">AI: ${esc(item.reason)}</small>` : ""}
    ${sensitiveWarning(captured, item.title, item.notes)}`, null, "soft");
  if (S.apiKey) h += btn(pg.busy ? "Thinking..." : "Suggest with AI", "suggest", { disabled: pg.busy }, "outline");
  else h += noKey();
  h += err(pg.error);
  const s = pg.suggestion;
  if (s) {
    if (s.reason.trim()) h += `<p class="ai">AI: ${esc(s.reason)}</p>`;
    if (s.splitInto.length > 1) h += card(`<b>This looks like ${s.splitInto.length} separate things:</b>${s.splitInto.map((x) => `<div>- ${esc(x)}</div>`).join("")}${btn("Split into separate inbox items", "splitItem")}`);
  }
  h += `<h4>Where does it go?</h4>` + chips("destination", M.DESTINATIONS, dest, false);
  if (dest === "trash") h += `<p>Deleted for good. Nothing to file.</p>`;
  if (dest === "reference") h += `<p>Kept in Reference. No action.</p>`;
  if (dest === "do_now") h += `<p>Do it now, then tap Done. It's recorded as finished.</p>`;
  if (dest === "project") {
    h += field("Project name", "projectTitle", pg.projectTitle || item.title);
    h += field("What does DONE look like?", "projectOutcome", pg.projectOutcome, { rows: 2 });
  }
  if (["next", "project", "waiting", "calendar", "do_now"].includes(dest)) {
    h += field(dest === "waiting" ? "What are you waiting for?" : "Next physical action", "nextAction", pg.nextAction,
      { hint: dest === "waiting" ? null : "Start with a verb: call, email, buy, draft..." });
  }
  if (["next", "project", "calendar"].includes(dest)) {
    h += `<h4>Context</h4>` + chips("context", d.contexts.map((c) => [c, c]), pg.context);
    h += toggle("Low energy (fits Braindead time)", "lowEnergy", pg.lowEnergy);
    h += field("Minutes it takes (optional)", "minutes", pg.minutes, { inputmode: "numeric" });
  }
  if (["next", "project"].includes(dest)) {
    h += field("When and where (optional)", "whenWhere", pg.whenWhere, { hint: 'A small plan makes it more likely to happen, like "Saturday morning, at the hardware store".' });
  }
  if (["waiting", "next", "calendar", "project"].includes(dest)) h += field(dest === "waiting" ? "Who has it?" : "Person (for an agenda, optional)", "person", pg.person);
  if (["calendar", "waiting", "someday"].includes(dest)) {
    h += field(dest === "calendar" ? "Day it must happen" : dest === "waiting" ? "Follow up on (optional)" : "Bring forward on (optional)", "date", pg.date, { type: "date" });
  }
  if (["next", "waiting", "calendar"].includes(dest) && M.activeProjects(d).length) {
    h += `<h4>Part of a project?</h4>` + chips("projectId", M.activeProjects(d).map((p) => [p.id, p.title]), pg.projectId);
  }
  h += `<div class="rowb sticky">${btn(dest === "do_now" ? "Done" : "File it", "fileIt", {}, "filled")}
    ${isReview ? btn(item.original != null ? "Back to inbox" : "Discard", "clarifyReject") : btn("Later", "back")}</div>`;
  return h + `</div>`;
}

actions({
  suggest: async () => {
    const pg = cur(), d = S.data, item = byId(pg.id);
    const isReview = item.kind === "REVIEW";
    const captured = item.original ?? (isReview && item.notes.trim() ? item.notes : null) ?? item.title;
    pg.busy = true; pg.error = null; render();
    try {
      const s = await R.ai().clarify([...new Set([captured, item.title, item.notes].filter((t) => t.trim()))].join("\n"), R.aiContext());
      pg.suggestion = s;
      pg.destination = M.DESTINATIONS.map((x) => x[0]).includes(s.destination) ? s.destination : "next";
      if (s.nextAction.trim()) pg.nextAction = s.nextAction;
      pg.context = d.contexts.find((c) => c.toLowerCase() === (s.context ?? "").toLowerCase()) ?? pg.context;
      if (s.person) pg.person = s.person;
      if (s.date) pg.date = s.date;
      pg.lowEnergy = s.energy === "low";
      if (s.minutes != null) pg.minutes = String(s.minutes);
      if (s.projectTitle) {
        const existing = M.activeProjects(d).find((p) => p.title.toLowerCase() === s.projectTitle.toLowerCase());
        if (existing && pg.destination !== "project") pg.projectId = existing.id;
        else { pg.projectTitle = s.projectTitle; pg.projectOutcome = s.projectOutcome ?? ""; }
      }
      pg.aiPick = { destination: pg.destination, title: pg.nextAction, context: pg.context, project: s.projectTitle };
    } catch (e) { pg.error = e.message || "Something went wrong asking the AI."; }
    finally { pg.busy = false; }
  },
  splitItem: () => { const pg = cur(); R.split(byId(pg.id), pg.suggestion.splitInto); back(); },
  clarifyReject: () => { const pg = cur(); R.rejectProposal(byId(pg.id)); back(); },
  fileIt: () => {
    const pg = cur(), d = S.data, item = byId(pg.id);
    const captured = item.original ?? (item.kind === "REVIEW" && item.notes.trim() ? item.notes : null) ?? item.title;
    if (pg.aiPick) {
      const chosenProject = pg.destination === "project" ? (pg.projectTitle.trim() || item.title) : d.projects.find((p) => p.id === pg.projectId)?.title ?? null;
      const lesson = M.lessonFor(captured, pg.aiPick, { destination: pg.destination, title: pg.nextAction, context: pg.context, project: chosenProject });
      if (lesson) R.learn(lesson);
      R.recordAi(lesson ? "edited" : "accepted");
    }
    R.applyClarify(M.clearedProposal(byId(pg.id)), {
      destination: pg.destination, nextAction: pg.nextAction.trim(), context: pg.context, person: pg.person.trim() || null,
      date: M.validDate(pg.date), lowEnergy: pg.lowEnergy, minutes: parseInt(pg.minutes, 10) || null, projectId: pg.projectId,
      newProjectTitle: pg.projectTitle.trim() || item.title, newProjectOutcome: pg.projectOutcome, whenWhere: pg.whenWhere,
    });
    const nextInbox = M.inbox(S.data).find((i) => i.id !== item.id);
    back();
    if (item.kind === "INBOX" && nextInbox) open({ type: "clarify", id: nextInbox.id });
  },
});

// ---------- Item editor ----------

pageInit("edit", (pg) => {
  const i = byId(pg.id);
  if (!i) return;
  Object.assign(pg, { title: i.title, notes: i.notes, kind: i.kind, context: i.context, person: i.person ?? "", date: i.date ?? "",
    lowEnergy: i.energy === "low", minutes: i.minutes?.toString() ?? "", projectId: i.projectId, whenWhere: i.whenWhere ?? "", onToday: M.isToday(i) });
});

function editItem(pg) {
  const d = S.data, item = byId(pg.id);
  if (!item) return null;
  let h = `<div class="pad">` + field("Title", "title", pg.title);
  if (item.captured && item.captured.trim() !== pg.title.trim()) h += note(`You first captured: "${item.captured.slice(0, 300)}"`);
  h += field("Notes", "notes", pg.notes, { rows: 3 }) + sensitiveWarning(pg.title, pg.notes);
  h += `<h4>List</h4>` + chips("kind", M.KINDS.filter((k) => k !== "TRASH" && k !== "REVIEW").map((k) => [k, M.KIND_LABEL[k]]), pg.kind, false);
  h += `<h4>Context</h4>` + chips("context", d.contexts.map((c) => [c, c]), pg.context);
  h += toggle("Low energy", "lowEnergy", pg.lowEnergy) + field("Minutes", "minutes", pg.minutes, { inputmode: "numeric" });
  if (pg.kind === "NEXT") {
    h += field("When and where (optional)", "whenWhere", pg.whenWhere, { hint: 'Like "Saturday morning, at the hardware store".' });
    h += toggle("On today's list", "onToday", pg.onToday);
  }
  h += field("Person", "person", pg.person);
  h += field("Date", "date", pg.date, { type: "date", hint: "Calendar: the day it must happen. Someday or Reference: the day it comes back to the inbox." });
  if (M.activeProjects(d).length) h += `<h4>Project</h4>` + chips("projectId", M.activeProjects(d).map((p) => [p.id, p.title]), pg.projectId);
  h += `<div class="rowb">${btn("Save", "saveItem", {}, "filled")}${btn("Back to inbox", "itemToInbox")}${btn("Delete", "deleteItem")}</div><div class="rowb">`;
  if (["NEXT", "WAITING", "CALENDAR"].includes(item.kind)) h += btn("Help me do this", "assist", { "data-id": item.id }, "outline");
  if (pg.kind === "CALENDAR" || M.validDate(pg.date)) h += btn("Add to my calendar", "itemToCalendar");
  return h + `</div></div>`;
}

actions({
  saveItem: () => {
    const pg = cur(), item = byId(pg.id);
    R.upsertItem({ ...item, title: pg.title.trim() || item.title, notes: pg.notes, kind: pg.kind, context: pg.context, person: pg.person.trim() || null,
      date: M.validDate(pg.date), energy: pg.lowEnergy ? "low" : null, minutes: parseInt(pg.minutes, 10) || null, projectId: pg.projectId,
      whenWhere: pg.whenWhere.trim() || null, today: pg.kind === "NEXT" && pg.onToday ? M.todayStr() : null,
      doneAt: pg.kind === "DONE" ? item.doneAt ?? Date.now() : null });
    back();
  },
  itemToInbox: () => { const item = byId(cur().id); R.upsertItem({ ...item, kind: "INBOX" }); back(); },
  deleteItem: () => { R.deleteItem(cur().id); back(); },
  itemToCalendar: () => { const pg = cur(); addToCalendar(pg.title, pg.notes, M.validDate(pg.date) ?? M.todayStr()); },
});

// ---------- Project editor & Get Unstuck ----------

pageInit("project", (pg) => {
  const p = projById(pg.id);
  if (!p) return;
  const isStuck = (quietDays(S.data, p) ?? Number.MAX_SAFE_INTEGER) >= STUCK_DAYS;
  Object.assign(pg, {
    title: p.title, outcome: p.outcome, horizon: p.horizon, support: p.supportNotes, newAction: "",
    unstickOpen: isStuck, unstickPage: 0, unstickAdvice: null, unstickAdded: [], unstickBusy: false, unstickError: null,
  });
});

function saveProject(pg, extra = {}) {
  const p = projById(pg.id);
  if (!p) return;
  R.upsertProject({ ...p, title: pg.title.trim() || p.title, outcome: pg.outcome, horizon: pg.horizon, supportNotes: pg.support, ...extra });
}

function getUnstuckCard(pg, p, d) {
  const isStuck = (quietDays(d, p) ?? Number.MAX_SAFE_INTEGER) >= STUCK_DAYS;
  const name = d.assistantName;
  let inner = `<div class="hrow tap" data-act="toggleUnstick">
    <div class="grow">
      <b style="color:${STUCK_COLOR}">${isStuck ? "Stuck? Let's get it moving" : "Get unstuck ideas"}</b>
      <small class="muted" style="display:block">${esc(quietText(d, p))}</small>
    </div>
    <b class="small" style="color:${STUCK_COLOR}">${pg.unstickOpen ? "Hide" : "Show"}</b>
  </div>`;

  if (!pg.unstickOpen) return card(inner, STUCK_COLOR, "tint");

  const starterRow = (s, idx, prefix) => {
    const done = pg.unstickAdded.includes(s.title);
    const meta = [s.minutes != null ? `${s.minutes} min` : null, s.context ? `@${s.context}` : null, s.why?.trim() || null].filter(Boolean).join(" · ");
    pg._starters = pg._starters || {};
    const key = `${prefix}-${idx}`;
    pg._starters[key] = s;
    return `<div class="stuck-row">
      <div class="body">
        <div>${esc(s.title)}</div>
        ${meta ? `<small class="muted">${esc(meta)}</small>` : ""}
      </div>
      ${btn(done ? "Added" : "Add", "addStarter", { "data-k": key, disabled: done }, "text small")}
    </div>`;
  };

  pg._starters = {};
  const a = pg.unstickAdvice;
  if (!a) {
    const all = starters(d, p);
    const shown = all.length <= 3 ? all : [...new Map([0, 1, 2].map((i) => all[(pg.unstickPage * 3 + i) % all.length]).map((s) => [s.title, s])).values()];
    inner += `<p class="small" style="margin-top:10px"><b>Start small. Add one of these as a next action:</b></p>` +
      shown.map((s, idx) => starterRow(s, idx, "q")).join("") +
      `<div class="rowb">${all.length > 3 ? btn("Other ideas", "moreStarters") : ""}${isStuck ? btn("Not this week", "snoozeThisProject") : ""}</div>`;
    if (S.apiKey) {
      inner += btn(pg.unstickBusy ? `${name} is thinking about ${p.title.slice(0, 30)}...` : `Ask ${name} how to move this one forward`,
        "askUnstick", { disabled: pg.unstickBusy }, "outline") +
        `<small class="muted">${esc(name)} reads this project's outcome, notes and actions and suggests what usually moves this kind of project.</small>`;
    }
    inner += err(pg.unstickError);
  } else {
    if (a.why) inner += `<p style="font-style:italic;margin-top:8px">${esc(a.why)}</p>`;
    if (a.starter) {
      inner += `<p class="small" style="color:${STUCK_COLOR};margin-top:8px"><b>Start here, in a couple of minutes</b></p>` + starterRow(a.starter, 0, "s");
    }
    if (a.actions.length) {
      inner += `<p class="small" style="margin-top:8px"><b>Then, to push it forward</b></p>` + a.actions.map((s, idx) => starterRow(s, idx, "a")).join("");
    }
    if (a.question) inner += `<p style="margin-top:8px">Worth a think: ${esc(a.question)}</p>`;
    inner += `<div class="rowb">${btn("Back to quick ideas", "clearUnstickAdvice")}${isStuck ? btn("Not this week", "snoozeThisProject") : ""}</div>`;
  }
  return card(inner, STUCK_COLOR, "tint");
}

function editProject(pg) {
  const d = S.data, p = projById(pg.id);
  if (!p) return null;
  let h = `<div class="pad">` + field("Project", "title", pg.title) + field("What does DONE look like?", "outcome", pg.outcome, { rows: 2 });
  const hz = [...d.horizons.goals.map((g) => [g, "Goal: " + g]), ...d.horizons.areas.map((a) => [a, "Area: " + a])];
  if (hz.length) h += `<h4>Serves which goal or area?</h4>` + chips("horizon", hz, pg.horizon);
  h += `<h4>Actions</h4>` + d.items.filter((i) => i.projectId === p.id && i.kind !== "DONE").map((i) => itemRow(i, { check: i.kind === "NEXT", act: "projectItem" })).join("");
  h += `<div class="inline-add"><input data-bind="newAction" data-enter="projectAddAction" placeholder="Add a next action" value="${esc(pg.newAction)}">${btn("Add", "projectAddAction", { "data-needs": "newAction", disabled: !pg.newAction.trim() })}</div>`;
  h += getUnstuckCard(pg, p, d);
  h += field("Support material and notes", "support", pg.support, { rows: 4 });
  if (p.docs.length) h += note(`${p.docs.length} document(s) saved with this project on the Android phone.`);
  h += `<div class="rowb">${btn("Save", "saveProject", {}, "filled")}${btn("Completed", "completeProject", {}, "outline")}</div>
    <div class="rowb">${btn("Mind map", "projectMindMap", {}, "text ask")}${btn(p.someday ? "Make active" : "Move to Someday", "somedayProject")}${btn("Delete", "deleteProject")}</div>`;
  return h + `</div>`;
}

actions({
  projectItem: (el) => { saveProject(cur()); open({ type: "edit", id: el.dataset.id }); },
  projectAddAction: () => {
    const pg = cur();
    if (!pg.newAction.trim()) return;
    R.upsertItem(M.makeItem({ title: pg.newAction.trim(), kind: "NEXT", projectId: pg.id })); pg.newAction = "";
  },
  toggleUnstick: () => { const pg = cur(); pg.unstickOpen = !pg.unstickOpen; },
  moreStarters: () => { cur().unstickPage++; },
  clearUnstickAdvice: () => { cur().unstickAdvice = null; },
  snoozeThisProject: () => { const pg = cur(); saveProject(pg, { snoozedAt: Date.now() }); pg.unstickOpen = false; },
  addStarter: (el) => {
    const pg = cur(), p = projById(pg.id), d = S.data;
    const s = pg._starters?.[el.dataset.k];
    if (!p || !s) return;
    const matchedCtx = s.context ? d.contexts.find((c) => c.toLowerCase() === s.context.toLowerCase()) ?? null : null;
    R.upsertItem(M.makeItem({
      title: s.title, kind: "NEXT", projectId: p.id, context: matchedCtx, minutes: s.minutes,
      energy: (s.minutes ?? 99) <= 5 ? "low" : null, notes: s.why ?? "",
    }));
    pg.unstickAdded = [...pg.unstickAdded, s.title];
  },
  askUnstick: async () => {
    const pg = cur();
    saveProject(pg);
    const p = projById(pg.id);
    if (!p) return;
    pg.unstickBusy = true; pg.unstickError = null; render();
    try {
      pg.unstickAdvice = await R.ai().unstick(unstickBrief(S.data, p), R.aiContext());
    } catch (e) {
      pg.unstickError = e.message || `Something went wrong asking ${S.data.assistantName}.`;
    } finally {
      pg.unstickBusy = false;
    }
  },
  projectMindMap: () => { const pg = cur(); saveProject(pg); open({ type: "mindmap", scope: { kind: "project", projectId: pg.id } }); },
  saveProject: () => { saveProject(cur()); back(); },
  completeProject: () => {
    const pg = cur(), p = projById(pg.id);
    saveProject(pg, { done: true });
    if (M.on(S.data, "habits")) { const q = randomQuote(); S.celebrate = `Project complete: ${p.title}. “${q.text}”`; }
    back();
  },
  somedayProject: () => { const pg = cur(); saveProject(pg, { someday: !projById(pg.id).someday }); back(); },
  deleteProject: () => { R.deleteProject(cur().id); back(); },
});

// ---------- Checklist editor (with isNew support) and templates ----------

pageInit("checklist", (pg) => {
  const c = S.data.checklists.find((x) => x.id === pg.id) ?? (pg.isNew ? M.makeChecklist({ id: pg.id, name: "" }) : null);
  if (c) Object.assign(pg, { name: c.name, ctype: c.type, frequency: c.frequency, steps: c.steps.join("\n") });
});

function editChecklist(pg) {
  if (!pg.isNew && !S.data.checklists.some((x) => x.id === pg.id)) return null;
  return `<div class="pad">` + field("Name", "name", pg.name, { hint: pg.isNew && !pg.name ? 'Like "Before a trip" or "Sunday reset"' : null }) +
    `<h4>Type</h4>` + chips("ctype", [["me", "For me"], ["followup", "Follow-up on others"]], pg.ctype, false) +
    `<h4>How often</h4>` + chips("frequency", ["Daily", "Weekly", "Monthly", "As needed"].map((f) => [f, f]), pg.frequency, false) +
    field("Steps (one per line)", "steps", pg.steps, { rows: 7 }) +
    `<div class="rowb">${btn("Save", "saveChecklist", {}, "filled")}${btn("Delete", "deleteChecklist")}</div></div>`;
}

actions({
  saveChecklist: () => {
    const pg = cur();
    const existing = S.data.checklists.find((x) => x.id === pg.id) ?? M.makeChecklist({ id: pg.id });
    R.upsertChecklist({ ...existing, name: pg.name.trim() || "Checklist", type: pg.ctype, frequency: pg.frequency,
      steps: pg.steps.split("\n").map((s) => s.trim()).filter(Boolean), ticked: [] });
    back();
  },
  deleteChecklist: () => { R.deleteChecklist(cur().id); back(); },
  addTemplate: (el) => {
    const t = el.dataset.area ? M.areaCheckin(el.dataset.area) : M.CHECKLIST_TEMPLATES.find((x) => x.name === el.dataset.name);
    R.upsertChecklist(M.makeChecklist({ name: t.name, frequency: t.frequency, steps: [...t.steps] }));
  },
});

function templates() {
  const d = S.data;
  const have = new Set(d.checklists.map((c) => c.name.toLowerCase()));
  const tcard = (t, attrs) => card(`<div class="hrow"><b class="grow">${esc(t.name)} · ${esc(t.frequency)}</b>${have.has(t.name.toLowerCase()) ? tag("Added", C.DONE) : btn("Add", "addTemplate", attrs)}</div>
    <small class="muted clamp">${esc(t.steps.join(" · "))}</small>`);
  const areas = [...new Map([...d.horizons.areas, ...Object.keys(M.AREA_CHECKINS)].map((a) => [a.toLowerCase(), a])).values()];
  return `<div class="pad">` + note("Add one, then change the steps to suit you. Each opens in Routines.") +
    header("Reviews and routines", C.NEXT, "▶") + M.CHECKLIST_TEMPLATES.map((t) => tcard(t, { "data-name": t.name })).join("") +
    header("Areas of focus check-ins", C.SOMEDAY, "♡") +
    note("David Allen suggests a regular look at each area of your life you want to keep up. Your own areas from Horizons are included.") +
    areas.map((a) => tcard(M.areaCheckin(a), { "data-area": a })).join("") + `</div>`;
}

// ---------- More sections ----------

function section(pg) {
  const d = S.data;
  const list = (items, empty, checkable = false) => (items.length
    ? `<div class="pad">` + items.map((i) => itemRow(i, { check: checkable || i.kind === "CALENDAR" })).join("") + `</div>`
    : `<div class="pad">${note(empty)}</div>`);
  switch (pg.name) {
    case "Weekly review": return review(pg);
    case "Calendar": return list(d.items.filter((i) => i.kind === "CALENDAR").sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "")),
      "Nothing on the calendar. Only put actions here that must happen on a specific day.");
    case "Someday/Maybe": return someday();
    case "Reference": return reference(pg);
    case "Horizons": return horizons(pg);
    case "Routines & checklists":
    case "Routines": return routines();
    case "Waiting for": return list(d.items.filter((i) => i.kind === "WAITING").sort((a, b) => (a.person ?? "").localeCompare(b.person ?? "")), "Nothing delegated right now.", true);
    case "Done": return list(d.items.filter((i) => i.kind === "DONE").sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0)).slice(0, 200), "Nothing finished yet.");
    case "Fresh start": return freshStart(pg);
    case "Settings": return settings(pg);
    default: return null;
  }
}

function someday() {
  const d = S.data;
  const items = d.items.filter((i) => i.kind === "SOMEDAY"), projects = d.projects.filter((p) => p.someday && !p.done);
  let h = `<div class="pad">`;
  if (!items.length && !projects.length) h += note("Nothing parked. Someday/Maybe is for things you might do, but not now.");
  h += projects.map((p) => `<div class="row"><div class="body tap" data-act="project" data-id="${p.id}">Project: ${esc(p.title)}</div>${btn("Activate", "activateProject", { "data-id": p.id })}</div>`).join("");
  h += items.map((i) => `<div class="row-wrap">${itemRow(i)}${btn("To inbox", "toInbox", { "data-id": i.id }, "text small")}</div>`).join("");
  return h + `</div>`;
}

actions({
  activateProject: (el) => { const p = projById(el.dataset.id); R.upsertProject({ ...p, someday: false }); },
  toInbox: (el) => { const i = byId(el.dataset.id); R.upsertItem({ ...i, kind: "INBOX", date: null }); },
});

function reference(pg) {
  const q = (pg.q ?? "").toLowerCase();
  const list = S.data.items.filter((i) => i.kind === "REFERENCE").filter((i) => !q || i.title.toLowerCase().includes(q) || i.notes.toLowerCase().includes(q))
    .sort((a, b) => a.title.toLowerCase().localeCompare(b.title.toLowerCase()));
  return `<div class="pad"><input type="search" data-bind="q" data-live placeholder="Search reference" value="${esc(pg.q ?? "")}">` +
    (list.length ? list.map((i) => itemRow(i)).join("") : note("No reference items yet.")) + `</div>`;
}

function horizons(pg) {
  const d = S.data, h = d.horizons;
  if (pg.purpose === undefined) Object.assign(pg, { purpose: h.purpose, vision: h.vision, areas: h.areas.join("\n"), goals: h.goals.join("\n") });
  let out = `<div class="pad">` + note("Actions complete projects, which reach goals, which build your vision, which serves your purpose.") +
    field("Purpose: why you're here", "purpose", pg.purpose, { rows: 3 }) +
    field("Vision: where you see yourself in 2 to 5 years", "vision", pg.vision, { rows: 3 }) +
    field("Areas of focus (one per line)", "areas", pg.areas, { rows: 3, hint: "Parts of life to keep up, like health, family, finances" }) +
    field("Goals for the next 12 to 18 months (one per line)", "goals", pg.goals, { rows: 3 }) +
    btn(pg.saved ? "Saved" : "Save", "saveHorizons", {}, "filled") + `<h4>What each goal and area is driving</h4>`;
  for (const name of [...h.goals, ...h.areas]) {
    const ps = M.activeProjects(d).filter((p) => p.horizon === name);
    out += `<h5>${esc(name)}</h5>` + (ps.length ? ps.map((p) => `<div class="small">- ${esc(p.title)}</div>`).join("") : `<small class="warn">No active project</small>`);
  }
  return out + `</div>`;
}

actions({
  saveHorizons: () => {
    const pg = cur();
    const lines = (s) => s.split("\n").map((x) => x.trim()).filter(Boolean);
    R.update((d) => ({ ...d, horizons: { purpose: pg.purpose.trim(), vision: pg.vision.trim(), areas: lines(pg.areas), goals: lines(pg.goals) } }));
    pg.saved = true; setTimeout(() => { pg.saved = false; render(); }, 1500);
  },
});

function routines() {
  const d = S.data;
  let h = `<div class="pad"><div class="rowb">${btn("+ New checklist", "newChecklist", {}, "filled")}${btn("Start from a template", "page", { "data-page": "templates" })}</div>`;
  for (const [type, label] of [["me", "Checklists for me"], ["followup", "Checklists for follow-up"]]) {
    const lists = d.checklists.filter((c) => c.type === type);
    if (!lists.length) continue;
    h += `<h4>${label}</h4>` + lists.map((c) => card(`<div class="hrow"><b class="grow">${esc(c.name)} · ${esc(c.frequency)}</b>${btn("Edit", "editChecklist", { "data-id": c.id })}</div>` +
      c.steps.map((s, i) => `<label class="tick"><input type="checkbox" data-act="tick" data-id="${c.id}" data-i="${i}" ${c.ticked.includes(i) ? "checked" : ""}><span>${esc(s)}</span></label>`).join("") +
      (c.ticked.length ? btn("Reset", "resetChecklist", { "data-id": c.id }) : ""))).join("");
  }
  return h + `</div>`;
}

actions({
  newChecklist: () => open({ type: "checklist", id: M.newId(), isNew: true }),
  editChecklist: (el) => open({ type: "checklist", id: el.dataset.id }),
  tick: (el) => {
    const c = S.data.checklists.find((x) => x.id === el.dataset.id), i = +el.dataset.i;
    R.upsertChecklist({ ...c, ticked: c.ticked.includes(i) ? c.ticked.filter((x) => x !== i) : [...c.ticked, i] });
  },
  resetChecklist: (el) => { const c = S.data.checklists.find((x) => x.id === el.dataset.id); R.upsertChecklist({ ...c, ticked: [] }); },
});

function freshStart(pg) {
  const d = S.data, t = M.todayStr();
  const stale = d.items.filter((i) => i.kind === "NEXT" && M.ageDays(i) > 30).length;
  const past = d.items.filter((i) => i.kind === "CALENDAR" && i.date && i.date < t).length;
  return `<div class="pad"><h2>Fell off the wagon? Everyone does.</h2>
    <p>A fresh start clears the guilt so you can trust your lists again. Nothing is deleted:</p>
    <p>- ${stale} next action(s) untouched for over a month move to Someday/Maybe, to look at when you're ready</p>
    <p>- ${past} calendar item(s) in the past go back to the inbox to decide again</p>
    <p>Then a quick weekly review gets everything current.</p>${quoteCard(11)}
    ${pg.result ? `<p class="ok">Done: ${pg.result[0]} moved to Someday, ${pg.result[1]} back to the inbox.</p>${btn("Start a quick review", "section", { "data-name": "Weekly review" }, "filled")}`
      : btn("Give me a fresh start", "doFreshStart", {}, "filled")}</div>`;
}
actions({ doFreshStart: () => { cur().result = R.freshStart(); } });

// ---------- Weekly review ----------

function review(pg) {
  const step = pg.step ?? -1;
  let h = `<div class="pad">`;
  if (step < 0) {
    h += `<p class="lead">Get clear, get current, get creative. About 30 to 60 minutes.</p>` + quoteCard(3) + reviewBrief(pg) + reviewTrend();
    if (S.apiKey) {
      h += btn(pg.busy ? "Preparing..." : "Add an AI coaching note", "coach", { disabled: pg.busy }, "outline") +
        note("Sends your project, action and goal titles (not notes) to Claude.");
    }
    h += err(pg.error) + (pg.briefing ? card(`<p class="pre">${esc(pg.briefing)}</p>`) : "") + btn("Start the review", "reviewStep", { "data-step": 0 }, "filled");
  } else {
    h += `<small class="kicker">Step ${step + 1} of ${M.WEEKLY_REVIEW_STEPS.length}</small><h2>${esc(M.WEEKLY_REVIEW_STEPS[step])}</h2>` + reviewStepDetail(step);
    if (pg.briefing) h += card(`<p class="pre small">${esc(pg.briefing)}</p>`);
    h += `<div class="rowb">${step > 0 ? btn("Back", "reviewStep", { "data-step": step - 1 }) : ""}
      ${step < M.WEEKLY_REVIEW_STEPS.length - 1 ? btn("Next step", "reviewStep", { "data-step": step + 1 }, "filled") : btn("Finish review", "finishReview", {}, "filled")}</div>`;
  }
  return h + `</div>`;
}

function reviewStepDetail(step) {
  const d = S.data, t = M.todayStr();
  switch (step) {
    case 0: case 1: return `<p>Inbox: ${M.inbox(d).length} item(s).</p>` + M.inbox(d).slice(0, 20).map((i) => itemRow(i, { act: "clarify" })).join("") +
      note("Use the pencil button to capture anything still on your mind.");
    case 2: case 3: {
      const stalled = new Set(M.stalledProjects(d).map((p) => p.id));
      return M.activeProjects(d).map((p) => `<div class="mrow tap ${stalled.has(p.id) ? "warn" : ""}" data-act="project" data-id="${p.id}">${stalled.has(p.id) ? "No next action: " : ""}${esc(p.title)}</div>`).join("");
    }
    case 4: return d.items.filter((i) => i.kind === "NEXT").map((i) => itemRow(i, { check: true })).join("");
    case 5: return d.items.filter((i) => i.kind === "WAITING").map((i) => itemRow(i, { check: true })).join("");
    case 6: { const soon = M.addDays(t, 14); return d.items.filter((i) => i.date && i.date <= soon && i.kind !== "DONE").sort((a, b) => a.date.localeCompare(b.date)).map((i) => itemRow(i)).join(""); }
    case 7: return d.items.filter((i) => i.kind === "SOMEDAY").map((i) => itemRow(i)).join("") +
      d.projects.filter((p) => p.someday && !p.done).map((p) => `<div class="mrow tap" data-act="project" data-id="${p.id}">Project: ${esc(p.title)}</div>`).join("");
    case 8: {
      const list = [...d.horizons.goals, ...d.horizons.areas].map((n) => {
        const c = M.activeProjects(d).filter((p) => p.horizon === n).length;
        return `<p class="${c === 0 ? "warn" : ""}">${esc(n)}: ${c} active project(s)</p>`;
      }).join("");
      const mapBtn = M.activeProjects(d).length ? btn("See it all as a mind map", "openMap", {}, "text ask") : "";
      return list + mapBtn;
    }
    default: return "";
  }
}

function reviewTrend() {
  const d = S.data, log = d.reviewLog.slice(-6);
  if (!log.length) return "";
  const now = M.health(d);
  const row = (label, k, lowerIsBetter = true) => {
    const values = log.map((x) => x[k]);
    const change = now[k] - values[values.length - 1];
    const trend = change === 0 ? "same as last review" : (change < 0) === lowerIsBetter ? "better than last review" : "worse than last review";
    return `<div class="small">${esc(label)}: ${values.join(" → ")}  (now ${now[k]}, ${trend})</div>`;
  };
  return `<h4>Your last ${log.length} review(s)</h4><small class="muted">${log.map((x) => x.date.slice(5)).join("  ")}</small>` +
    row("Inbox", "inbox") + row("Projects with no next action", "stalled") + row("Follow-ups overdue", "followUps") +
    row("Calendar items in the past", "overdue") + row("Actions sitting over a month", "stale") + row("Next actions", "nextActions", false) +
    note("Saved each time you finish a review.");
}

function reviewBrief(pg) {
  const d = S.data, findings = M.reviewBrief(d);
  if (!findings.length) return card(`<p>Your system is in good shape: every project has a next action and nothing is overdue.</p>`, C.DONE, "tint");
  let h = `<h3>Your brief</h3>` + note("Worked out from your lists on this device. Fix things here or during the steps.");
  const colors = { INBOX: C.INBOX, STALLED: M.PROJECT_COLOR, QUIET: STUCK_COLOR, UNSERVED: M.PROJECT_COLOR, OVERDUE: C.CALENDAR, FOLLOW_UP: C.WAITING, VAGUE: C.NEXT, STALE: C.NEXT };
  const types = [...new Set(findings.map((f) => f.type))];
  for (const type of types) {
    const list = findings.filter((f) => f.type === type);
    const isProj = type === "STALLED" || type === "UNSERVED" || type === "QUIET";
    h += header(M.FINDING[type], colors[type], isProj ? M.PROJECT_ICON : "▶", type === "INBOX" ? null : list.length);
    if (type === "VAGUE" && S.apiKey) h += btn(pg.sharpening ? "Sharpening..." : "Sharpen these with AI", "sharpen", { disabled: pg.sharpening }, "outline") + err(pg.sharpenError);
    for (const f of list.slice(0, 15)) {
      const item = f.itemId ? byId(f.itemId) : null;
      let fix = "";
      if (type === "INBOX") {
        const first = M.inbox(d)[0], r = M.toReview(d)[0];
        fix = first ? btn("Clarify now", "clarify", { "data-id": first.id }) : r ? btn("Review suggestions", "clarify", { "data-id": r.id }) : "";
      } else if (type === "STALLED") fix = btn("Add a next action", "project", { "data-id": f.projectId });
      else if (type === "QUIET") fix = btn("Get unstuck ideas", "project", { "data-id": f.projectId });
      else if (type === "OVERDUE" && item) fix = btn("Done", "doneOne", { "data-id": item.id }) + btn("Move to today", "fixToday", { "data-id": item.id });
      else if (type === "FOLLOW_UP" && item) fix = btn("Add follow-up to agenda", "fixFollowUp", { "data-id": item.id }) + btn("Received", "doneOne", { "data-id": item.id });
      else if (type === "VAGUE" && item) {
        const better = pg.rewrites?.[item.id];
        fix = better && better !== item.title ? btn("Use: " + better, "useRewrite", { "data-id": item.id }) : btn("Reword", "edit", { "data-id": item.id });
      } else if (type === "STALE" && item) fix = btn("Move to Someday", "toSomeday", { "data-id": item.id }) + btn("Still on", "stillOn", { "data-id": item.id });
      else if (type === "UNSERVED") fix = btn("Add a project", "fixUnserved", { "data-name": f.text });
      h += `<div class="finding"><div>${esc(f.text)}</div><div class="rowb">${fix}</div></div>`;
    }
    if (list.length > 15) h += note(`and ${list.length - 15} more`);
  }
  return h;
}

actions({
  reviewStep: (el) => { cur().step = +el.dataset.step; toTop(); },
  finishReview: () => { R.markReviewed(); back(); },
  coach: async () => {
    const pg = cur();
    pg.busy = true; pg.error = null; render();
    try { pg.briefing = await R.ai().reviewSummary(M.reviewSnapshot(S.data, M.todayStr())); }
    catch (e) { pg.error = e.message || "Something went wrong asking the AI."; }
    finally { pg.busy = false; }
  },
  sharpen: async () => {
    const pg = cur();
    const list = M.reviewBrief(S.data).filter((f) => f.type === "VAGUE");
    pg.sharpening = true; pg.sharpenError = null; render();
    try {
      const out = await R.ai().sharpen(list.map((f) => f.text), R.aiContext());
      pg.rewrites = Object.fromEntries(list.map((f, i) => [f.itemId, out[i]]));
    } catch (e) { pg.sharpenError = e.message || "Something went wrong asking the AI."; }
    finally { pg.sharpening = false; }
  },
  useRewrite: (el) => {
    const pg = cur(), item = byId(el.dataset.id), better = pg.rewrites[item.id];
    R.upsertItem({ ...item, title: better, notes: item.notes.trim() ? item.notes : item.title, captured: item.captured ?? item.title });
  },
  fixToday: (el) => { const i = byId(el.dataset.id); R.upsertItem({ ...i, date: M.todayStr() }); },
  fixFollowUp: (el) => {
    const i = byId(el.dataset.id);
    R.upsertItem(M.makeItem({ title: "Follow up: " + i.title, kind: "NEXT", context: "Agendas", person: i.person, projectId: i.projectId }));
    R.upsertItem({ ...i, date: M.addDays(M.todayStr(), 7) });
  },
  stillOn: (el) => { const i = byId(el.dataset.id); R.upsertItem({ ...i, createdAt: Date.now() }); },
  fixUnserved: (el) => { const p = M.makeProject({ title: "New project for " + el.dataset.name, horizon: el.dataset.name }); R.upsertProject(p); open({ type: "project", id: p.id }); },
});

// ---------- Settings (including Sage's voice picker, speed, pitch, and Ask silence pause) ----------

const PRICE_IN = 4.0, PRICE_OUT = 20.0;

function voiceSettingsHtml(pg, d) {
  let h = `<h4>${esc(d.assistantName)}'s voice</h4>`;
  if (!canSpeak) return h + note("Speech output isn't available in this browser.");
  const list = usableVoices();
  const currentVoice = chooseVoice();
  const currentId = VoicePrefs.voice() || (currentVoice ? (currentVoice.voiceURI || currentVoice.name) : null);
  const mine = list.filter((v) => v.isMine);
  const shown = pg.showAllVoices || mine.length < 3 ? list : mine;

  h += note(`Tap a voice to hear it. The one you pick is used whenever ${d.assistantName} talks.`);
  if (!list.length) {
    h += note("Voices are still loading, or this browser has none installed yet.");
  } else {
    h += `<div class="chips">` + shown.map((v) =>
      `<button class="chip ${currentId === v.id || currentId === v.voice.name ? "on" : ""}" data-act="pickVoice" data-val="${esc(v.id)}">${esc(v.label)}</button>`
    ).join("") + `</div>`;
    if (shown.length < list.length) h += btn(`Show other accents (${list.length - shown.length})`, "showAllVoices");
  }

  const rate = pg.vRate ?? VoicePrefs.rate();
  const pitch = pg.vPitch ?? VoicePrefs.pitch();
  const pause = pg.vPause ?? VoicePrefs.pause();

  h += `<div class="vslider"><b>Speed</b><div class="srow"><small>Slower</small><input type="range" min="0.7" max="1.4" step="0.05" data-bind="vRate" data-change-act="saveVoiceRate" value="${rate}"><small>Faster</small></div></div>`;
  h += `<div class="vslider"><b>Pitch</b><div class="srow"><small>Lower</small><input type="range" min="0.8" max="1.25" step="0.05" data-bind="vPitch" data-change-act="saveVoicePitch" value="${pitch}"><small>Higher</small></div></div>`;
  h += `<div class="vslider"><b>When you talk to ${esc(d.assistantName)}, wait ${Number(pause).toFixed(1)} seconds of quiet before sending</b><div class="srow"><small>Sooner</small><input type="range" min="2" max="8" step="0.5" data-bind="vPause" data-change-act="saveVoicePause" value="${pause}"><small>Later</small></div></div>`;
  h += `<div class="rowb">${btn("Play sample", "playVoiceSample", {}, "outline")}${btn("Reset", "resetVoice")}</div>`;
  return h;
}

function playSample() {
  const name = S.data.assistantName;
  speaker.say(`Hi, I'm ${name}. Your inbox has three things in it. Want to go through them together?`);
}

function accountHtml(pg) {
  if (!sync.mode) return "";
  let h = `<h4>Account${sync.mode === "test" ? " (test)" : ""}</h4>`;
  if (sync.ask) return h + note("The lists on this device belong to a different account. What should happen to them?") +
    `<div class="rowb">${btn("Add them to this account", "syncCombine", {}, "outline")}${btn("Use only this account's lists", "syncReplace", {}, "outline")}${btn("Cancel", "syncSignOut")}</div>`;
  if (!sync.session) return h + note("Sign in to keep the same lists on your phone and the web. It's optional: without it, your lists stay in this browser. The person who runs this app is able to open synced lists.") +
    btn("Sign in with Google", "syncSignIn", {}, "filled") + err(sync.error);
  const when = sync.lastSync ? `Last synced at ${new Date(sync.lastSync).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.` : "";
  h += note(`Signed in as ${sync.session.email}. ${sync.busy ? "Syncing..." : when}`) + note("Your Claude key, places and unsorted dictation stay on this device.");
  if (pg.leaving) return h + note("Keep your lists on this device after signing out?") +
    `<div class="rowb">${btn("Keep them here", "syncSignOut", {}, "outline")}${btn("Remove them from here", "syncSignOutRemove", {}, "outline")}${btn("Cancel", "syncStay")}</div>`;
  return h + `<div class="rowb">${btn("Sync now", "syncNow", { disabled: sync.busy }, "filled")}${btn("Sign out", "syncLeave")}</div>` + err(sync.error) +
    (beforeCopy() ? btn("Download the lists from before syncing", "syncBefore") : "");
}

function settings(pg) {
  const d = S.data;
  if (pg.key === undefined) Object.assign(pg, { key: S.apiKey, contexts: d.contexts.join(", "), myName: d.myName });
  let h = `<div class="pad">` + accountHtml(pg) + `<h4>AI</h4>` +
    note("Paste a Claude API key from console.anthropic.com. It stays on this device. AI suggestions send the item you're clarifying to Claude.") +
    field("Claude API key", "key", pg.key, { type: "password" }) +
    `<div class="rowb">${btn(pg.keySaved ? "Saved" : "Save key", "saveKey", {}, "filled")}${btn("Remove", "removeKey")}</div>`;

  h += `<h4>Your assistant</h4>` + note(`Pick a short name. You'll see an "Ask ${d.assistantName}" button on the capture screen and a ☺ button at the top of every page. Ask about your day or your lists, or ask it to reorganize things; it always shows changes before making them.`) +
    `<div class="chips">` + M.ASSISTANT_NAMES.map((n) => `<button class="chip ${d.assistantName === n ? "on" : ""}" data-act="setAssistant" data-val="${n}">${n}</button>`).join("") + `</div>`;

  h += voiceSettingsHtml(pg, d);

  h += `<h4>Quick capture</h4>` + homeScreenHelp();

  h += `<h4>Extras</h4>` + [
    ["quotes", "Quotes here and there"],
    ["habits", "Streaks, points and levels"],
    ["nudges", "Gentle nudges (do this one, 3-week check, stuck projects, motivation)"],
    ["mapoffer", `Now and then, ${d.assistantName} offers to draw your projects as a mind map`],
  ].map(([k, label]) => `<label class="switch"><span>${esc(label)}</span><input type="checkbox" data-act="switch" data-key="${k}" ${M.on(d, k) ? "checked" : ""}><i></i></label>`).join("") +
    btn("Run the first-time setup again", "page", { "data-page": "setup" });

  h += `<h4>Your name</h4>` + note("Helps the AI tell which actions in meeting notes are yours.") +
    `<div class="inline-add"><input data-bind="myName" placeholder="Name" value="${esc(pg.myName)}">${btn("Save", "saveName")}</div>`;

  h += usageLog() + aiRatesNote();

  h += `<h4>What the AI has learned from you</h4>` + note(d.lessons.length === 0
    ? "Nothing yet. When you change an AI suggestion, the app remembers the change (up to 20) and sends it with later requests."
    : `${d.lessons.length} correction(s) remembered and sent with AI requests, newest last:`) +
    d.lessons.slice(-5).map((l) => `<div class="small muted">- ${esc(l)}</div>`).join("") + (d.lessons.length ? btn("Forget them all", "forgetLessons") : "");

  h += `<h4>Contexts</h4>` + field("Your contexts, separated by commas", "contexts", pg.contexts, { rows: 2 }) + btn("Save contexts", "saveContexts", {}, "filled");

  const kb = Math.floor(R.exportJson().length / 1024) + 1;
  h += `<h4>Backup</h4>` + note(`Your lists are saved on this device (${kb} KB). Export a copy now and then, for example to Google Drive or iCloud Drive. The file works with the Android app too.`) +
    `<div class="rowb">${btn("Export", "exportData", {}, "outline")}${btn("Import", "importData", {}, "outline")}</div>` +
    note(S.sync ? "Import adds anything in the file that's missing here. It doesn't replace your synced lists." : "Import replaces everything in the app with the file's contents.") + err(pg.backupError) + (pg.backupOk ? `<p class="ok">${esc(pg.backupOk)}</p>` : "");
  return h + `</div>`;
}

export function homeScreenHelp() {
  const rows = [
    ["Home-screen icon", isIOS ? "In Safari, tap the Share button ⬆︎, then Add to Home Screen. The app then opens full screen, like any other app." : "In your browser's menu, choose Install app or Add to Home screen."],
    ["Talk instead of typing", "Tap the ✎ pencil, then Record (speak). If that doesn't work on your device, tap the microphone on your keyboard and talk."],
    ["Snap a note", "On the Inbox, Snap a note takes a photo of a handwritten list or a whiteboard, and the AI turns it into actions."],
  ];
  return rows.map(([t, d]) => `<div class="help"><b style="color:${C.CALENDAR}">${esc(t)}</b><small>${esc(d)}</small></div>`).join("");
}

function usageLog() {
  const d = S.data;
  let h = `<h4>AI usage</h4>`;
  if (!Object.keys(d.usage).length) return h + note("No AI calls yet. Each call is logged here with its size, so you can see what the AI costs.");
  const months = [...new Set(Object.keys(d.usage).map((k) => k.split("|")[0]))].sort().reverse().slice(0, 3);
  for (const m of months) {
    const rows = Object.entries(d.usage).filter(([k]) => k.startsWith(m + "|"));
    const cost = rows.reduce((a, [, v]) => a + ((v[1] ?? 0) * PRICE_IN + (v[2] ?? 0) * PRICE_OUT + (v[3] ?? 0) * 0.2 + (v[4] ?? 0) * 5.0) / 1_000_000, 0);
    h += `<b class="small">${m}: about US$${cost.toFixed(2)}</b>` + rows.map(([k, v]) => `<div class="small">${esc(k.split("|")[1])}: ${v[0] ?? 0} call(s), ${Math.floor((v[1] ?? 0) / 1000)}k in, ${Math.floor((v[2] ?? 0) / 1000)}k out${(v[3] ?? 0) > 0 ? `, ${Math.floor(v[3] / 1000)}k from cache` : ""}</div>`).join("");
  }
  return h + note("Estimate at list price ($4 in / $20 out per million tokens; cached input $0.20). Your Anthropic console shows the exact bill.");
}

function aiRatesNote() {
  const d = S.data, all = M.aiRates(d);
  let h = `<h4>How the AI's suggestions turn out</h4>`;
  if (all.total === 0) return h + note("Nothing yet. Each time you accept, change or turn down an AI suggestion, it's counted here.");
  const line = (label, r) => `${label}: ${r.total} suggestion(s), ${r.pct(r.accepted)}% accepted as is, ${r.pct(r.edited)}% changed, ${r.pct(r.rejected)}% turned down`;
  const month = M.aiRates(d, M.todayStr().slice(0, 7));
  return h + (month.total ? `<div class="small">${line("This month", month)}</div>` : "") + `<div class="small">${line("All time", all)}</div>`;
}

actions({
  syncSignIn: () => signIn(),
  syncNow: () => syncNow(),
  syncLeave: () => { cur().leaving = true; },
  syncStay: () => { cur().leaving = false; },
  syncSignOut: () => { cur().leaving = false; signOut(false); },
  syncSignOutRemove: () => { cur().leaving = false; signOut(true); },
  syncCombine: () => answerOwner(true),
  syncReplace: () => answerOwner(false),
  syncBefore: async () => { await saveFile("gtd-before-syncing.json", beforeCopy()); },
  saveKey: () => { const pg = cur(); R.setApiKey(pg.key); pg.keySaved = true; setTimeout(() => { pg.keySaved = false; render(); }, 1500); },
  removeKey: () => { cur().key = ""; R.setApiKey(""); },
  setAssistant: (el) => R.update((d) => ({ ...d, assistantName: el.dataset.val })),
  pickVoice: (el) => { VoicePrefs.setVoice(el.dataset.val); playSample(); },
  showAllVoices: () => { cur().showAllVoices = true; },
  saveVoiceRate: (el) => { VoicePrefs.setRate(+el.value); playSample(); },
  saveVoicePitch: (el) => { VoicePrefs.setPitch(+el.value); playSample(); },
  saveVoicePause: (el) => { VoicePrefs.setPause(+el.value); },
  playVoiceSample: () => playSample(),
  resetVoice: () => { const pg = cur(); VoicePrefs.reset(); pg.vRate = 1.0; pg.vPitch = 1.0; playSample(); },
  switch: (el) => R.setSwitch(el.dataset.key, el.checked),
  saveName: () => R.update((d) => ({ ...d, myName: cur().myName.trim() })),
  forgetLessons: () => R.forgetLessons(),
  saveContexts: () => {
    const list = [...new Set(cur().contexts.split(",").map((s) => s.trim()).filter(Boolean))];
    if (list.length) R.update((d) => ({ ...d, contexts: list }));
  },
  exportData: async () => { await saveFile(`gtd-backup-${M.todayStr()}.json`, R.exportJson()); },
  importData: () => document.getElementById("importInput").click(),
});

// ---------- Brain dump ----------

const BRAIN_JOB = "Sorting your brain dump";
const SWEEP_JOB = "Sorting your mind sweep";

pageInit("mindsweep", (pg) => { pg.text = S.data.drafts.brain ?? ""; });

function mindsweep(pg) {
  const busy = S.working.includes(BRAIN_JOB);
  const words = pg.text.split(/\s+/).filter(Boolean).length;
  let h = `<div class="pad"><p>Empty your head. Talk about everything that has your attention: work, home, people, money, ideas. Ramble as long as you like; pauses are fine.</p>
    <small style="color:${C.SOMEDAY}">Prefer to be prompted area by area? Use Guided mind sweep on the Inbox.</small>
    <div class="hrow">${pg.listening ? btn("Stop", "stopBrain", {}, "outline") + `<b class="listening">Listening...</b>` : btn(pg.text.trim() ? "Keep talking" : "Start talking", "listenBrain", {}, "filled") + (pg.text.trim() ? `<b class="warn">NOT listening</b>` : "")}</div>
    <p class="partial" data-partial>${esc(pg.partial ?? "")}</p>
    ${field("What you said (you can type or fix it here)", "text", pg.text, { rows: 9 })}
    ${sensitiveWarning(pg.text)}<small data-count="text">${words ? words + " words" : ""}</small>${err(pg.error)}${micHint()}`;
  if (busy) h += `<p style="color:${C.REVIEW}">Sorting this in the background. You can leave this page.</p>`;
  if (S.apiKey) {
    h += btn(busy ? "Finding actions..." : "Find the actions with AI", "brainAi", { disabled: busy, "data-needs": "text" }, "filled") +
      note("Sends what you said to Claude. Results go to the review queue; nothing is filed until you accept it.");
  }
  h += btn("Just add each sentence to the inbox", "brainPlain", { "data-needs": "text", disabled: busy || !pg.text.trim() });
  if (pg.text.trim() && !busy) h += btn("Clear and start over", "brainClear");
  return h + `</div>`;
}

let draftTimer = null;
function saveDraftSoon(key, text) { clearTimeout(draftTimer); draftTimer = setTimeout(() => R.setDraft(key, text), 600); }

actions({
  listenBrain: () => { const pg = cur(); listen((p) => { pg.text = pg.text.trim() ? pg.text + " " + p : p; saveDraftSoon("brain", pg.text); }); },
  stopBrain: () => { stopListening(); R.setDraft("brain", cur().text); },
  brainAi: () => {
    stopListening();
    const dump = cur().text;
    if (!dump.trim()) return;
    R.setDraft("brain", dump);
    R.runBackground(BRAIN_JOB, async () => {
      const ps = await R.ai().extract("a spoken brain dump (speech-to-text, so expect some wrong words)", dump, [], R.aiContext());
      R.addProposals(ps, `Brain dump ${M.todayStr()}`);
      if (S.data.drafts.brain === dump) R.setDraft("brain", "");
      return ps.length ? `Found ${ps.length} action(s) in your brain dump. They're at the top of your Inbox.` : "Your brain dump was sorted, but no actions were found. Your text is still saved.";
    });
    home("INBOX");
  },
  brainPlain: () => {
    stopListening();
    R.capture(cur().text.split(/(?<=[.!?])\s+|\n/).join("\n")); R.setDraft("brain", ""); home("INBOX");
  },
  brainClear: () => { cur().text = ""; R.setDraft("brain", ""); },
});

// ---------- Actions from documents ----------

function documents(pg) {
  const files = pg.files ?? [];
  let h = `<div class="pad"><p>Pick meeting minutes, notes, PDFs, Word files or photos of a whiteboard. You can pick several at once.</p>
    ${btn("Pick files", "pickDocs", {}, "outline")}` +
    files.map((f, i) => card(`<div class="hrow"><span class="grow">${esc(f.name)}</span>${btn("Remove", "removeDoc", { "data-i": i })}</div>`, C.REFERENCE, "tint")).join("") +
    field("What are these? (optional)", "about", pg.about ?? "", { hint: "For example: minutes from the November team meetings" }) + err(pg.error);
  if (!S.apiKey) h += noKey("read documents with AI");
  else h += btn("Find the actions with AI", "docsAi", { disabled: !files.length }, "filled") + note("Sends the files to Claude. Results go to the review queue at the top of the Inbox.");
  return h + `</div>`;
}

actions({
  pickDocs: () => document.getElementById("docsInput").click(),
  removeDoc: (el) => { const pg = cur(); pg.files = pg.files.filter((_, i) => i !== +el.dataset.i); },
  docsAi: () => {
    const pg = cur();
    const picked = pg.files ?? [];
    const what = (pg.about ?? "").trim() || "documents";
    R.runBackground("Reading your documents", async () => {
      const files = [];
      for (const f of picked) files.push(await readAttachment(f));
      const total = files.reduce((a, f) => a + (f.base64?.length ?? 0) * 0.75 + (f.text?.length ?? 0), 0);
      if (total > MAX_FILE_BYTES) throw new Error("That's too much for one go. Try fewer files.");
      const ps = await R.ai().extract(what, null, files, R.aiContext());
      R.addProposals(ps, (picked.length === 1 ? picked[0].name : `${picked.length} documents`).slice(0, 40));
      return ps.length ? `Found ${ps.length} action(s) in your documents. They're at the top of your Inbox.` : "No actions found in your documents.";
    });
    home("INBOX");
  },
});

// ---------- Guided mind sweep ----------

const decodeAnswers = (s) => { try { return s ? JSON.parse(s) : {}; } catch { return {}; } };
const encodeAnswers = (a) => (Object.values(a).every((v) => !v.trim()) ? "" : JSON.stringify(Object.fromEntries(Object.entries(a).filter(([, v]) => v.trim()))));

pageInit("sweep", (pg) => {
  const saved = decodeAnswers(S.data.drafts.sweep);
  Object.assign(pg, { answers: saved, phase: Object.keys(saved).length ? "end" : "setup", index: 0, skipped: [], readAloud: true, editing: null });
});

const sweepList = (pg) => M.sweepAreas(S.data).filter((a) => !pg.skipped.includes(a.name));

function sweep(pg) {
  const all = M.sweepAreas(S.data);
  const areas = sweepList(pg);
  let h = `<div class="pad">`;
  if (pg.phase === "setup") {
    h += `<h2>A guided mind sweep</h2><p>Go through your life one area at a time. The app asks, you talk, and nothing is filed until you review it. About 15 to 30 minutes. Untick anything you want to skip today.</p>` +
      all.map((a) => `<label class="tick"><input type="checkbox" data-act="sweepSkip" data-name="${esc(a.name)}" ${pg.skipped.includes(a.name) ? "" : "checked"}><span><b>${esc(a.name)}</b><small class="muted clamp">${esc(a.prompt)}</small></span></label>`).join("") +
      toggle("Read the prompts aloud", "readAloud", pg.readAloud);
    if (pg.editing == null) h += btn("Change the prompts", "sweepEdit");
    else {
      h += note("One area per paragraph, written as Area: prompt. Delete a paragraph to remove an area.") +
        `<textarea data-bind="editing" rows="10">${esc(pg.editing)}</textarea><div class="rowb">${btn("Save prompts", "sweepSavePrompts")}${btn("Back to the default prompts", "sweepDefaultPrompts")}</div>`;
    }
    h += btn("Start", "sweepStart", { disabled: !areas.length }, "filled") + err(pg.error);
  } else if (pg.phase === "run") {
    const a = areas[pg.index];
    h += `<div class="meter"><i style="width:${((pg.index + 1) / areas.length) * 100}%;background:${C.SOMEDAY}"></i></div>
      <small class="kicker">${pg.index + 1} of ${areas.length}</small><h2 style="color:${C.SOMEDAY}">${esc(a.name)}</h2><p class="lead">${esc(a.prompt)}</p>
      <b class="small ${pg.listening ? "listening" : "muted"}">${pg.speaking ? "Reading the prompt..." : pg.listening ? "Listening... take your time" : "Paused"}</b>
      <p class="partial" data-partial>${esc(pg.partial ?? "")}</p>
      <label class="field"><span>What you said</span><textarea data-bind="answer" rows="5">${esc(pg.answers[a.name] ?? "")}</textarea></label>
      ${sensitiveWarning(pg.answers[a.name])}${err(pg.error)}${micHint()}
      <div class="rowb">${btn(pg.index === areas.length - 1 ? "Finish" : "Next area", "sweepGo", { "data-to": pg.index + 1 }, "filled")}
      ${pg.listening ? btn("Pause", "stopListening") : btn("Listen", "sweepListen")}${pg.index > 0 ? btn("Back", "sweepGo", { "data-to": pg.index - 1 }) : ""}</div>
      ${btn("Stop here and sort what I've said", "sweepGo", { "data-to": areas.length })}`;
  } else {
    const said = Object.entries(pg.answers).filter(([, v]) => v.trim());
    const busy = S.working.includes(SWEEP_JOB);
    h += `<h2>Nice. Your head should feel a little lighter.</h2><p>You talked about ${said.length} area(s). This is saved until it's sorted.</p>` +
      said.map(([n, a]) => `<h5 style="color:${C.SOMEDAY}">${esc(n)}</h5><p class="small">${esc(a)}</p>`).join("") + err(pg.error);
    if (busy) h += `<p style="color:${C.REVIEW}">Sorting this in the background. You can leave this page.</p>`;
    if (S.apiKey) h += btn(busy ? "Sorting..." : "Sort it all with AI", "sweepAi", { disabled: !said.length || busy }, "filled");
    h += btn("Just add each sentence to the inbox", "sweepPlain", { disabled: !said.length || busy });
    if (!busy) h += btn("Start a new sweep", "sweepNew");
  }
  return h + `</div>`;
}

function sweepAsk(pg) {
  const a = sweepList(pg)[pg.index];
  if (!a) return;
  stopListening();
  const go = () => {
    pg.speaking = false;
    if (pg.phase === "run" && cur() === pg) {
      listen((p) => {
        const cur2 = sweepList(pg)[pg.index];
        if (cur2) { pg.answers[cur2.name] = [pg.answers[cur2.name], p].filter((x) => x && x.trim()).join(" "); R.setDraft("sweep", encodeAnswers(pg.answers)); }
      }, pg);
    }
  };
  if (pg.readAloud) { pg.speaking = true; speaker.say(a.prompt, () => { go(); render(); }); } else go();
}

actions({
  sweepSkip: (el) => { const pg = cur(), n = el.dataset.name; pg.skipped = pg.skipped.includes(n) ? pg.skipped.filter((x) => x !== n) : [...pg.skipped, n]; },
  sweepEdit: () => { cur().editing = M.sweepAreas(S.data).map((a) => `${a.name}: ${a.prompt}`).join("\n\n"); },
  sweepSavePrompts: () => {
    const pg = cur();
    const lines = pg.editing.split(/\n\s*\n/).map((s) => s.replace(/\n/g, " ").trim()).filter((s) => s.includes(":"));
    R.update((d) => ({ ...d, sweepPrompts: lines })); pg.editing = null;
  },
  sweepDefaultPrompts: () => { R.update((d) => ({ ...d, sweepPrompts: [] })); cur().editing = null; },
  sweepStart: () => { const pg = cur(); pg.phase = "run"; pg.index = 0; sweepAsk(pg); },
  sweepListen: () => { const pg = cur(); const save = pg.readAloud; pg.readAloud = false; sweepAsk(pg); pg.readAloud = save; },
  sweepGo: (el) => {
    const pg = cur(), to = +el.dataset.to;
    speaker.stop(); stopListening(); pg.partial = "";
    if (to >= sweepList(pg).length) pg.phase = "end"; else { pg.index = to; sweepAsk(pg); }
    toTop();
  },
  sweepAi: () => {
    const pg = cur();
    const all = M.sweepAreas(S.data);
    const said = Object.entries(pg.answers).filter(([, v]) => v.trim());
    const snapshot = encodeAnswers(pg.answers);
    const text = said.map(([n, a]) => { const p = all.find((x) => x.name === n)?.prompt; return n + (p ? ` (asked: ${p})` : "") + "\n" + a; }).join("\n\n");
    R.setDraft("sweep", snapshot);
    R.runBackground(SWEEP_JOB, async () => {
      const ps = await R.ai().extract("a guided mind sweep, answered by voice area by area (speech-to-text, so expect some wrong words)", text, [], R.aiContext());
      R.addProposals(ps, `Mind sweep ${M.todayStr()}`);
      if (S.data.drafts.sweep === snapshot) R.setDraft("sweep", "");
      return `Found ${ps.length} action(s) in your mind sweep. They're at the top of your Inbox.`;
    });
    home("INBOX");
  },
  sweepPlain: () => {
    const pg = cur();
    R.capture(Object.values(pg.answers).filter((v) => v.trim()).map((v) => v.split(/(?<=[.!?])\s+/).join("\n")).join("\n"));
    R.setDraft("sweep", ""); home("INBOX");
  },
  sweepNew: () => { const pg = cur(); pg.answers = {}; R.setDraft("sweep", ""); pg.phase = "setup"; pg.index = 0; },
});

document.addEventListener("input", (e) => {
  if (e.target.dataset?.bind !== "answer") return;
  const pg = cur();
  const a = sweepList(pg)[pg.index];
  if (a) { pg.answers[a.name] = e.target.value; saveDraftSoon("sweep", encodeAnswers(pg.answers)); }
});
document.addEventListener("input", (e) => {
  if (e.target.dataset?.bind === "text" && cur()?.type === "mindsweep") saveDraftSoon("brain", e.target.value);
});

// ---------- Help me do this ----------

pageInit("assist", (pg) => { Object.assign(pg, { turns: [], history: [], input: "" }); });

const HELP_CHIPS = [
  ["Draft an email", "Draft the email for this, ready to send."],
  ["Draft a text message", "Draft a short text message for this."],
  ["Draft a document", "Draft the document or outline this needs."],
  ["Talk it through", "I'm not sure how to handle this. Help me think it through, one question at a time."],
  ["Break it down", "This feels too big. Break it into small next physical actions."],
];

function assist(pg) {
  const item = byId(pg.id);
  if (!item) return null;
  if (!S.apiKey) return `<div class="pad">${noKey("use the assistant")}</div>`;
  const project = M.projectFor(S.data, item);
  let h = `<div class="pad chat">` + card(`<small style="color:${C.NEXT}">Next action</small><h3>${esc(item.title)}</h3>${project ? `<small style="color:${M.PROJECT_COLOR}">Project: ${esc(project.title)}</small>` : ""}`, C.NEXT, "tint");
  if (!pg.turns.length) h += `<h4>What would help?</h4><div class="chips">` + HELP_CHIPS.map(([l], i) => `<button class="chip" data-act="helpChip" data-i="${i}">${esc(l)}</button>`).join("") + `</div>`;
  h += pg.turns.map((t) => `<div class="bubble ${t.me ? "me" : "them"}">${esc(t.text)}</div>`).join("");
  if (pg.busy) h += `<p style="color:${C.SOMEDAY}">Thinking...</p>`;
  h += err(pg.error);
  if (pg.found != null) h += `<p class="ok">Added ${pg.found} suggestion(s) to the top of your Inbox.</p>`;
  if (pg.turns.some((t) => !t.me)) {
    h += `<div class="rowb wrap">${btn(pg.copied ? "Copied" : "Copy", "helpCopy")}${btn("Send...", "helpShare")}${btn("Turn into next actions", "helpExtract", { disabled: pg.busy })}${btn("Mark done", "helpDone")}</div>`;
  }
  if (pg.turns.length >= 20) h += note("Long chats cost more, since each reply re-reads the conversation (cached at a discount). For a new topic, go back and start fresh.");
  h += `<div data-autoscroll></div></div><div class="composer"><textarea data-bind="input" rows="2" placeholder="Ask or add details">${esc(pg.input)}</textarea>${btn("Send", "helpSend", { "data-needs": "input", disabled: pg.busy || !pg.input.trim() }, "filled")}</div>`;
  return h;
}

async function helpSend(pg, text) {
  if (!text.trim() || pg.busy) return;
  const item = byId(pg.id), project = M.projectFor(S.data, item);
  let about = `My next action: ${item.title}.`;
  if (item.notes.trim() && item.notes !== item.title) about += ` Notes: ${item.notes.slice(0, 1500)}.`;
  if (project) about += ` It's part of my project "${project.title}"` + (project.outcome.trim() ? ` (done means: ${project.outcome}).` : ".");
  if (item.person) about += ` Person involved: ${item.person}.`;
  const message = pg.turns.length === 0 ? `${about}\n\n${text}` : text;
  pg.turns.push({ me: true, text }); pg.input = ""; pg.busy = true; pg.error = null; render();
  try {
    const [reply, history] = await R.ai().chat(A.helpSystem(R.aiContext()), pg.history, message);
    pg.history = history; pg.turns.push({ me: false, text: reply });
  } catch (e) { pg.error = e.message || "Something went wrong asking the AI."; pg.turns.pop(); pg.input = text; }
  finally { pg.busy = false; }
}

actions({
  helpChip: (el) => helpSend(cur(), HELP_CHIPS[+el.dataset.i][1]),
  helpSend: () => { const pg = cur(); return helpSend(pg, pg.input); },
  helpCopy: async () => { const pg = cur(); const last = [...pg.turns].reverse().find((t) => !t.me); if (await copyText(last.text)) { pg.copied = true; setTimeout(() => { pg.copied = false; render(); }, 1500); } },
  helpShare: () => { const last = [...cur().turns].reverse().find((t) => !t.me); return shareText(last.text); },
  helpExtract: async () => {
    const pg = cur(), item = byId(pg.id);
    pg.busy = true; render();
    try {
      const transcript = pg.turns.map((t) => (t.me ? "Me: " : "Assistant: ") + t.text).join("\n\n");
      const ps = await R.ai().extract(`a conversation with my assistant about this next action: ${item.title}. List only the actions I still need to take`, transcript, [], R.aiContext());
      R.addProposals(ps, "Assistant"); pg.found = ps.length;
    } catch (e) { pg.error = e.message || "Something went wrong."; }
    finally { pg.busy = false; }
  },
  helpDone: () => { R.complete(byId(cur().id)); back(); },
});

// ---------- Ask the assistant (with persistent history, mind maps, adjustable pause, and queuing) ----------

const AskHistory = {
  exchanges: [],
  lastAt: 0,
  fresh() { if (Date.now() - this.lastAt > 30 * 60_000) this.exchanges = []; },
};

pageInit("ask", (pg) => {
  AskHistory.fresh();
  Object.assign(pg, { input: "", speakReplies: true, queued: "", waitedLong: false });
  if (pg.listen && S.apiKey) setTimeout(() => askListen(pg), 100);
});

function ask(pg) {
  const d = S.data, name = d.assistantName;
  if (!S.apiKey) return `<div class="pad"><p>Add your Claude API key in More > Settings so ${esc(name)} can answer.</p></div>`;
  const exchanges = AskHistory.exchanges;
  let h = `<div class="pad chat">`;
  if (!exchanges.length) {
    h += `<h3 style="color:${M.ASK_COLOR}">Ask ${esc(name)}</h3>` +
      note(`Ask about your day or your lists, or ask for a change. For example: "What should I do next?", "What am I waiting on from Sam?", "Move all my John items to Mary.", "Make me a mind map of the car."`);
  }
  exchanges.forEach((e, i) => {
    const waitingText = pg.waitedLong ? "Still working on it. Bigger changes take a little longer..." : "Thinking...";
    h += `<div class="bubble me">${esc(e.question)}</div><div class="bubble ask ${e.failed ? "failed" : ""}">${esc(e.answer ?? waitingText)}`;
    if (e.map) {
      h += `<div style="margin-top:6px">${btn("Open the mind map", "openExchangeMap", { "data-i": i }, "outline")}</div>`;
    }
    if (e.changes?.length) {
      h += `<div class="changes"><b>${esc(e.summary.trim() || "Proposed changes")}</b>` + e.changes.map((c) => `<div class="small">• ${esc(M.describeChange(d, c))}</div>`).join("");
      if (e.applied == null) h += `<div class="rowb">${btn("Apply", "applyChanges", { "data-i": i }, "filled ask")}${btn("No thanks", "skipChanges", { "data-i": i })}</div>`;
      else h += `<b class="small" style="color:${e.applied ? C.NEXT : "#777"}">${e.applied ? "Done." : "Left as it was."}</b>`;
      h += `</div>`;
    }
    h += `</div>`;
  });
  h += `<p class="partial" data-partial>${esc(pg.partial ?? "")}</p>`;
  if (!pg.partial && pg.listening && pg.input.trim()) h += `<p class="small" style="color:${M.ASK_COLOR}">Still listening. Keep talking, or pause and I'll send it.</p>`;
  if (pg.queued) h += `<p class="small" style="color:${M.ASK_COLOR}">I'll send your next part as soon as I've answered this one.</p>`;
  h += `${err(pg.error)}<div data-autoscroll></div></div>
    <div class="composer col"><textarea data-bind="input" rows="2" placeholder="${pg.listening ? "Listening..." : "Type or tap Speak"}">${esc(pg.input)}</textarea>
    <div class="rowb">${btn(pg.busy ? "Asking..." : "Ask", "askSend", { "data-needs": "input", disabled: pg.busy || !(pg.input.trim() || (pg.partial ?? "").trim()) }, "filled ask")}
    ${pg.listening ? btn("Stop", "stopListening", {}, "outline") : btn("Speak", "askSpeak", {}, "outline")}<span class="grow"></span>
    <label class="tick inline"><input type="checkbox" data-bind="speakReplies" ${pg.speakReplies ? "checked" : ""}><span>Read aloud</span></label></div></div>`;
  return h;
}

let askTimer = null;
function scheduleAskAutoSend(pg) {
  clearTimeout(askTimer);
  const waitMs = Math.round(VoicePrefs.pause() * 1000);
  askTimer = setTimeout(() => {
    if (pg.listening && !(pg.partial ?? "").trim() && pg.input.trim()) {
      stopListening();
      askSend(pg, pg.input);
      render();
    }
  }, waitMs);
}

function askListen(pg) {
  speaker.stop();
  listen((p) => {
    pg.input = pg.input.trim() ? pg.input + " " + p : p;
    scheduleAskAutoSend(pg);
  }, pg, {
    onSpeech: () => { if (pg.input.trim()) scheduleAskAutoSend(pg); },
  });
}

async function askSend(pg, text) {
  clearTimeout(askTimer);
  const q = [text, pg.partial].filter((x) => x && x.trim()).join(" ").trim();
  if (!q) return;
  pg.input = ""; pg.partial = ""; pg.error = null;
  if (pg.busy) { pg.queued = [pg.queued, q].filter((x) => x && x.trim()).join(" "); render(); return; }

  pg.busy = true; pg.waitedLong = false;
  const recent = AskHistory.exchanges.filter((e) => e.answer && !e.failed).map((e) => [e.question, e.answer]);
  AskHistory.exchanges.push({ question: q, answer: null });
  const idx = AskHistory.exchanges.length - 1;
  const slowTimer = setTimeout(() => { if (pg.busy) { pg.waitedLong = true; render(); } }, 20_000);
  render();

  try {
    const d = S.data;
    const [snapshot, ids] = M.assistantSnapshot(d);
    const raw = await R.ai().assistant(d.assistantName, snapshot, recent, q);
    const reply = M.parseAssistant(raw, ids, d);
    AskHistory.exchanges[idx] = { question: q, answer: reply.reply, changes: reply.changes, summary: reply.summary, applied: null, map: reply.map, failed: false };
    AskHistory.lastAt = Date.now();
    if (reply.map && !reply.changes.length) {
      open({ type: "mindmap", scope: reply.map });
      if (pg.speakReplies) speaker.say(reply.reply);
      return;
    }
    if (pg.speakReplies) speaker.say(reply.reply);
  } catch (e) {
    const why = e.message || "Something went wrong.";
    const msg = `Sorry, I didn't get an answer back. ${why} Your question is back in the box: tap Ask to try again.`;
    AskHistory.exchanges[idx] = { question: q, answer: msg, changes: [], summary: "", applied: null, map: null, failed: true };
    if (!pg.input.trim()) pg.input = q;
    if (pg.speakReplies) speaker.say(`Sorry, I didn't get an answer back. ${why}`);
  } finally {
    clearTimeout(slowTimer);
    pg.busy = false;
    pg.waitedLong = false;
    render();
    if (pg.queued.trim()) {
      const next = pg.queued;
      pg.queued = "";
      askSend(pg, next);
    }
  }
}

actions({
  askSend: () => { const pg = cur(); const text = pg.input; stopListening(); return askSend(pg, text); },
  askSpeak: () => askListen(cur()),
  openExchangeMap: (el) => { const e = AskHistory.exchanges[+el.dataset.i]; if (e?.map) open({ type: "mindmap", scope: e.map }); },
  applyChanges: (el) => { const e = AskHistory.exchanges[+el.dataset.i]; R.update((d) => M.applyChanges(d, e.changes)); e.applied = true; },
  skipChanges: (el) => { AskHistory.exchanges[+el.dataset.i].applied = false; },
});

// ---------- First-run setup (6 steps, starting with the GTD workflow map) ----------

pageInit("setup", (pg) => {
  const d = S.data;
  Object.assign(pg, { step: 0, name: d.myName, contexts: [...d.contexts], newContext: "", areas: [...d.horizons.areas], templates: ["Weekly review"], key: S.apiKey });
});

function setup(pg) {
  const d = S.data, steps = 6;
  let h = `<div class="pad"><div class="meter"><i style="width:${((pg.step + 1) / steps) * 100}%;background:#00897B"></i></div>`;
  if (pg.step === 0) {
    h += `<h2>Get everything out of your head and into a system you trust.</h2>
      <p>Here's the whole system on one page. Everything you take on follows this path, and every box is a list in the app. You can open this map any time from the map button at the top of the screen.</p>
      ${renderWorkflowMap(d, null, false)}`;
  } else if (pg.step === 1) {
    h += `<h2>Let's set it up for you</h2><p>A few quick steps, about 5 minutes. You can change all of it later.</p>` +
      field("Your first name (helps the AI read meeting notes)", "name", pg.name) + quoteCard(9);
  } else if (pg.step === 2) {
    h += `<h2>Where do you get things done?</h2>` + note("Contexts group actions by place or tool, so you only see what you can do right now.") +
      chips("contexts", [...new Set([...M.DEFAULT_CONTEXTS, ...pg.contexts])].map((c) => [c, c]), pg.contexts, true, true) +
      `<div class="inline-add"><input data-bind="newContext" data-enter="setupAddContext" placeholder="Add your own" value="${esc(pg.newContext)}">${btn("Add", "setupAddContext", { "data-needs": "newContext", disabled: !pg.newContext.trim() })}</div>`;
  } else if (pg.step === 3) {
    h += `<h2>Which areas of life do you want to keep up?</h2>` + note("Each gets a monthly check-in so nothing quietly slips.") +
      chips("areas", [...new Set([...d.horizons.areas, ...Object.keys(M.AREA_CHECKINS)])].map((a) => [a, a]), pg.areas, true, true) +
      `<h4>Ready-made checklists to add</h4>` + chips("templates", M.CHECKLIST_TEMPLATES.map((t) => [t.name, t.name]), pg.templates, true, true);
  } else if (pg.step === 4) {
    h += `<h2>Capture in 2 seconds</h2><p>The habit that makes GTD work is getting every thought down the moment you have it. Set this up:</p>` + homeScreenHelp();
  } else {
    h += `<h2>AI helper (optional)</h2><p>With a Claude API key, the app sorts your inbox, pulls actions out of brain dumps, documents and photos, and helps draft emails. Without one, everything else still works.</p>` +
      field("Claude API key (from console.anthropic.com)", "key", pg.key, { type: "password" }) +
      `<p>Next: do a brain dump. Talk or type everything that's on your mind, and the AI sorts it for you.</p>`;
  }
  h += `<div class="rowb">${pg.step > 0 ? btn("Back", "setupStep", { "data-step": pg.step - 1 }) : ""}<span class="grow"></span>
    ${pg.step < steps - 1 ? btn("Next", "setupStep", { "data-step": pg.step + 1 }, "filled") : btn("Finish", "setupFinish", {}, "filled")}</div>`;
  if (pg.step === 0) h += btn("Skip setup", "setupSkip");
  return h + `</div>`;
}

actions({
  setupStep: (el) => { cur().step = +el.dataset.step; toTop(); },
  setupAddContext: () => { const pg = cur(); if (pg.newContext.trim()) { pg.contexts = [...pg.contexts, pg.newContext.trim()]; pg.newContext = ""; } },
  setupSkip: () => { R.update((d) => ({ ...d, onboarded: true })); home("OVERVIEW"); },
  setupFinish: () => {
    const pg = cur();
    if (pg.key.trim()) R.setApiKey(pg.key);
    R.update((d) => {
      const have = new Set(d.checklists.map((c) => c.name));
      const newLists = [
        ...M.CHECKLIST_TEMPLATES.filter((t) => pg.templates.includes(t.name) && !have.has(t.name)).map((t) => M.makeChecklist({ name: t.name, frequency: t.frequency, steps: [...t.steps] })),
        ...pg.areas.map((a) => M.areaCheckin(a)).filter((c) => !have.has(c.name)),
      ];
      return { ...d, myName: pg.name.trim(), contexts: pg.contexts.length ? pg.contexts : [...M.DEFAULT_CONTEXTS],
        horizons: { ...d.horizons, areas: [...new Set([...d.horizons.areas, ...pg.areas])] }, checklists: [...d.checklists, ...newLists], onboarded: true };
    });
    home("OVERVIEW");
  },
});

// ---------- registration ----------

pageInit("mindmap", initMindMapPage);

register({
  pages: {
    clarify, edit: editItem, project: editProject, checklist: editChecklist, templates, section,
    mindsweep, documents, sweep, assist, ask, setup, workflow: workflowPage, mindmap: mindMapPage,
  },
  titles: {
    clarify: "Clarify", edit: "Edit", project: "Project", checklist: "Checklist", templates: "Checklist templates", section: (p) => p.name,
    mindsweep: "Brain dump", documents: "Actions from documents", sweep: "Guided mind sweep", assist: "Help me do this", setup: "Welcome",
    ask: () => `Ask ${S.data.assistantName}`,
    workflow: "How GTD works",
    mindmap: (p) => mindMapTitle(S.data, p.scope),
  },
  colors: {
    clarify: C.REVIEW, project: M.PROJECT_COLOR, assist: C.SOMEDAY, mindsweep: C.CALENDAR, documents: C.CALENDAR, sweep: C.SOMEDAY,
    ask: M.ASK_COLOR, mindmap: M.ASK_COLOR, workflow: "#00897B",
    section: (p) => ({ Calendar: C.CALENDAR, "Someday/Maybe": C.SOMEDAY, Reference: C.REFERENCE, "Waiting for": C.WAITING, Done: C.DONE,
      "Weekly review": C.NEXT, "Fresh start": C.NEXT, Horizons: M.PROJECT_COLOR }[p.name]),
  },
});

// ---------- file inputs that live outside the redrawn screen ----------

export function wireFileInputs() {
  document.getElementById("snapInput").addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    R.runBackground("Reading your photo", async () => {
      const ps = await R.ai().extract("a photo of handwritten notes or a whiteboard", null, [await readAttachment(file)], R.aiContext());
      R.addProposals(ps, `Photo ${M.todayStr()}`);
      return ps.length ? `Found ${ps.length} action(s) in your photo. They're at the top of your Inbox.` : "No actions found in that photo.";
    });
    home("INBOX");
  });
  document.getElementById("docsInput").addEventListener("change", (e) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = "";
    const pg = cur();
    if (pg?.type === "documents") { pg.files = [...(pg.files ?? []), ...files]; render(); }
  });
  document.getElementById("importInput").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const pg = cur();
    try { const done = R.importJson(await file.text()); if (pg) { pg.backupOk = done; pg.backupError = null; pg.key = undefined; } }
    catch { if (pg) { pg.backupError = "That file couldn't be read."; pg.backupOk = null; } }
    render();
  });
}
