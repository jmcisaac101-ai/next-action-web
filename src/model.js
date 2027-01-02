// The GTD data model, ported from Model.kt, Brief.kt and Assistant.kt (2.0.0).
// The JSON shape is identical to the Android backup file (version 3), so backups move freely between phone and web.
import { stuckProjects, quietText } from "./unstick.js";
import { contextLabel, plural, say, w } from "./words.js";
import { addToLog, amountOf, entryFrom, isLog, logList, logNamed, logs, logWeight, removeFromLog, targetName, weighInOf } from "./logs.js";

export const KINDS = ["INBOX", "REVIEW", "NEXT", "WAITING", "CALENDAR", "SOMEDAY", "REFERENCE", "DONE", "TRASH"];
export const KIND_LABEL = {
  INBOX: "Inbox", REVIEW: "To review", NEXT: "Next action", WAITING: "Waiting for", CALENDAR: "Calendar",
  SOMEDAY: "Someday/Maybe", REFERENCE: "Reference", DONE: "Done", TRASH: "Trash",
};
/** What a kind of item is called on screen, in the words the person has chosen. */
export const kindLabel = (k) => w(KIND_LABEL[k] ?? "?");
/** A list's name as a heading: "Next actions", where a single task in it is a "next action". */
export const listName = (k) => (k === "NEXT" ? "Next actions" : kindLabel(k));
export const KIND_COLOR = {
  INBOX: "#607D8B", REVIEW: "#7E57C2", NEXT: "#1E88E5", WAITING: "#F9A825", CALENDAR: "#E53935",
  SOMEDAY: "#00897B", REFERENCE: "#8D6E63", DONE: "#43A047", TRASH: "#9E9E9E",
};
export const KIND_ICON = { INBOX: "✉", REVIEW: "★", NEXT: "▶", WAITING: "👤", CALENDAR: "📅", SOMEDAY: "♡", REFERENCE: "ℹ", DONE: "✓", TRASH: "🗑" };
export const PROJECT_COLOR = "#3949AB";
export const PROJECT_ICON = "🔧";
export const ASK_COLOR = "#5E35B1";
export const parseKind = (s) => KINDS.find((k) => k.toLowerCase() === String(s ?? "").toLowerCase()) ?? "INBOX";

export const DEFAULT_CONTEXTS = ["Email", "Computer", "Office", "Home", "Phone", "Anywhere", "Errands", "Agendas", "Read/Review"];
const OLD_DEFAULT_CONTEXTS = ["Email", "Computer", "Work", "Home", "Phone", "Anywhere", "Errands", "Agendas", "Read/Review", "Braindead"];
export const ASSISTANT_NAMES = ["Sage", "Ally", "Nova", "Max", "Remy", "Juno", "Kit", "Ace", "Ivy", "Theo", "Milo", "Wren"];
export const TODAY_LIMIT = 5;
export const SURE = 0.85;
const DAY = 86_400_000;

export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : "id-" + Math.random().toString(36).slice(2) + Date.now().toString(36));

/** Local date as YYYY-MM-DD, like LocalDate.now().toString(). */
export function dateStr(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export const todayStr = () => dateStr();
export function addDays(s, n) { const [y, m, d] = s.split("-").map(Number); return dateStr(new Date(y, m - 1, d + n)); }
export function parseDate(s) { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); }
export const validDate = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s ?? "").trim()) ? String(s).trim() : null);

// ---------- items & projects ----------

const str = (v) => (typeof v === "string" && v.trim() !== "" ? v : null);
const num = (v) => (typeof v === "number" && isFinite(v) ? v : null);

export function makeItem(f) {
  return {
    id: newId(), title: "", notes: "", kind: "INBOX", context: null, projectId: null, person: null, date: null, energy: null,
    minutes: null, createdAt: Date.now(), doneAt: null, proposed: null, reason: null, source: null, proposedProject: null,
    proposedOutcome: null, confidence: null, original: null, checkedAt: null, whenWhere: null, today: null, captured: null,
    /** You said this is a single action, so it isn't offered as a project again. */
    oneStep: null, ...f,
  };
}

function itemFromJson(o) {
  return makeItem({
    id: str(o.id) ?? newId(), title: String(o.title ?? ""), notes: String(o.notes ?? ""), kind: parseKind(o.kind),
    context: str(o.context), projectId: str(o.projectId), person: str(o.person), date: str(o.date), energy: str(o.energy),
    minutes: num(o.minutes) != null ? Math.trunc(o.minutes) : null, createdAt: num(o.createdAt) ?? Date.now(), doneAt: num(o.doneAt),
    proposed: str(o.proposed), reason: str(o.reason), source: str(o.source), proposedProject: str(o.proposedProject),
    proposedOutcome: str(o.proposedOutcome), confidence: num(o.confidence), original: str(o.original), checkedAt: num(o.checkedAt),
    whenWhere: str(o.whenWhere), today: str(o.today), captured: str(o.captured), oneStep: o.oneStep === true || null,
  });
}

export const isToday = (i, t = todayStr()) => i.today === t && i.kind === "NEXT";
export const ageDays = (i, now = Date.now()) => Math.trunc((now - (i.checkedAt ?? i.createdAt)) / DAY);

export function makeProject(f) {
  return {
    id: newId(), title: "", outcome: "", horizon: null, supportNotes: "", done: false, someday: false,
    docs: [], createdAt: Date.now(), snoozedAt: null, ...f,
  };
}

function projectFromJson(o) {
  return makeProject({
    id: str(o.id) ?? newId(), title: String(o.title ?? ""), outcome: String(o.outcome ?? ""), horizon: str(o.horizon),
    supportNotes: String(o.supportNotes ?? ""), done: !!o.done, someday: !!o.someday,
    docs: Array.isArray(o.docs) ? o.docs.filter((d) => d && typeof d === "object") : [],
    createdAt: num(o.createdAt) != null ? Math.trunc(o.createdAt) : 0,
    snoozedAt: num(o.snoozedAt) != null ? Math.trunc(o.snoozedAt) : null,
  });
}

export function makeChecklist(f) {
  return { id: newId(), name: "", type: "me", frequency: "Weekly", steps: [], ticked: [], ...f };
}
function checklistFromJson(o) {
  return makeChecklist({
    id: str(o.id) ?? newId(), name: String(o.name ?? ""), type: String(o.type ?? "me") || "me", frequency: String(o.frequency ?? "Weekly") || "Weekly",
    steps: strings(o.steps), ticked: Array.isArray(o.ticked) ? o.ticked.filter((n) => Number.isInteger(n)) : [],
  });
}

const strings = (a) => (Array.isArray(a) ? a.map((s) => String(s ?? "")).filter((s) => s.trim() !== "") : []);

export function emptyData() {
  return {
    items: [], projects: [], checklists: defaultChecklists(), horizons: { purpose: "", vision: "", areas: [], goals: [] },
    contexts: [...DEFAULT_CONTEXTS], lastReview: null, usage: {}, lessons: [], myName: "", reviewDates: [], zeroDays: [],
    revived: 0, switches: {}, onboarded: false, sweepPrompts: [], drafts: {}, assistantName: "Sage", places: [], reviewLog: [], aiOutcomes: {},
  };
}

/**
 * "Braindead" used to be a context as well as an energy level. Low energy covers both now.
 * This runs on every load, because an older version on another device can still send it.
 */
function withoutBraindead(d) {
  const gone = (c) => String(c ?? "").toLowerCase() === "braindead";
  const contexts = d.contexts.filter((c) => !gone(c));
  return { ...d, contexts: contexts.length ? contexts : [...DEFAULT_CONTEXTS],
    items: d.items.map((i) => (gone(i.context) ? { ...i, context: null, energy: "low" } : i)), places: d.places.filter((p) => !gone(p.context)) };
}

export const dataFromJson = (o) => withoutBraindead(readJson(o));

function readJson(o) {
  if (!o || typeof o !== "object") throw new Error("Not a backup file");
  const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
  const h = obj(o.horizons);
  const lastReview = str(o.lastReview);
  let d = {
    items: (Array.isArray(o.items) ? o.items : []).filter((x) => x && typeof x === "object").map(itemFromJson),
    projects: (Array.isArray(o.projects) ? o.projects : []).filter((x) => x && typeof x === "object").map(projectFromJson),
    checklists: Array.isArray(o.checklists) ? o.checklists.filter((x) => x && typeof x === "object").map(checklistFromJson) : defaultChecklists(),
    horizons: { purpose: String(h.purpose ?? ""), vision: String(h.vision ?? ""), areas: strings(h.areas), goals: strings(h.goals) },
    contexts: strings(o.contexts).length ? strings(o.contexts) : [...DEFAULT_CONTEXTS],
    lastReview,
    usage: Object.fromEntries(Object.entries(obj(o.usage)).map(([k, v]) => [k, Array.isArray(v) ? v.map((n) => Number(n) || 0) : []])),
    lessons: strings(o.lessons),
    myName: String(o.myName ?? ""),
    reviewDates: strings(o.reviewDates).length ? strings(o.reviewDates) : lastReview ? [lastReview] : [],
    zeroDays: strings(o.zeroDays),
    revived: Number(o.revived) || 0,
    switches: Object.fromEntries(Object.entries(obj(o.switches)).map(([k, v]) => [k, v !== false])),
    onboarded: !!o.onboarded,
    sweepPrompts: strings(o.sweepPrompts),
    drafts: Object.fromEntries(Object.entries(obj(o.drafts)).map(([k, v]) => [k, String(v ?? "")])),
    assistantName: String(o.assistantName ?? "").trim() || "Sage",
    places: Array.isArray(o.places) ? o.places.filter((x) => x && typeof x === "object") : [],
    reviewLog: (Array.isArray(o.reviewLog) ? o.reviewLog : []).filter((x) => x && typeof x === "object").map((r) => ({
      date: String(r.date ?? ""), inbox: +r.inbox || 0, stalled: +r.stalled || 0, followUps: +r.followUps || 0,
      overdue: +r.overdue || 0, stale: +r.stale || 0, nextActions: +r.nextActions || 0,
    })),
    aiOutcomes: Object.fromEntries(Object.entries(obj(o.aiOutcomes)).map(([k, v]) => [k, Number(v) || 0])),
  };
  if ((Number(o.version) || 1) >= 3) return d;
  // Migrate files saved before version 3: "Home and car" -> "Household", untouched "Work" context -> "Office".
  const area = (a) => (a.toLowerCase() === "home and car" ? "Household" : a);
  d = {
    ...d,
    horizons: { ...d.horizons, areas: d.horizons.areas.map(area) },
    projects: d.projects.map((p) => ({ ...p, horizon: p.horizon ? area(p.horizon) : null })),
    sweepPrompts: d.sweepPrompts.map((s) => (s.toLowerCase().startsWith("home and car:") ? "Household:" + s.slice(s.indexOf(":") + 1) : s)),
    checklists: d.checklists.map((c) => (c.name.toLowerCase() === "home and car check-in" ? { ...c, name: "Household check-in" } : c)),
  };
  const sameOldContexts = d.contexts.length === OLD_DEFAULT_CONTEXTS.length && d.contexts.every((c, idx) => c === OLD_DEFAULT_CONTEXTS[idx]);
  if (!sameOldContexts) return d;
  return {
    ...d,
    contexts: [...DEFAULT_CONTEXTS],
    items: d.items.map((i) => (i.context === "Work" ? { ...i, context: "Office" } : i)),
    places: d.places.map((p) => (p.context === "Work" ? { ...p, context: "Office" } : p)),
  };
}

/** The same keys and order as Android AppData.toJson() (version 3). */
export function dataToJson(d) {
  const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined));
  return {
    version: 3, lessons: d.lessons, myName: d.myName, reviewDates: d.reviewDates, zeroDays: d.zeroDays, revived: d.revived,
    switches: d.switches, onboarded: d.onboarded, sweepPrompts: d.sweepPrompts, drafts: d.drafts, assistantName: d.assistantName,
    places: d.places, reviewLog: d.reviewLog, aiOutcomes: d.aiOutcomes, usage: d.usage,
    items: d.items.map(clean), projects: d.projects.map(clean), checklists: d.checklists, horizons: d.horizons, contexts: d.contexts,
    ...(d.lastReview ? { lastReview: d.lastReview } : {}),
  };
}

// ---------- queries & Now ranking ----------

export const on = (d, key) => d.switches[key] ?? true;
export const inbox = (d) => d.items.filter((i) => i.kind === "INBOX");
export const toReview = (d) => d.items.filter((i) => i.kind === "REVIEW");
export const projectFor = (d, i) => d.projects.find((p) => p.id === i.projectId) ?? null;
export const nextActionsFor = (d, p) => d.items.filter((i) => i.projectId === p.id && i.kind === "NEXT");
export const activeProjects = (d) => d.projects.filter((p) => !p.done && !p.someday);
export const stalledProjects = (d) => activeProjects(d).filter((p) => !d.items.some((i) => i.projectId === p.id && ["NEXT", "WAITING", "CALENDAR"].includes(i.kind)));
export const people = (d) => [...new Set(d.items.map((i) => i.person?.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
export const todayPicks = (d, t = todayStr()) => d.items.filter((i) => isToday(i, t)).sort((a, b) => actionScore(b, d) - actionScore(a, d));
export function doneOn(d, day = todayStr()) {
  const start = parseDate(day).getTime(), end = parseDate(addDays(day, 1)).getTime();
  return d.items.filter((i) => i.kind === "DONE" && (i.doneAt ?? 0) >= start && (i.doneAt ?? 0) < end).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));
}

export function actionScore(i, d, timeLimit = null) {
  let score = 0;
  const p = projectFor(d, i);
  if (p) score += 3 + (nextActionsFor(d, p).length === 1 ? 1 : 0);
  if (i.person != null) score += 0.5;
  if (timeLimit != null && i.minutes != null) score += (2 * i.minutes) / timeLimit;
  if (i.minutes == null) score -= 0.5;
  score += Math.min(ageDays(i), 30) / 15;
  return score;
}
export const suggestAction = (cands, d, timeLimit, skip = 0) => [...cands].sort((a, b) => actionScore(b, d, timeLimit) - actionScore(a, d, timeLimit))[skip] ?? null;

const AWAY_WORDS = ["errand", "shop", "grocer", "store", "market", "pharmac", "mall", "agenda", "outside"];

export function isAwayContext(context) {
  if (!context) return false;
  const parts = String(context).toLowerCase().split(/[^a-z]+/).filter(Boolean);
  return AWAY_WORDS.some((w) => parts.some((p) => p.startsWith(w)));
}

/**
 * The order "Do this one" walks through when you tap Another: Today list first, then the rest of Next actions,
 * with errands, shopping and agendas placed last so startable actions come first.
 */
export function rankForNow(todayList, restList, d, timeLimit = null) {
  const byScore = (a, b) => actionScore(b, d, timeLimit) - actionScore(a, d, timeLimit);
  const combined = [...[...todayList].sort(byScore), ...[...restList].sort(byScore)];
  const seen = new Set();
  const unique = combined.filter((i) => (seen.has(i.id) ? false : (seen.add(i.id), true)));
  return [...unique.filter((i) => !isAwayContext(i.context)), ...unique.filter((i) => isAwayContext(i.context))];
}

/** Actions you could start right now for the 2-minute nudge (skips errands, shopping, agendas, person-bound or bare list words). */
export function startableNow(d, actions) {
  const prefixes = ["buy ", "get ", "pick up", "purchase ", "return ", "drop off"];
  return actions.filter((i) => {
    const title = i.title.trim().toLowerCase();
    return i.context != null && !isAwayContext(i.context) && i.person == null &&
      !isAwayContext(projectFor(d, i)?.title) &&
      !prefixes.some((p) => title.startsWith(p)) &&
      title.split(/\s+/).filter(Boolean).length >= 2;
  });
}

export function tinyStart(d, actions) {
  const cands = startableNow(d, actions);
  if (!cands.length) return null;
  return [...cands].sort((a, b) => ((a.minutes ?? 10) - (b.minutes ?? 10)) || (actionScore(b, d) - actionScore(a, d)))[0];
}

export function surfaceTickler(d, t = todayStr()) {
  let changed = false;
  const items = d.items.map((i) => {
    if ((i.kind === "SOMEDAY" || i.kind === "REFERENCE") && i.date && i.date <= t) { changed = true; return { ...i, kind: "INBOX", date: null }; }
    return i;
  });
  return changed ? { ...d, items } : d;
}

export function freshStart(d, t = todayStr(), now = Date.now()) {
  let parked = 0, back = 0;
  const items = d.items.map((i) => {
    if (i.kind === "NEXT" && ageDays(i, now) > 30) { parked++; return { ...i, kind: "SOMEDAY" }; }
    if (i.kind === "CALENDAR" && i.date && i.date < t) { back++; return { ...i, kind: "INBOX", date: null }; }
    return i;
  });
  return [{ ...d, items }, [parked, back]];
}

// ---------- weekly review & templates ----------

export const WEEKLY_REVIEW_STEPS = [
  "Empty the inbox: clarify every item until it reads zero",
  "Get email and paper inboxes to zero, and capture anything still on your mind",
  "Are your projects up to date? Remove duplicates and anything finished",
  "Does every project have a next action?",
  "Clean up next actions you've already done",
  "Check Waiting For: who do you need to follow up with?",
  "Look at the calendar and bring-forward items for the coming days",
  "Any Someday/Maybe items to make active projects now?",
  "Do your projects still serve your goals and areas of focus?",
];

export function defaultChecklists() {
  return [makeChecklist({ name: "Start of day", frequency: "Daily", steps: [
    "Check email and deal with anything urgent", "Empty the physical in-basket", "Clarify the app inbox", "Review today's calendar and the Do next page",
  ] })];
}

export const CHECKLIST_TEMPLATES = [
  { name: "Weekly review", frequency: "Weekly", steps: WEEKLY_REVIEW_STEPS },
  { name: "Monthly review", frequency: "Monthly", steps: [
    "Read your purpose and vision. Still true?", "Go through each area of focus: anything slipping?", "Check each goal has at least one active project",
    "Sweep Someday/Maybe: promote, keep or delete", "Look at next month's calendar and bring-forward items", "Review your checklists: still useful, anything to add?"] },
  { name: "Monthly financial check", frequency: "Monthly", steps: [
    "Write down bank, card and line-of-credit balances", "Compare with last month: is debt going down?", "Check bills due this month and set reminders",
    "Review subscriptions: cancel what you don't use", "Move money to savings and investment goals", "Look ahead at big expenses in the next 3 months", "File receipts and statements"] },
  { name: "Quarterly review", frequency: "As needed", steps: [
    "Reread your 12 to 18 month goals: on track, change, or drop?", "Rewrite your 2 to 5 year vision if it has shifted",
    "List what you finished this quarter and what it served", "Pick one or two projects to start next quarter"] },
  { name: "Start of workday", frequency: "Daily", steps: [
    "Check email and deal with anything urgent", "Empty the physical in-basket", "Clarify the app inbox", "Review today's calendar", "Pick the next actions for today from Do next"] },
  { name: "End of workday", frequency: "Daily", steps: [
    "Capture anything still on your mind", "Tick off what you finished", "Look at tomorrow's calendar", "Clear the desk for tomorrow"] },
  { name: "Travel prep", frequency: "As needed", steps: [
    "Passport, ID, tickets and bookings", "Chargers, medications, toiletries", "Clothes for the forecast", "Arrange mail, plants and pets", "Set an out-of-office reply"] },
  { name: "Home upkeep", frequency: "Monthly", steps: [
    "Check smoke and CO detectors", "Change or clean filters", "Walk around: anything broken or leaking?", "Car: oil, tires, washer fluid, upcoming service"] },
  { name: "Mindsweep prompts", frequency: "Weekly", steps: [
    "Work: projects, people, meetings, things to decide", "Home: repairs, purchases, paperwork", "Money: bills, taxes, savings, things to sell",
    "Family and friends: plans, promises, birthdays", "Health: appointments, fitness, medications", "Learning and fun: courses, trips, hobbies",
    "Anything you're waiting on from someone"] },
];

export const AREA_CHECKINS = {
  "Physical health": ["Sleep, food and exercise this month: how was it?", "Any checkups or appointments due?", "One small change to try next month"],
  "Spiritual": ["Time for reflection, meditation or practice this month?", "What am I grateful for?", "Anything weighing on me to address?"],
  "Financial": ["Run the monthly financial check", "Progress on debt and savings goals?", "Any money decision waiting on me?"],
  "Family and relationships": ["Quality time with each person who matters?", "Any promises or plans to follow up on?", "Birthdays and events coming up"],
  "Household": ["Anything broken or overdue around the home?", "Car service and insurance dates", "One space to tidy or organize"],
  "Career and work": ["Am I growing in my role?", "Relationships at work: anyone to reach out to?", "Skills to build next"],
};

export function areaCheckin(area) {
  const key = Object.keys(AREA_CHECKINS).find((k) => k.toLowerCase() === area.toLowerCase());
  return makeChecklist({ name: `${area} check-in`, frequency: "Monthly",
    steps: key ? AREA_CHECKINS[key] : [`How is ${area} going this month?`, "Anything slipping that needs a project?", "One action to take next"] });
}

// ---------- habits ----------

function weekOf(s) { const d = parseDate(s); const dow = (d.getDay() + 6) % 7; return dateStr(new Date(d.getFullYear(), d.getMonth(), d.getDate() - dow)); }

export function habits(d, today = todayStr()) {
  const weeks = new Set(d.reviewDates.filter(validDate).map(weekOf));
  let w = weekOf(today);
  if (!weeks.has(w)) w = addDays(w, -7);
  let reviewStreak = 0;
  while (weeks.has(w)) { reviewStreak++; w = addDays(w, -7); }
  const days = new Set(d.zeroDays);
  let day = days.has(today) ? today : addDays(today, -1);
  let zeroStreak = 0;
  while (days.has(day)) { zeroStreak++; day = addDays(day, -1); }
  const reviews = new Set(d.reviewDates).size;
  const points = reviews * 10 + days.size * 2 + d.revived * 5;
  return { reviewStreak, zeroStreak, zeroDays: days.size, reviews, revived: d.revived, points, level: 1 + Math.floor(points / 50), toNextLevel: 50 - (points % 50) };
}

// ---------- review brief ----------

export const FINDING = {
  INBOX: "Inbox to clarify",
  STALLED: "Projects with no next action",
  QUIET: "Projects with no progress for a week",
  OVERDUE: "Calendar items in the past",
  FOLLOW_UP: "Waiting too long",
  VAGUE: "Next actions that look vague",
  STALE: "Next actions sitting for over a month",
  UNSERVED: "Goals and areas with no active project",
};

export function reviewBrief(d, t = todayStr(), now = Date.now()) {
  const out = [];
  const inb = inbox(d), rev = toReview(d);
  if (inb.length || rev.length) out.push({ type: "INBOX", text: `${inb.length} in the inbox, ${plural(rev.length, "AI suggestion")} to review` });
  const stalled = stalledProjects(d);
  const stalledIds = new Set(stalled.map((p) => p.id));
  stalled.forEach((p) => out.push({ type: "STALLED", text: p.title, projectId: p.id }));
  stuckProjects(d, now).filter((p) => !stalledIds.has(p.id)).forEach((p) => {
    out.push({ type: "QUIET", text: `${p.title} (${quietText(d, p, now).toLowerCase()})`, projectId: p.id });
  });
  d.items.filter((i) => i.kind === "CALENDAR" && i.date && i.date < t).forEach((i) => out.push({ type: "OVERDUE", text: `${i.title} (${i.date})`, itemId: i.id }));
  d.items.filter((i) => i.kind === "WAITING").filter((w) => (w.date ? w.date <= t : now - w.createdAt > 7 * DAY)).forEach((w) => {
    out.push({ type: "FOLLOW_UP", text: `${w.title} (${w.person ?? "someone"}, ${Math.trunc((now - w.createdAt) / DAY)} days)`, itemId: w.id });
  });
  const next = d.items.filter((i) => i.kind === "NEXT");
  next.filter((i) => looksVague(i.title)).forEach((i) => out.push({ type: "VAGUE", text: i.title, itemId: i.id }));
  next.filter((i) => now - i.createdAt > 30 * DAY && !looksVague(i.title)).forEach((i) => out.push({ type: "STALE", text: i.title, itemId: i.id }));
  const act = activeProjects(d);
  [...d.horizons.goals, ...d.horizons.areas].filter((h) => !act.some((p) => p.horizon === h)).forEach((h) => out.push({ type: "UNSERVED", text: h }));
  return out;
}

const ACTION_VERBS = new Set(("add apply arrange ask back backup book bring buy call cancel change check choose clean clear collect compare confirm contact copy create " +
  "decide delete discuss do download draft drop edit email fill find finish fix follow get give go google install invite list listen look mail make " +
  "measure meet message move mow order organize outline pack pay phone pick plan post practice prepare print put read register remind renew reply " +
  "research return review schedule search sell send set share sign sort start submit take talk test text thank tidy try update upload visit wash watch write").split(" "));

export function looksVague(title) {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return false;
  const first = words[0].toLowerCase().replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "");
  return words.length <= 1 || (!ACTION_VERBS.has(first) && words.length <= 4);
}

export function health(d, t = todayStr()) {
  const b = reviewBrief(d, t);
  const n = (k) => b.filter((f) => f.type === k).length;
  return { date: t, inbox: inbox(d).length + toReview(d).length, stalled: stalledProjects(d).length, followUps: n("FOLLOW_UP"),
    overdue: n("OVERDUE"), stale: n("STALE"), nextActions: d.items.filter((i) => i.kind === "NEXT").length };
}

export function aiRates(d, month = null) {
  const rows = Object.entries(d.aiOutcomes).filter(([k]) => month == null || k.startsWith(month + "|"));
  const sum = (k) => rows.filter(([key]) => key.endsWith("|" + k)).reduce((a, [, v]) => a + v, 0);
  const r = { accepted: sum("accepted"), edited: sum("edited"), rejected: sum("rejected") };
  r.total = r.accepted + r.edited + r.rejected;
  r.pct = (n) => (r.total === 0 ? 0 : Math.round((100 * n) / r.total));
  return r;
}

// ---------- guided mind sweep ----------

export const DEFAULT_SWEEP = [
  ["Work", "Think about work. Any projects started but not finished? Anything you promised someone? Meetings to prepare for or follow up on? Emails you've been avoiding?"],
  ["Family and relationships", "Think about the people closest to you: your partner, your kids, your parents, your friends. Anything you've been meaning to do with them or for them? A conversation you need to have? Birthdays or events coming up?"],
  ["Money", "Think about money. Bills, debts, savings, taxes. Is everything the way you want it to be? Any subscriptions or memberships to cancel before they renew? Anything to buy, sell or return? Any ideas about money lately?"],
  ["Health", "Think about your health. Appointments to book, prescriptions to renew, exercise, sleep, food. Anything you've been putting off?"],
  ["Household", "Think about your home, your car and everything around them. Anything broken, worn out or overdue? Repairs, cleaning, things to organize, replace or get rid of? Car service, insurance, registration?"],
  ["Personal growth", "Think about your inner life. Reflection, faith, learning, books, courses, skills. Anything you want to start, or come back to?"],
  ["Fun and ideas", "Think about fun. Trips, hobbies, things to try, places to go, people to see. Any ideas you've had lately, even half-formed ones?"],
  ["Waiting on others", "Think about what you're waiting for from other people. Replies, callbacks, things you lent out, orders and deliveries, decisions someone else has to make."],
  ["Anything else", "Anything else on your mind? Anything nagging at you that hasn't come up yet?"],
].map(([name, prompt]) => ({ name, prompt }));

export function sweepAreas(d) {
  const base = d.sweepPrompts.length === 0 ? DEFAULT_SWEEP : d.sweepPrompts.map((line) => {
    const i = line.indexOf(":");
    return i > 0 && line.slice(0, i).trim() ? { name: line.slice(0, i).trim(), prompt: line.slice(i + 1).trim() } : null;
  }).filter(Boolean);
  const extra = d.horizons.areas.filter((a) => !base.some((b) => b.name.toLowerCase() === a.toLowerCase()))
    .map((a) => ({ name: a, prompt: `Think about ${a}. Anything slipping, anything you want to change, any ideas or loose ends?` }));
  const all = [...base, ...extra];
  return [...all.filter((a) => a.name.toLowerCase() !== "anything else"), ...all.filter((a) => a.name.toLowerCase() === "anything else")];
}

// ---------- snapshots sent to the AI ----------

export function reviewSnapshot(d, today) {
  const weekAgo = Date.now() - 7 * DAY;
  const L = [];
  L.push(`Today: ${today}`);
  L.push(`Purpose: ${d.horizons.purpose.slice(0, 300)}`);
  L.push(`Goals: ${d.horizons.goals.join("; ")}`);
  L.push(`Areas of focus: ${d.horizons.areas.join("; ")}`);
  L.push(`Inbox count: ${inbox(d).length}`);
  L.push("Done in the last 7 days: " + d.items.filter((i) => i.kind === "DONE" && (i.doneAt ?? 0) > weekAgo).map((i) => i.title).join("; "));
  L.push("Active projects:");
  activeProjects(d).forEach((p) => {
    const nas = nextActionsFor(d, p).map((i) => i.title).join(" | ") || "NO NEXT ACTION";
    L.push(`- ${p.title} (serves: ${p.horizon ?? "unlinked"}) -> ${nas}`);
  });
  L.push("Next actions not in a project:");
  d.items.filter((i) => i.kind === "NEXT" && i.projectId == null).forEach((i) => L.push(`- ${i.title} @${i.context ?? "none"}`));
  L.push("Waiting for:");
  d.items.filter((i) => i.kind === "WAITING").forEach((i) => L.push(`- ${i.title} (${i.person ?? "someone"})`));
  L.push("Someday/Maybe:");
  d.items.filter((i) => i.kind === "SOMEDAY").forEach((i) => L.push(`- ${i.title}`));
  d.projects.filter((p) => p.someday).forEach((p) => L.push(`- project: ${p.title}`));
  return L.join("\n") + "\n";
}

export function startSnapshot(d, today = todayStr()) {
  const L = [];
  L.push(`Today: ${today}`);
  L.push(`Inbox: ${inbox(d).length} unclarified, ${toReview(d).length} AI suggestions to review`);
  L.push("Calendar items in the app (date-specific):");
  d.items.filter((i) => i.kind === "CALENDAR").sort((a, b) => (a.date ?? today).localeCompare(b.date ?? today)).slice(0, 30).forEach((i) => L.push(`- ${i.date}: ${i.title}`));
  L.push("Active projects:");
  activeProjects(d).forEach((p) => L.push(`- ${p.title} -> ` + (nextActionsFor(d, p).map((i) => i.title).join(" | ") || "NO NEXT ACTION")));
  L.push("Next actions (age in days):");
  d.items.filter((i) => i.kind === "NEXT").slice(0, 80).forEach((i) => L.push(`- ${i.title} @${i.context ?? "none"} (${ageDays(i)}d)`));
  L.push("Waiting for:");
  d.items.filter((i) => i.kind === "WAITING").forEach((i) => L.push(`- ${i.title} (${i.person ?? "someone"}, ${ageDays(i)}d)`));
  return L.join("\n") + "\n";
}

const DOW = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

export function assistantSnapshot(d, today = todayStr()) {
  const open = d.items.filter((i) => i.kind !== "DONE" && i.kind !== "TRASH");
  const ids = open.map((i) => i.id);
  const L = [];
  L.push(`Today is ${today} (${DOW[parseDate(today).getDay()]}).`);
  L.push("Phone calendar: not available (permission not given, or nothing scheduled).");
  L.push(`Contexts: ${d.contexts.join(", ")}`);
  L.push(`Areas of focus: ${d.horizons.areas.join(", ").trim() || "-"}`);
  L.push(`Goals: ${d.horizons.goals.join(", ").trim() || "-"}`);
  L.push("Projects: " + activeProjects(d).map((p) =>
    p.title +
    (p.outcome.trim() ? ` (done = ${p.outcome})` : "") +
    ` [${quietText(d, p).toLowerCase()}]` +
    (p.horizon ? ` [serves: ${p.horizon}]` : "") +
    (p.docs?.length ? ` [docs: ${p.docs.map((x) => x.name).join(", ")}]` : "")
  ).join("; "));
  const somedayProjects = d.projects.filter((p) => !p.done && p.someday);
  if (somedayProjects.length) L.push("Someday/Maybe projects: " + somedayProjects.map((p) => p.title).join("; "));
  L.push("Items, numbered (kind | title | context | person | project | date | age in days):");
  open.forEach((it, i) => {
    const notes = it.notes.trim() ? " | notes: " + it.notes.replace(/\n/g, " ").slice(0, 300) : "";
    L.push(`[${i + 1}] ${it.kind.toLowerCase()} | ${it.title} | ${it.context ?? "-"} | ${it.person ?? "-"} | ${projectFor(d, it)?.title ?? "-"} | ${it.date ?? "-"} | ${ageDays(it)}${notes}`);
  });
  if (logs(d).length) L.push("Logs kept under goals and projects, with totals worked out by the app:", logList(d, today));
  const done = d.items.filter((i) => i.kind === "DONE").sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0)).slice(0, 15);
  if (done.length) L.push("Recently done: " + done.map((i) => i.title).join("; "));
  L.push(`Weekly reviews done: ${d.reviewDates.length}, last: ${d.lastReview ?? "never"}`);
  return [L.join("\n") + "\n", ids];
}

// ---------- assistant changes & mind map requests ----------

const ADDABLE = new Set(["INBOX", "NEXT", "WAITING", "CALENDAR", "SOMEDAY", "REFERENCE"]);

function unreadableAssistant(raw) {
  const text = raw.trim();
  if (!text.startsWith("{") && !text.startsWith("```")) return { reply: text, changes: [], summary: "", map: null };
  const m = text.match(/"reply"\s*:\s*"((?:[^"\\]|\\.)*)"/);
  let said = m?.[1] ?? "";
  if (said) { try { said = JSON.parse(`{"r":"${said}"}`).r; } catch {} }
  const cutOff = "That was a lot of changes for one go and my answer got cut off, so nothing is ready to apply. Try asking for a few changes at a time, for example one project at a time.";
  return { reply: said.trim() ? `${said} ${cutOff}` : cutOff, changes: [], summary: "", map: null };
}

function parseMapScope(m, ids, d) {
  if (!m || typeof m !== "object") return null;
  const name = str(m.name)?.trim() ?? null;
  const findProject = (t) => {
    const open = d.projects.filter((p) => !p.done);
    const low = t.toLowerCase();
    return open.find((p) => p.title.toLowerCase() === low) ??
      open.find((p) => p.title.toLowerCase().includes(low) || low.includes(p.title.toLowerCase())) ?? null;
  };
  const scope = String(m.scope ?? "").toLowerCase();
  if (scope === "everything" || scope === "all") return { kind: "everything" };
  if (scope === "project" && name) {
    const p = findProject(name);
    return p ? { kind: "project", projectId: p.id } : null;
  }
  if ((scope === "area" || scope === "goal" || scope === "horizon") && name) {
    const all = [...d.horizons.goals, ...d.horizons.areas];
    const low = name.toLowerCase();
    const hit = all.find((h) => h.toLowerCase() === low) ?? all.find((h) => h.toLowerCase().includes(low) || low.includes(h.toLowerCase()));
    return hit ? { kind: "horizon", name: hit } : null;
  }
  if (scope === "person" && name) {
    const ppl = people(d);
    const low = name.toLowerCase();
    const hit = ppl.find((p) => p.toLowerCase() === low) ?? ppl.find((p) => p.toLowerCase().includes(low));
    return hit ? { kind: "person", name: hit } : null;
  }
  if (scope === "topic") {
    const ps = [...new Set((Array.isArray(m.projects) ? m.projects : []).map((t) => findProject(String(t ?? ""))?.id).filter(Boolean))];
    const its = Array.isArray(m.items) ? m.items.map((n) => ids[Number(n) - 1]).filter(Boolean) : [];
    if (!ps.length && !its.length) return null;
    if (ps.length === 1 && its.every((id) => d.items.find((i) => i.id === id)?.projectId === ps[0])) {
      return { kind: "project", projectId: ps[0] };
    }
    return { kind: "topic", title: str(m.title) ?? name ?? "Mind map", projectIds: ps, itemIds: its };
  }
  return null;
}

export function parseAssistant(raw, ids, d) {
  const s = raw.indexOf("{"), e = raw.lastIndexOf("}");
  if (s < 0 || e <= s) return unreadableAssistant(raw);
  let o;
  try { o = JSON.parse(raw.slice(s, e + 1)); } catch { return unreadableAssistant(raw); }
  const refs = (c) => (Array.isArray(c.items) ? c.items.map((n) => ids[Number(n) - 1]).filter(Boolean) : []);
  const changes = (Array.isArray(o.changes) ? o.changes : []).map((c) => {
    if (!c || typeof c !== "object") return null;
    const op = c.op;
    if (op === "add") {
      const kRaw = str(c.kind)?.toUpperCase();
      const kind = kRaw && ADDABLE.has(kRaw) ? kRaw : "NEXT";
      const notes = str(c.notes) ?? "";
      const fallbackTitle = notes.split("\n")[0]?.slice(0, 60)?.trim() || "";
      const title = String(c.title ?? "").trim() || fallbackTitle;
      if (!title) return null;
      const ctx = kind === "NEXT" ? str(c.context) : null;
      return {
        op, itemIds: [],
        add: makeItem({
          title, notes, kind,
          context: ctx ? d.contexts.find((x) => x.toLowerCase() === ctx.toLowerCase()) ?? null : null,
          person: str(c.person), date: validDate(c.date),
        }),
        addProject: str(c.project),
      };
    }
    if (op === "add_project") {
      const title = String(c.title ?? "").trim();
      if (!title) return null;
      return {
        op, itemIds: [],
        newProject: makeProject({ title, outcome: str(c.outcome) ?? "", horizon: str(c.horizon), someday: !!c.someday }),
      };
    }
    if (op === "log") { const entry = entryFrom(d, c); return entry && { op, itemIds: [], entry }; }
    if (op === "unlog") {
      const log = logNamed(d, String(c.log ?? "")), entry = log && entryFrom(d, c);
      return entry && { op, itemIds: [log.id], entry };
    }
    if (op === "log_weight") { const weighIn = weighInOf(c); return weighIn && { op, itemIds: [], weighIn, weightGoal: str(c.goal) }; }
    if (op === "set_notes") {
      // The assistant only sees the start of a long note, so it never rewrites a log: older entries would be lost.
      const r = refs(c).filter((id) => !d.items.some((i) => i.id === id && isLog(i)));
      return r.length ? { op, itemIds: r, value: typeof c.value === "string" ? c.value : "" } : null;
    }
    if (["set_person", "set_context", "set_project", "set_kind", "set_date", "rename", "complete"].includes(op)) {
      const r = refs(c);
      return r.length ? { op, itemIds: r, value: str(c.value) } : null;
    }
    return null;
  }).filter(Boolean);
  return {
    reply: String(o.reply ?? "").trim() || raw.trim(),
    changes,
    summary: String(o.summary ?? ""),
    map: parseMapScope(o.map, ids, d),
  };
}

export function describeChange(d, c) {
  const names = c.itemIds.map((id) => d.items.find((i) => i.id === id)?.title).filter(Boolean);
  const list = names.length <= 3 ? names.map((n) => `"${n}"`).join(", ") : `${names.length} items`;
  switch (c.op) {
    case "set_person": return `Give ${list} to ${c.value ?? "no one"}`;
    case "set_context": return say(`Set context of ${list} to @${c.value}`, `Set the place or tool of ${list} to ${contextLabel(c.value ?? "none")}`);
    case "set_project": return `Move ${list} to project ${c.value}`;
    case "set_kind": return `Move ${list} to ${c.value ? kindLabel(parseKind(c.value)) : "?"}`;
    case "set_date": return `Set date of ${list} to ${c.value ?? "none"}`;
    case "set_notes": return `Update the notes on ${list}`;
    case "rename": return `Rename ${list} to "${c.value}"`;
    case "complete": return `Mark ${list} done`;
    case "log": {
      const under = targetName(d, c.entry.target);
      return `Log ${c.entry.text} for ${c.entry.date} in your ${c.entry.log} log${under ? `, under "${under}"` : ""}`;
    }
    case "unlog": return `Take ${c.entry.text} on ${c.entry.date} out of your ${c.entry.log} log`;
    case "log_weight": return `Log ${amountOf(c.weighIn)} for ${c.weighIn.date} in your weight log`;
    case "add": {
      return `Add "${c.add?.title}" to ${listName(c.add?.kind ?? "NEXT")}` + (c.addProject ? ` (project ${c.addProject})` : "");
    }
    case "add_project": {
      const p = c.newProject;
      if (!p) return "New project";
      return `Start ${p.someday ? w("Someday/Maybe ") : ""}project "${p.title}"` + (p.outcome.trim() ? `, done when ${p.outcome}` : "");
    }
    default: return c.op;
  }
}

export function applyChanges(data, changes) {
  let d = data;
  const projectId = (title) => {
    if (!title || !title.trim()) return null;
    const p = d.projects.find((x) => x.title.toLowerCase() === title.toLowerCase() && !x.done) ??
      d.projects.find((x) => x.title.toLowerCase() === title.toLowerCase());
    if (p) return p.id;
    const np = makeProject({ title }); d = { ...d, projects: [...d.projects, np] }; return np.id;
  };
  for (const c of changes) {
    if (c.op === "add_project" && c.newProject) {
      if (!d.projects.some((p) => p.title.toLowerCase() === c.newProject.title.toLowerCase() && !p.done)) {
        d = { ...d, projects: [...d.projects, c.newProject] };
      }
      continue;
    }
    if (c.op === "log") { d = addToLog(d, c.entry); continue; }
    if (c.op === "unlog") { d = removeFromLog(d, c.itemIds[0], c.entry.date, c.entry.text); continue; }
    if (c.op === "log_weight") { d = logWeight(d, c.weighIn, c.weightGoal); continue; }
    if (c.op === "add" && c.add) {
      const pid = projectId(c.addProject);
      d = { ...d, items: [...d.items, { ...c.add, projectId: pid }] };
      continue;
    }
    const pid = c.op === "set_project" ? projectId(c.value) : null;
    const ctx = c.op === "set_context" ? d.contexts.find((x) => x.toLowerCase() === String(c.value).toLowerCase()) ?? c.value : null;
    d = {
      ...d,
      items: d.items.map((it) => {
        if (!c.itemIds.includes(it.id)) return it;
        switch (c.op) {
          case "set_person": return { ...it, person: c.value?.trim() || null };
          case "set_context": return { ...it, context: ctx };
          case "set_project": return { ...it, projectId: pid };
          case "set_kind": {
            if (String(c.value).toLowerCase() === "trash") return null;
            const k = parseKind(c.value);
            return { ...it, kind: k, doneAt: k === "DONE" ? Date.now() : it.doneAt };
          }
          case "set_date": return { ...it, date: validDate(c.value) };
          case "set_notes": return { ...it, notes: c.value ?? "" };
          case "rename": { const t = c.value?.trim() || it.title; return { ...it, title: t, captured: it.captured ?? (it.title !== t ? it.title : null) }; }
          case "complete": return { ...it, kind: "DONE", doneAt: Date.now() };
          default: return it;
        }
      }).filter(Boolean),
    };
    if (ctx && !d.contexts.includes(ctx)) d = { ...d, contexts: [...d.contexts, ctx] };
  }
  return d;
}

// ---------- learning from corrections ----------

export function lessonFor(captured, ai, chosen) {
  const changes = [];
  if (ai.destination !== chosen.destination) changes.push(`filed it as ${chosen.destination} instead of ${ai.destination}`);
  if ((ai.context ?? "").toLowerCase() !== (chosen.context ?? "").toLowerCase() && chosen.context != null) changes.push(`used context ${chosen.context} instead of ${ai.context ?? "none"}`);
  if ((ai.project ?? "").toLowerCase() !== (chosen.project ?? "").toLowerCase() && chosen.project != null) changes.push(`put it in project "${chosen.project}"`);
  if (ai.title.trim() !== chosen.title.trim() && !["trash", "reference", "someday"].includes(chosen.destination)) changes.push(`reworded it to "${chosen.title.slice(0, 120)}"`);
  if (!changes.length) return null;
  return `For "${captured.slice(0, 120)}" you suggested ${ai.destination} "${ai.title.slice(0, 80)}"; I ` + changes.join(", ") + ".";
}

export const DESTINATIONS = [
  ["next", "Next action"], ["project", "Project"], ["do_now", "Do it now (<2 min)"], ["waiting", "Delegate"],
  ["calendar", "Calendar"], ["someday", "Someday/Maybe"], ["reference", "Reference"], ["trash", "Trash"],
];
export function destinationKind(d) {
  return { waiting: "WAITING", calendar: "CALENDAR", someday: "SOMEDAY", reference: "REFERENCE", trash: "TRASH", do_now: "DONE" }[d] ?? "NEXT";
}
export function destinationLabel(d) {
  return w({ project: "New project", do_now: "Do it now", waiting: "Waiting for", calendar: "Calendar", someday: "Someday/Maybe", reference: "Reference", trash: "Delete" }[d] ?? "Next action");
}

export function proposalToReviewItem(p, source) {
  return makeItem({
    title: p.title, notes: p.quote ?? "", kind: "REVIEW", context: p.context, person: p.person, date: p.date, energy: p.energy,
    minutes: p.minutes, proposed: p.destination, reason: p.reason, source, proposedProject: p.project, proposedOutcome: p.outcome, confidence: p.confidence,
  });
}

export function clearedProposal(i) {
  return { ...i, proposed: null, reason: null, source: null, proposedProject: null, proposedOutcome: null, confidence: null, original: null, captured: i.captured ?? i.original };
}
