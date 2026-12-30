// Holds the data in memory and saves it on this device, like Repo.kt on Android.
import * as M from "./model.js";
import { Ai } from "./ai.js";

const DATA_KEY = "nextaction.gtd.json";
const SYNC_KEY = "nextaction.sync.state";
const KEY_KEY = "nextaction.apiKey";
const MAP_OFFER_KEY = "nextaction.mindmap.answeredAt";

export const S = {
  data: M.emptyData(),
  apiKey: "",
  celebrate: null,
  /** Names of AI jobs running in the background, and the last finished job's [message, ok]. */
  working: [],
  notice: null,
  nowOpens: 0,
  doneToday: 0,
  nudgeDismissed: false,
  loadError: null,
  /** When syncing: whose account these lists belong to and what was there at the last sync, { userId, state }. */
  sync: null,
};

let listeners = [];
export const subscribe = (f) => listeners.push(f);
export const changed = () => listeners.forEach((f) => f());

export function init() {
  try { S.apiKey = localStorage.getItem(KEY_KEY) ?? ""; } catch {}
  try {
    const raw = localStorage.getItem(DATA_KEY);
    S.data = raw ? M.dataFromJson(JSON.parse(raw)) : M.emptyData();
  } catch {
    // Keep a copy of unreadable data rather than overwrite it.
    try { localStorage.setItem(DATA_KEY + ".unreadable-" + Date.now(), localStorage.getItem(DATA_KEY) ?? ""); } catch {}
    S.data = M.emptyData();
    S.loadError = "Your saved lists couldn't be read. A copy was kept; import a backup in More > Settings.";
  }
  try { S.sync = S.loadError ? null : JSON.parse(localStorage.getItem(SYNC_KEY) ?? "null"); } catch {}
  S.data = M.surfaceTickler(S.data);
  save();
  try { navigator.storage?.persist?.(); } catch {}
}

const saveListeners = [];
/** Called after each change made on this device. */
export const onSave = (f) => saveListeners.push(f);

function save() {
  try {
    localStorage.setItem(DATA_KEY, JSON.stringify(M.dataToJson(S.data)));
    // Always saved right after the lists they belong to. Older lists beside a newer sync state would look like deletions,
    // for example with the app open in two tabs.
    if (S.sync) localStorage.setItem(SYNC_KEY, JSON.stringify(S.sync)); else localStorage.removeItem(SYNC_KEY);
  } catch { S.notice = ["Couldn't save on this device: storage is full. Export a backup in More > Settings.", false]; }
}

export function update(change) {
  const before = S.data;
  let after = change(before);
  const today = M.todayStr();
  if (M.inbox(after).length === 0 && M.toReview(after).length === 0 && !after.zeroDays.includes(today) && after.items.length > 0 &&
    (M.inbox(before).length > 0 || M.toReview(before).length > 0)) {
    after = { ...after, zeroDays: [...after.zeroDays, today].slice(-400) };
    if (M.on(after, "habits")) { const z = M.habits(after).zeroStreak; S.celebrate = "Inbox zero! " + (z > 1 ? `${z} days in a row.` : "Nice work."); }
  }
  const stalledBefore = new Set(M.stalledProjects(before).map((p) => p.id));
  const stalledAfter = new Set(M.stalledProjects(after).map((p) => p.id));
  const revived = M.activeProjects(after).filter((p) => stalledBefore.has(p.id) && !stalledAfter.has(p.id)).length;
  if (revived > 0) {
    after = { ...after, revived: after.revived + revived };
    if (M.on(after, "habits")) S.celebrate = "Project moving again. +5 points";
  }
  S.data = after;
  save();
  changed();
  saveListeners.forEach((f) => f());
}

/** Puts in lists that came from syncing. Skips `update`, so streaks and celebrations aren't counted again here. */
export function replaceData(data, sync) {
  S.data = data;
  S.sync = sync;
  save();
  changed();
}

export function setApiKey(k) {
  S.apiKey = k.trim();
  try { if (S.apiKey) localStorage.setItem(KEY_KEY, S.apiKey); else localStorage.removeItem(KEY_KEY); } catch {}
  changed();
}

export const exportJson = () => JSON.stringify(M.dataToJson(S.data), null, 2);
/** Replaces everything with a backup. When syncing, that would delete lists on every device, so it only adds what's missing. */
export function importJson(text) {
  const d = M.dataFromJson(JSON.parse(text));
  if (!S.sync) { update(() => d); return "Imported."; }
  let added = 0;
  const missing = (mine, theirs) => {
    const have = new Set(mine.map((x) => x.id)), extra = theirs.filter((x) => !have.has(x.id));
    added += extra.length;
    return [...mine, ...extra];
  };
  update((x) => ({ ...x, items: missing(x.items, d.items), projects: missing(x.projects, d.projects), checklists: missing(x.checklists, d.checklists) }));
  return `Added ${added} thing(s) that weren't here. Nothing already in the app was changed.`;
}

// ---------- mind map offer cadence (every 14 days) ----------

export function mapOfferDue() {
  try {
    const last = Number(localStorage.getItem(MAP_OFFER_KEY) || 0);
    return Date.now() - last > 14 * 86_400_000;
  } catch { return false; }
}
export function markMapOfferAnswered() {
  try { localStorage.setItem(MAP_OFFER_KEY, String(Date.now())); } catch {}
}

// ---------- items & projects ----------

export function capture(text) {
  const lines = text.split("\n").map((l) => l.trim().replace(/^- /, "").trim()).filter(Boolean);
  if (!lines.length) return;
  update((d) => ({ ...d, items: [...d.items, ...lines.map((t) => M.makeItem({ title: t }))] }));
}

export const upsertItem = (item) => update((d) => ({
  ...d, items: d.items.some((i) => i.id === item.id) ? d.items.map((i) => (i.id === item.id ? item : i)) : [...d.items, item],
}));
export const deleteItem = (id) => update((d) => ({ ...d, items: d.items.filter((i) => i.id !== id) }));

export function complete(item, done = true) {
  if (done) S.doneToday++;
  upsertItem(done ? { ...item, kind: "DONE", doneAt: Date.now() } : { ...item, kind: "NEXT", doneAt: null });
}

export const upsertProject = (p) => update((d) => ({
  ...d, projects: d.projects.some((x) => x.id === p.id) ? d.projects.map((x) => (x.id === p.id ? p : x)) : [...d.projects, p],
}));
export const deleteProject = (id) => update((d) => ({
  ...d, projects: d.projects.filter((p) => p.id !== id), items: d.items.map((i) => (i.projectId === id ? { ...i, projectId: null } : i)),
}));
export const upsertChecklist = (c) => update((d) => ({
  ...d, checklists: d.checklists.some((x) => x.id === c.id) ? d.checklists.map((x) => (x.id === c.id ? c : x)) : [...d.checklists, c],
}));
export const deleteChecklist = (id) => update((d) => ({ ...d, checklists: d.checklists.filter((c) => c.id !== id) }));

// ---------- AI ----------

export const ai = () => new Ai(S.apiKey, recordUsage);

export const aiContext = () => ({
  contexts: S.data.contexts, projects: M.activeProjects(S.data).map((p) => p.title), people: M.people(S.data),
  today: M.todayStr(), myName: S.data.myName, lessons: S.data.lessons,
});

function recordUsage(feature, input, output, cr = 0, cw = 0) {
  update((d) => {
    const key = `${M.todayStr().slice(0, 7)}|${feature}`;
    const old = [0, 1, 2, 3, 4].map((i) => d.usage[key]?.[i] ?? 0);
    return { ...d, usage: { ...d.usage, [key]: [old[0] + 1, old[1] + input, old[2] + output, old[3] + cr, old[4] + cw] } };
  });
}

export const learn = (lesson) => update((d) => ({ ...d, lessons: [...d.lessons.filter((l) => l !== lesson), lesson].slice(-20) }));
export const forgetLessons = () => update((d) => ({ ...d, lessons: [] }));

export const addProposals = (ps, source) => update((d) => ({ ...d, items: [...d.items, ...ps.map((p) => M.proposalToReviewItem(p, source))] }));

export function applyInboxSort(inboxItems, proposals) {
  update((d) => {
    const changedMap = new Map();
    const extra = [];
    inboxItems.forEach((item, i) => {
      const ps = proposals.filter((p) => p.ref === i + 1);
      if (!ps.length) return;
      const first = M.proposalToReviewItem(ps[0], "Inbox");
      changedMap.set(item.id, { ...first, id: item.id, createdAt: item.createdAt, original: item.title,
        notes: item.notes.trim() ? item.notes : first.title !== item.title ? item.title : "" });
      ps.slice(1).forEach((p) => extra.push(M.proposalToReviewItem(p, "Inbox")));
    });
    return { ...d, items: [...d.items.map((i) => changedMap.get(i.id) ?? i), ...extra] };
  });
}

export function recordAi(outcome) {
  update((d) => {
    const key = `${M.todayStr().slice(0, 7)}|${outcome}`;
    return { ...d, aiOutcomes: { ...d.aiOutcomes, [key]: (d.aiOutcomes[key] ?? 0) + 1 } };
  });
}

export function rejectProposal(item) {
  recordAi("rejected");
  if (item.original != null) upsertItem(M.makeItem({ id: item.id, title: item.original, notes: item.notes === item.original ? "" : item.notes, createdAt: item.createdAt }));
  else { deleteItem(item.id); learn(`"${item.title.slice(0, 80)}" (from ${item.source ?? "a document"}) was not one of my actions.`); }
}

export function acceptProposal(item) {
  recordAi("accepted");
  const d = S.data;
  const existing = item.proposedProject ? M.activeProjects(d).find((p) => p.title.toLowerCase() === item.proposedProject.toLowerCase()) : null;
  const dest = item.proposed ?? "next";
  applyClarify(M.clearedProposal(item), {
    destination: dest === "next" && item.proposedProject && !existing ? "project" : dest,
    nextAction: item.title,
    context: item.context ? d.contexts.find((c) => c.toLowerCase() === item.context.toLowerCase()) ?? null : null,
    person: item.person, date: item.date, lowEnergy: item.energy === "low", minutes: item.minutes,
    projectId: item.proposed === "project" ? null : existing?.id ?? null,
    newProjectTitle: item.proposedProject, newProjectOutcome: item.proposedOutcome,
  });
}

/** Applies the answers from the clarify screen. */
export function applyClarify(item, c) {
  const title = c.nextAction.trim() || item.title;
  const energy = c.lowEnergy ? "low" : null;
  const notes = title !== item.title && !item.notes.trim() ? item.title : item.notes;
  const firstSaid = item.captured ?? (item.title.trim() !== title.trim() ? item.title : null);
  const plan = c.whenWhere?.trim() || null;
  switch (c.destination) {
    case "trash": return deleteItem(item.id);
    case "do_now": return upsertItem({ ...item, title, captured: firstSaid, kind: "DONE", doneAt: Date.now() });
    case "reference": return upsertItem({ ...item, kind: "REFERENCE", date: null });
    case "someday": return upsertItem({ ...item, kind: "SOMEDAY", date: c.date });
    case "waiting": return upsertItem({ ...item, title, notes, captured: firstSaid, kind: "WAITING", person: c.person, date: c.date, projectId: c.projectId });
    case "calendar": return upsertItem({ ...item, title, notes, captured: firstSaid, kind: "CALENDAR", date: c.date ?? M.todayStr(), context: c.context, person: c.person, projectId: c.projectId });
    case "project": {
      const p = M.makeProject({ title: c.newProjectTitle?.trim() || item.title, outcome: c.newProjectOutcome ?? "" });
      const next = { ...item, title, notes, captured: firstSaid, kind: "NEXT", context: c.context, person: c.person, energy, minutes: c.minutes, projectId: p.id, date: null, whenWhere: plan };
      return update((d) => ({ ...d, projects: [...d.projects, p],
        items: d.items.some((i) => i.id === next.id) ? d.items.map((i) => (i.id === next.id ? next : i)) : [...d.items, next] }));
    }
    default:
      return upsertItem({ ...item, title, notes, captured: firstSaid, kind: "NEXT", context: c.context, person: c.person, energy, minutes: c.minutes, projectId: c.projectId, date: null, whenWhere: plan });
  }
}

export function markReviewed() {
  const today = M.todayStr();
  update((d) => ({ ...d, lastReview: today, reviewDates: [...new Set([...d.reviewDates, today])].slice(-300),
    reviewLog: [...d.reviewLog.filter((h) => h.date !== today), M.health(d)].slice(-104) }));
  const h = M.habits(S.data);
  if (M.on(S.data, "habits")) S.celebrate = h.reviewStreak > 1 ? `Weekly review done: ${h.reviewStreak} weeks straight!` : "Weekly review done. Your system is current.";
  changed();
}

export const setDraft = (key, text) => update((d) => {
  const drafts = { ...d.drafts };
  if (!text.trim()) delete drafts[key]; else drafts[key] = text;
  return { ...d, drafts };
});
export const setSwitch = (key, v) => update((d) => ({ ...d, switches: { ...d.switches, [key]: v } }));
export const setToday = (item, v) => upsertItem({ ...item, today: v ? M.todayStr() : null });
export const keepTopToday = (n = M.TODAY_LIMIT) => update((d) => {
  const drop = new Set(M.todayPicks(d).slice(n).map((i) => i.id));
  return { ...d, items: d.items.map((i) => (drop.has(i.id) ? { ...i, today: null } : i)) };
});
export const keepAction = (item) => upsertItem({ ...item, checkedAt: Date.now() });
export function freshStart() { let counts = [0, 0]; update((d) => { const [nd, c] = M.freshStart(d); counts = c; return nd; }); return counts; }

export function split(item, parts) {
  update((d) => {
    const idx = d.items.findIndex((i) => i.id === item.id);
    const fresh = parts.filter((p) => p.trim()).map((p) => M.makeItem({ title: p.trim() }));
    const rest = [...d.items];
    if (idx >= 0) rest.splice(idx, 1, ...fresh); else rest.push(...fresh);
    return { ...d, items: rest };
  });
}

// ---------- background jobs ----------

export function runBackground(name, job) {
  S.working = [...S.working, name];
  S.notice = null;
  changed();
  job().then(
    (msg) => { S.notice = [msg, true]; },
    (e) => { S.notice = [`${name} didn't work: ${e?.message || "Something went wrong."} Nothing was lost; you can try again.`, false]; },
  ).finally(() => { S.working = S.working.filter((w) => w !== name); changed(); });
}
