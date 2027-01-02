// Sorts one item, like Sort.kt on Android: what the next action is, then one tap for where it goes. Everything else is under "Add details".
import * as M from "./model.js";
import { S } from "./store.js";
import * as R from "./store.js";
import { looksSensitive } from "./ai.js";
import { w, say, contextLabel } from "./words.js";
import { advanced } from "./modes.js";
import { firstSteps, looksLikeProject } from "./first-step.js";
import { U, cur, esc, err, note, btn, aiBtn, chips, field, toggle, card, robot, register, actions, back, home, replace, pageInit, render } from "./ui.js";

const C = M.KIND_COLOR;
const byId = (id) => S.data.items.find((i) => i.id === id);

/** Where an item can go. The first four are always shown; Basic keeps the rest behind "More choices". */
const MAIN = ["next", "waiting", "someday", "trash"];
const MORE = ["project", "calendar", "reference", "do_now"];
/** These ask one more thing before they're saved. */
const ASKS_MORE = ["waiting", "project", "calendar", "reference", "do_now"];

const choiceLabel = (d) => ({
  next: say("Next action", "Do it soon"), waiting: M.kindLabel("WAITING"), someday: M.kindLabel("SOMEDAY"), trash: say("Trash", "Delete"),
  project: say("Project", "Needs a few steps"), calendar: say("Calendar", "On a set day"), reference: M.kindLabel("REFERENCE"), do_now: "Do it now (under 2 min)",
}[d]);
const choiceColor = (d) => (d === "project" ? M.PROJECT_COLOR : C[M.destinationKind(d)]);
const choiceIcon = (d) => (d === "project" ? M.PROJECT_ICON : M.KIND_ICON[M.destinationKind(d)]);

const capturedText = (item) => item.original ?? (item.kind === "REVIEW" && item.notes.trim() ? item.notes : null) ?? item.title;
export const sensitiveWarning = (...t) => (looksSensitive(...t)
  ? `<p class="sensitive">This looks like a password or an account number. It's kept on this device and hidden before anything is sent to the AI, but a password manager is a safer home for it.</p>` : "");

/** Opens several items to sort one after another. */
export const sortAll = (items, extra = {}) => ({ type: "clarify", id: items[0].id, queue: items.map((i) => i.id), ...extra });

pageInit("clarify", (pg) => {
  const d = S.data, item = byId(pg.id);
  if (!item) return;
  const isReview = item.kind === "REVIEW", named = item.proposedProject?.toLowerCase();
  const reviewProject = named ? M.activeProjects(d).find((p) => p.title.toLowerCase() === named) : null;
  // What the AI suggested for it, if anything. A plain inbox item starts with nothing chosen.
  const chosen = !isReview ? null : item.proposed === "next" && item.proposedProject && !reviewProject ? "project" : item.proposed ?? "next";
  // There are only two things here: a project, and its next action. Something that sounds like a project starts out as both.
  const looksBig = !isReview && !item.oneStep && item.projectId == null && looksLikeProject(item.title);
  Object.assign(pg, {
    queue: pg.queue ?? [item.id], chosen, looksBig, stuck: false, setAside: null, suggestion: null, busy: false, error: null,
    // The choice that is asking its one extra question, or null while choosing.
    asking: ASKS_MORE.includes(chosen) ? chosen : null,
    context: item.context ? d.contexts.find((c) => c.toLowerCase() === item.context.toLowerCase()) ?? null : null,
    person: item.person ?? "", date: M.validDate(item.date) ?? "", lowEnergy: item.energy === "low", minutes: item.minutes?.toString() ?? null,
    projectId: item.projectId ?? reviewProject?.id ?? null, projectTitle: reviewProject ? "" : item.proposedProject ?? "",
    projectOutcome: item.proposedOutcome ?? "", whenWhere: item.whenWhere ?? "",
    // The project's name, or null while it's a single action.
    whole: looksBig ? item.title : null, nextAction: looksBig ? firstSteps(item.title)[0] : item.title,
  });
  pg.details = advanced(d) || hasDetails(pg);
  pg.allChoices = advanced(d) || MORE.includes(chosen);
  // What the AI proposed, to learn from it if it gets changed.
  pg.aiPick = chosen ? { destination: chosen, title: item.title, context: pg.context, project: item.proposedProject } : null;
});
const hasDetails = (pg) => !!(pg.context || pg.person.trim() || pg.lowEnergy || pg.minutes || pg.projectId || pg.whenWhere.trim());

/** Ideas for the next action, to tap, and one from the assistant when there's a key. */
export function ideasCard(title, st) {
  const all = [...new Set([...(st.idea ? [st.idea] : []), ...firstSteps(title)])], name = S.data.assistantName;
  return card(`<b>Ideas for the next action</b><small class="muted">Something you could get up and do right now. Tap one, or type your own.</small>
    ${all.map((s) => `<button class="idea" data-act="pickIdea" data-id="${esc(st.id ?? "")}" data-val="${esc(s)}">${esc(s)}</button>`).join("")}
    ${S.apiKey && !st.idea ? aiBtn(st.ideaBusy ? "Thinking..." : `Ask ${name} for an idea`, "askIdea", { "data-id": st.id, "data-title": title, disabled: st.ideaBusy }) : ""}${err(st.ideaError)}`, C.NEXT, "tint");
}
export async function askForIdea(title, st) {
  Object.assign(st, { ideaBusy: true, ideaError: null });
  render();
  try { [st.idea] = await R.ai().sharpen([title], R.aiContext()); }
  catch (e) { st.ideaError = e.message || "Something went wrong asking the AI."; }
  finally { st.ideaBusy = false; }
}

/** Place or tool, energy and time: what the Do next page can filter by. */
export function detailFields(pg) {
  // A context that's no longer in your list still shows on tasks that have it, so it can be seen and changed.
  const places = [...new Set([...S.data.contexts, ...(pg.context ? [pg.context] : [])])];
  const times = [...new Set(["5", "15", "30", "60", ...(pg.minutes ? [String(pg.minutes)] : [])])].sort((a, b) => a - b);
  return `<h4>${say("Context", "What place or tool do you need?")}</h4>${chips("context", places.map((c) => [c, contextLabel(c)]), pg.context)}
    <h4>How long, and how hard?</h4>${chips("minutes", times.map((m) => [m, m === "60" ? "1 hour" : `${m} min`]), pg.minutes)}${toggle("Low energy", "lowEnergy", pg.lowEnergy)}`;
}

const dateField = (label, pg) => field(label, "date", pg.date, { type: "date" });

function questions(pg, item) {
  switch (pg.asking) {
    case "waiting": return field("What are you waiting for?", "nextAction", pg.nextAction) + field("Who has it?", "person", pg.person) + dateField("Remind me to follow up (optional)", pg);
    case "project": return field("Project", "projectTitle", pg.projectTitle || item.title) +
      field(say("What does DONE look like?", "How will you know it's finished? (optional)"), "projectOutcome", pg.projectOutcome, { rows: 2 }) +
      field("Next action", "nextAction", pg.nextAction, { hint: "Start with a verb: call, email, buy, draft..." });
    case "calendar": return field("What happens that day?", "nextAction", pg.nextAction) + dateField("Day it must happen", pg);
    case "reference": return field("Name", "nextAction", pg.nextAction, { hint: 'A short name to find it by, like "Chicken crossing the road joke".' });
    case "do_now": return `<p>Do it now, then tap Done. It's recorded as finished.</p>`;
  }
  if (pg.whole != null && !pg.projectId) {
    return (pg.looksBig ? `<p class="says">${robot(24)}<span>This looks like a project: it takes more than one step.</span></p>` : "") + field("Project", "whole", pg.whole) +
      field("Next action", "nextAction", pg.nextAction, { hint: "Something you can get up and do. Keep this idea, or type your own." });
  }
  return field("Next action", "nextAction", pg.nextAction, { hint: say("Start with a verb: call, email, buy, draft...", 'Tap to reword it. Say what you\'d actually do, like "Call the dentist".') });
}

function details(pg) {
  const a = pg.asking, d = S.data;
  if (a === "reference" || a === "do_now") return "";
  let h = btn(pg.details ? "▴ Hide details" : "▾ Add details", "sortDetails");
  if (!a || a === "project") h += `<small class="muted under">Optional. Helps the app pick the right task for where you are, your time and your energy.</small>`;
  if (!pg.details) return h;
  if (a !== "waiting") {
    h += detailFields(pg);
    if (a !== "calendar") h += field("When and where (optional)", "whenWhere", pg.whenWhere, { hint: 'A small plan makes it more likely to happen, like "Saturday morning, at the hardware store".' });
    h += field(say("Person (for an agenda, optional)", "Someone to talk to about it (optional)"), "person", pg.person);
  }
  if (!a) h += dateField(say("Bring forward on (for Someday/Maybe)", "Bring it back on (if you choose Later)"), pg);
  if (a !== "project" && M.activeProjects(d).length) h += `<h4>Part of a project?</h4>` + chips("projectId", M.activeProjects(d).map((p) => [p.id, p.title]), pg.projectId);
  return h;
}

function choices(pg, item) {
  const a = pg.asking, isReview = item.kind === "REVIEW", last = pg.queue.indexOf(pg.id) === pg.queue.length - 1;
  const main = a
    ? `<div class="rowb">${btn("Other choices", "sortOther")}<span class="grow"></span>${btn(a === "do_now" ? "Done" : "Save", "sortSave", { "data-needs": a === "calendar" ? "date" : null, disabled: a === "calendar" && !M.validDate(pg.date) }, "filled")}</div>`
    : `<b class="small">Where does it go?</b><div class="choices ${pg.allChoices ? "all" : ""}">${(pg.allChoices ? [...MAIN, ...MORE] : MAIN).map((d) =>
      `<button class="choice ${d === pg.chosen ? "on" : ""}" style="--c:${choiceColor(d)}" data-act="sortChoose" data-val="${d}"><span class="ci">${choiceIcon(d)}</span>${esc(choiceLabel(d))}</button>`).join("")}</div>`;
  return `<div class="sortbar">${main}<div class="rowb">
    ${!pg.allChoices && !a ? btn("More choices", "sortMore", {}, "text small") : ""}
    ${isReview ? btn(item.original != null ? "Back to inbox" : "Discard", "sortReject", {}, "text small") : btn(last ? "Not now" : "Skip", "sortSkip", {}, "text small")}
    ${a !== "do_now" ? btn("Already done", "sortDone", {}, "text small ok") : ""}</div></div>`;
}

function clarify(pg) {
  const item = byId(pg.id);
  if (!item) return null;
  const isReview = item.kind === "REVIEW", captured = capturedText(item), at = pg.queue.indexOf(pg.id);
  let h = pg.queue.length > 1 ? `<div class="meter flat"><i style="width:${(at / pg.queue.length) * 100}%;background:${C.REVIEW}"></i></div>` : "";
  h += `<div class="pad">` + card(`<small>${isReview ? `The AI suggests (${esc(item.source ?? "AI")})` : "You wrote"}</small><h3>${esc(isReview ? captured : item.title)}</h3>
    ${!isReview && item.notes.trim() && item.notes !== item.title ? `<p class="small pre">${esc(item.notes.slice(0, 600))}</p>` : ""}
    ${isReview && item.reason ? `<small style="color:${C.REVIEW}">AI: ${esc(item.reason)}</small>` : ""}${sensitiveWarning(captured, item.title, item.notes)}`, null, "soft");
  if (S.apiKey) h += aiBtn(pg.busy ? "Thinking..." : "Suggest where it goes", "suggest", { disabled: pg.busy });
  h += err(pg.error);
  const s = pg.suggestion;
  if (s?.reason.trim()) h += `<p class="ai">AI: ${esc(s.reason)}</p>`;
  if (s?.splitInto.length > 1) h += card(`<b>This looks like ${s.splitInto.length} separate things:</b>${s.splitInto.map((x) => `<div>- ${esc(x)}</div>`).join("")}${btn("Split into separate inbox items", "splitItem")}`);
  h += questions(pg, item);
  if (!pg.asking) {
    if (pg.stuck) h += ideasCard(pg.whole ?? (pg.nextAction.trim() || item.title), pg);
    h += `<div class="rowb">${pg.stuck ? "" : btn(pg.whole == null ? "Not sure where to start?" : "More ideas", "sortStuck")}
      ${pg.whole != null && !pg.projectId ? btn("It's just one action", "sortOneStep") : ""}</div>`;
  }
  return h + details(pg) + `</div>` + choices(pg, item);
}

/** On to the next one, or out: to the first thing to do the first time, else back to where you were. */
function onward(pg) {
  const rest = pg.queue.slice(pg.queue.indexOf(pg.id) + 1);
  const next = rest.find((id) => ["INBOX", "REVIEW"].includes(byId(id)?.kind));
  if (next) replace({ type: "clarify", id: next, queue: pg.queue, welcome: pg.welcome });
  else if (pg.welcome) home("NOW");
  else back();
}

function file(pg, destination) {
  const d = S.data, item = byId(pg.id);
  if (pg.aiPick) {
    const project = destination === "project" ? pg.projectTitle.trim() || item.title : d.projects.find((p) => p.id === pg.projectId)?.title ?? null;
    const lesson = M.lessonFor(capturedText(item), pg.aiPick, { destination, title: pg.nextAction, context: pg.context, project });
    if (lesson) R.learn(lesson);
    R.recordAi(lesson ? "edited" : "accepted");
  }
  const text = { trash: "Deleted", do_now: "Done", project: "Added as a project" }[destination] ?? `Moved to ${M.listName(M.destinationKind(destination))}`;
  R.undoable(text, () => R.applyClarify(M.clearedProposal(item), {
    destination, nextAction: pg.nextAction.trim(), context: pg.context, person: pg.person.trim() || null, date: M.validDate(pg.date), lowEnergy: pg.lowEnergy,
    minutes: parseInt(pg.minutes, 10) || null, projectId: pg.projectId, newProjectTitle: pg.projectTitle.trim() || item.title, newProjectOutcome: pg.projectOutcome, whenWhere: pg.whenWhere,
  }));
  onward(pg);
}

actions({
  sortChoose: (el) => {
    const pg = cur(), d = el.dataset.val;
    pg.chosen = d;
    if (pg.whole?.trim() && !pg.projectId) {
      if (d === "next") { pg.projectTitle = pg.whole.trim(); file(pg, "project"); return; }
      // Waiting, parked or deleted: that's about the whole thing, not its next action.
      if (d === "project") pg.projectTitle = pg.whole.trim(); else { pg.setAside = pg.nextAction; pg.nextAction = pg.whole.trim(); }
    }
    if (ASKS_MORE.includes(d)) pg.asking = d; else file(pg, d);
  },
  sortOther: () => { const pg = cur(); pg.asking = null; if (pg.setAside != null) pg.nextAction = pg.setAside; pg.setAside = null; },
  sortSave: () => { const pg = cur(); file(pg, pg.asking); },
  sortMore: () => { cur().allChoices = true; },
  sortDetails: () => { const pg = cur(); pg.details = !pg.details; },
  sortStuck: () => { cur().stuck = true; },
  sortSkip: () => onward(cur()),
  sortReject: () => { const pg = cur(); R.rejectProposal(byId(pg.id)); onward(pg); },
  sortDone: () => { const pg = cur(), item = byId(pg.id); R.undoable("Done", () => R.complete(M.clearedProposal(item))); onward(pg); },
  sortOneStep: () => {
    const pg = cur(), item = byId(pg.id);
    // Back to what you wrote, unless you picked the action yourself.
    if (pg.looksBig) pg.nextAction = item.title;
    Object.assign(pg, { whole: null, stuck: false });
    R.upsertItem({ ...item, oneStep: true });
  },
  pickIdea: (el) => {
    const pg = cur();
    if (pg.type !== "clarify") { const row = pg.rows[el.dataset.id]; row.step = pg[`step:${el.dataset.id}`] = el.dataset.val; row.choosing = false; return; }
    if (pg.whole == null) pg.whole = pg.nextAction.trim() || byId(pg.id).title;
    Object.assign(pg, { nextAction: el.dataset.val, stuck: false });
  },
  askIdea: (el) => { const pg = cur(); return askForIdea(el.dataset.title, pg.type === "clarify" ? pg : pg.rows[el.dataset.id]); },
  splitItem: () => { const pg = cur(); R.split(byId(pg.id), pg.suggestion.splitInto); onward(pg); },
  suggest: async () => {
    const pg = cur(), d = S.data, item = byId(pg.id);
    pg.busy = true; pg.error = null; render();
    try {
      const s = await R.ai().clarify([...new Set([capturedText(item), item.title, item.notes].filter((t) => t.trim()))].join("\n"), R.aiContext());
      const dest = [...MAIN, ...MORE].includes(s.destination) ? s.destination : "next";
      pg.suggestion = s;
      pg.nextAction = s.nextAction.trim() || (pg.whole ?? pg.nextAction);
      Object.assign(pg, { whole: null, stuck: false, chosen: dest, asking: ASKS_MORE.includes(dest) ? dest : null });
      pg.context = d.contexts.find((c) => c.toLowerCase() === (s.context ?? "").toLowerCase()) ?? pg.context;
      if (s.person) pg.person = s.person;
      if (s.date) pg.date = s.date;
      pg.lowEnergy = s.energy === "low";
      if (s.minutes != null) pg.minutes = String(s.minutes);
      if (s.projectTitle) {
        const existing = M.activeProjects(d).find((p) => p.title.toLowerCase() === s.projectTitle.toLowerCase());
        if (existing && dest !== "project") pg.projectId = existing.id;
        else { pg.projectTitle = s.projectTitle; pg.projectOutcome = s.projectOutcome ?? ""; }
      }
      if (MORE.includes(dest)) pg.allChoices = true;
      if (hasDetails(pg)) pg.details = true;
      pg.aiPick = { destination: dest, title: pg.nextAction, context: pg.context, project: s.projectTitle };
    } catch (e) { pg.error = e.message || "Something went wrong asking the AI."; }
    finally { pg.busy = false; }
  },
});

register({
  pages: { clarify },
  titles: { clarify: (pg) => w("Clarify") + (pg.queue?.length > 1 ? ` ${pg.queue.indexOf(pg.id) + 1} of ${pg.queue.length}` : "") },
  colors: { clarify: C.REVIEW },
});
