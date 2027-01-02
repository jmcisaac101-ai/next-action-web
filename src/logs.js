// Dated logs under any goal or project, and the weight log. The same rules as Logs.kt and WeightLog.kt on Android.
//
// Each log is an ordinary Reference item with a line per entry, newest first: "2027-01-01: 5 km". The goal is a "Goal: ..." line in
// the text and a project is the item's project, so logs sync like any other item. "source" marks it as a log, and says whether
// entries add up or each replaces the last. Nothing here touches the screen, storage or network.
import { activeProjects, addDays, makeItem, on, todayStr } from "./model.js";

export const LOG_SUM = "log:sum";
export const LOG_LATEST = "log:latest";
export const LOG_WEIGHT = "log:weight";
export const WEIGHT_LOG = "Weight log";
const GOAL_LINE = "Goal: ";

const low = (s) => String(s ?? "").trim().toLowerCase();
const eq = (a, b) => low(a) === low(b);
const lines = (s) => String(s ?? "").split("\n");
const byKey = (rows, key) => new Map(rows.map((r) => [key(r), r]));
const newestFirst = (a, b) => b.date.localeCompare(a.date);
const region = () => { try { return new Intl.Locale(navigator.language).maximize().region; } catch { return "US"; } };

/** "2027-01-05", or null when there's no such day. */
export function realDay(y, m, d) {
  const x = new Date(y, m - 1, d);
  if (x.getFullYear() !== +y || x.getMonth() !== m - 1 || x.getDate() !== +d) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
const dayOf = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s ?? "").trim()); return m && realDay(+m[1], +m[2], +m[3]); };

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export function dayText(date, today = todayStr()) {
  const [y, m, d] = date.split("-").map(Number);
  return `${MONTH_NAMES[m - 1]} ${d}` + (String(y) === today.slice(0, 4) ? "" : `, ${y}`);
}

// ---------- weights ----------

const LB_PER_KG = 2.20462;
const trimmed = (v) => String(Math.round(v * 100) / 100);
const inUnit = (x, u) => (u === x.unit ? x.value : u === "kg" ? x.value / LB_PER_KG : x.value * LB_PER_KG);
export const amountOf = (x) => `${trimmed(x.value)} ${x.unit}`;
/** Less than this is more likely a misheard number ("in 30 pounds" for "130 pounds") than someone's weight. */
const plausible = (x) => inUnit(x, "lb") >= 70 && inUnit(x, "lb") <= 700;

const WEIGHT_LINE = /^\s*(\d{4}-\d{2}-\d{2}):\s*(\d+(?:\.\d+)?)\s*(lb|kg)\b.*$/;
function weightOf(line) {
  const m = WEIGHT_LINE.exec(line), date = m && dayOf(m[1]);
  return date ? { date, value: +m[2], unit: m[3] } : null;
}
/** Every day in the weight log, newest first. */
export const weighIns = (notes) => lines(notes).map(weightOf).filter(Boolean).sort(newestFirst);

/** True for the log itself, even if it was renamed. Logs kept before there were others have no mark. */
export function isWeightLog(i) {
  if (i.kind !== "REFERENCE") return false;
  if (String(i.source ?? "").startsWith("log:")) return i.source === LOG_WEIGHT;
  return eq(i.title, WEIGHT_LOG) || lines(i.notes).some(weightOf);
}
export const isLog = (i) => i.kind === "REFERENCE" && (i.source === LOG_SUM || i.source === LOG_LATEST || isWeightLog(i));

const weightText = (rows) => [...rows.filter(weightOf).sort((a, b) => newestFirst(weightOf(a), weightOf(b))), ...rows.filter((r) => !weightOf(r))].join("\n");
const weightRows = (notes) => byKey(lines(notes).filter((l) => l.trim()), (l) => weightOf(l)?.date ?? l.trim());

/** Entry by entry: what one side changed wins over what the other left alone, and mine wins when both changed it. */
function mergeRows(m, b, t) {
  return [...new Set([...t.keys(), ...m.keys()])]
    .map((k) => (m.get(k) === b.get(k) ? t.get(k) : t.get(k) === b.get(k) ? m.get(k) : m.get(k) ?? t.get(k))).filter((x) => x !== undefined);
}
export const mergeWeightNotes = (mine, base, theirs) => weightText(mergeRows(weightRows(mine), weightRows(base), weightRows(theirs)));

// ---------- other logs, line by line ----------

const LINE_AMOUNT = /^([$€£]?)(-?\d[\d,]*(?:\.\d+)?)(?!\d|st\b|nd\b|rd\b|th\b)\s*([A-Za-z%°]+(?:\/[A-Za-z]+)?)?/;
function lineOf(line) {
  const m = /^\s*(\d{4}-\d{2}-\d{2}):\s*(.+?)\s*$/.exec(line), date = m && dayOf(m[1]);
  if (!date) return null;
  const a = LINE_AMOUNT.exec(m[2]);
  return { date, text: m[2], value: a ? Number(a[2].replace(/,/g, "")) : null, unit: a ? a[1] || a[3] || "" : "" };
}
export const logLines = (notes) => lines(notes).map(lineOf).filter(Boolean).sort(newestFirst);

const UNITS = {};
Object.entries({ km: "km kms kilometer kilometers kilometre kilometres k", mi: "mi mile miles", m: "m meter meters metre metres", h: "h hr hrs hour hours",
  min: "min mins minute minutes", lb: "lb lbs pound pounds", kg: "kg kgs kilo kilos kilogram kilograms", $: "$ dollar dollars buck bucks" })
  .forEach(([k, v]) => v.split(" ").forEach((x) => { UNITS[x] = k; }));
const unitName = (u) => UNITS[u.toLowerCase()] ?? u.toLowerCase().replace(/s$/, "");
/** What one of each unit is in its family's smallest unit. */
const SIZES = { m: ["length", 1], km: ["length", 1000], mi: ["length", 1609.344], min: ["time", 1], h: ["time", 60], kg: ["mass", LB_PER_KG], lb: ["mass", 1] };
function convert(v, from, to) {
  const a = unitName(from), b = unitName(to);
  if (a === b) return v;
  const x = SIZES[a], y = SIZES[b];
  return x && y && x[0] === y[0] ? (v * x[1]) / y[1] : null;
}

const number = (v) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });
export const amountText = (v, unit) => (["$", "€", "£"].includes(unit) ? (v < 0 ? "-" : "") + unit + number(Math.abs(v))
  : !unit.trim() ? number(v) : number(v) + (unit === "%" ? "" : " ") + unit);

/** Each line by what makes it the same entry on two devices: its day when a day has one value, otherwise its words. */
function rowsOf(notes, byDay) {
  const seen = {};
  return byKey(lines(notes).map((l) => l.trim()).filter(Boolean).map((l) => {
    if (byDay) return [lineOf(l)?.date ?? l, l];
    // Two runs of 5 km on one day are two entries.
    seen[l] = (seen[l] ?? -1) + 1;
    return [`${l}#${seen[l]}`, l];
  }), (r) => r[0]);
}
const textOf = (map) => new Map([...map].map(([k, r]) => [k, r[1]]));
const sortedText = (rows) => [...rows.filter(lineOf).sort((a, b) => newestFirst(lineOf(a), lineOf(b))), ...rows.filter((r) => !lineOf(r))].join("\n");

/** Merges a log that changed in two places, so nothing logged on either side is lost. */
export function mergeLogNotes(mine, base, theirs, source) {
  if (source !== LOG_SUM && source !== LOG_LATEST) return mergeWeightNotes(mine, base, theirs);
  const [m, b, t] = [mine, base, theirs].map((n) => textOf(rowsOf(n, source === LOG_LATEST)));
  return sortedText(mergeRows(m, b, t));
}

// ---------- what a log is for: { goal } or { projectId } ----------

export function logTarget(d, name) {
  if (!low(name)) return null;
  const goal = d.horizons.goals.find((g) => eq(g, name));
  if (goal) return { goal };
  const p = activeProjects(d).find((x) => eq(x.title, name));
  return p ? { projectId: p.id } : null;
}
export const targetName = (d, t) => t?.goal ?? d.projects.find((p) => t && p.id === t.projectId)?.title ?? null;
const sameTarget = (a, b) => !!a && !!b && a.goal === b.goal && a.projectId === b.projectId;

/** Every log except the weight log, which has its own rules. */
export const logs = (d) => d.items.filter((i) => i.kind === "REFERENCE" && (i.source === LOG_SUM || i.source === LOG_LATEST));
const goalNamed = (d, notes) => {
  const g = lines(notes).map((l) => l.trim()).find((l) => low(l).startsWith(low(GOAL_LINE)))?.slice(GOAL_LINE.length);
  return (g && d.horizons.goals.find((x) => eq(x, g))) ?? null;
};
export function targetOf(d, log) {
  if (log.projectId && d.projects.some((p) => p.id === log.projectId)) return { projectId: log.projectId };
  const goal = goalNamed(d, log.notes);
  return goal ? { goal } : null;
}
export const logName = (title) => title.trim().replace(/ log$/i, "").trim();
export function logNamed(d, name, target = null) {
  const same = logs(d).filter((l) => eq(logName(l.title), logName(name))).sort((a, b) => a.createdAt - b.createdAt);
  return same.find((l) => sameTarget(targetOf(d, l), target)) ?? same[0] ?? null;
}

/** "42 km in 6 entries. Last: 5 km on January 8." */
export function logSummary(log, today = todayStr()) {
  const all = logLines(log.notes), last = all[0];
  if (!last) return null;
  const lastText = `${last.text} on ${dayText(last.date, today)}.`;
  if (all.length === 1) return lastText;
  const unit = all.find((l) => l.value != null)?.unit ?? "";
  const values = all.map((l) => (l.value == null ? null : convert(l.value, l.unit, unit)));
  // Words, or units that can't be added together.
  if (values.some((v) => v == null)) return `${all.length} entries. Last: ${lastText}`;
  if (log.source === LOG_SUM) return `${amountText(values.reduce((a, b) => a + b, 0), unit)} in ${all.length} entries. Last: ${lastText}`;
  const change = values[0] - values.at(-1), since = dayText(all.at(-1).date, today);
  return lastText + (Math.abs(change) < 0.005 ? ` Same as ${since}.` : ` ${change < 0 ? "Down" : "Up"} ${amountText(Math.abs(change), unit)} since ${since}.`);
}

// ---------- adding and removing ----------

/** An entry is { date, text, log, target, adds, value, sure, others }. */
export function addToLog(d, e) {
  const old = logNamed(d, e.log, e.target);
  const name = logName(e.log);
  const log = old ?? makeItem({ title: name.charAt(0).toUpperCase() + name.slice(1) + " log", kind: "REFERENCE", source: e.adds ? LOG_SUM : LOG_LATEST });
  let rest = lines(log.notes).filter((l) => l.trim() && !(log.source === LOG_LATEST && lineOf(l)?.date === e.date));
  const linked = old && targetOf(d, old);
  if (!linked && e.target?.goal) rest = [...rest.filter((l) => !low(l).startsWith(low(GOAL_LINE))), GOAL_LINE + e.target.goal];
  const next = { ...log, notes: sortedText([`${e.date}: ${e.text}`, ...rest]), projectId: (!linked && e.target?.projectId) || log.projectId };
  return { ...d, items: old ? d.items.map((i) => (i.id === old.id ? next : i)) : [...d.items, next] };
}

/** Takes one entry out again: the one on that day with this text, or the only one that day. */
export function removeFromLog(d, logId, date, text) {
  return { ...d, items: d.items.map((log) => {
    if (log.id !== logId) return log;
    const rows = lines(log.notes), day = rows.filter((l) => lineOf(l)?.date === date);
    const gone = day.find((l) => text != null && eq(lineOf(l).text, text)) ?? (day.length === 1 ? day[0] : null);
    if (gone == null) return log;
    rows.splice(rows.indexOf(gone), 1);
    return { ...log, notes: rows.join("\n") };
  }) };
}

const WEIGHT_WORDS = /\b(weigh\w*|overweight|slim\w*|(lose|losing|drop|shed|get (down )?to)\b.*\b(lbs?|pounds?|kgs?|kilos?|kilograms?))\b/i;
export const weightLog = (d) => d.items.filter(isWeightLog).sort((a, b) => a.createdAt - b.createdAt)[0] ?? null;
/** The goal the weight log belongs to: the one named in the log, or one about weight by its own words. */
export const weightGoal = (d) => goalNamed(d, weightLog(d)?.notes) ?? d.horizons.goals.find((g) => WEIGHT_WORDS.test(g)) ?? null;
const lastWeight = (d) => weighIns(weightLog(d)?.notes)[0] ?? null;

/** Keeps a weigh-in. A second one for the same day replaces the first, which is also how to fix a wrong number. */
export function logWeight(d, x, goal = null) {
  const old = weightLog(d), log = old ?? makeItem({ title: WEIGHT_LOG, kind: "REFERENCE" });
  const rows = weightRows(log.notes);
  rows.set(x.date, `${x.date}: ${amountOf(x)}`);
  const named = goal && !weightGoal(d) ? d.horizons.goals.find((g) => eq(g, goal)) : null;
  if (named) rows.set(GOAL_LINE + named, GOAL_LINE + named);
  const next = { ...log, source: LOG_WEIGHT, notes: weightText([...rows.values()]) };
  return { ...d, items: old ? d.items.map((i) => (i.id === old.id ? next : i)) : [...d.items, next] };
}

/** When a goal is reworded, its logs follow. */
export const renameLogGoal = (d, old, now) => ({ ...d, items: d.items.map((i) => (!isLog(i) ? i
  : { ...i, notes: lines(i.notes).map((l) => (eq(l, GOAL_LINE + old) ? GOAL_LINE + now : l)).join("\n") })) });

/** "149 lb on January 8. Down 1.5 lb since January 1." */
export function weightSummary(notes, today = todayStr()) {
  const all = weighIns(notes), last = all[0], first = all.at(-1);
  if (!last) return null;
  const change = Math.round((last.value - inUnit(first, last.unit)) * 10) / 10, since = dayText(first.date, today);
  return `${amountOf(last)} on ${dayText(last.date, today)}.` +
    (all.length < 2 ? "" : change === 0 ? ` Same as ${since}.` : ` ${change < 0 ? "Down" : "Up"} ${trimmed(Math.abs(change))} ${last.unit} since ${since}.`);
}

export function loggedText(d, e) {
  const log = logNamed(d, e.log, e.target), name = log && targetName(d, targetOf(d, log));
  return `Logged ${e.text} for ${dayText(e.date)} in your ${log?.title ?? "log"}${name ? `, under "${name}".` : "."}`;
}
export const loggedWeightText = (d, x) => `Logged ${amountOf(x)} for ${dayText(x.date)}${weightGoal(d) ? ` under "${weightGoal(d)}".` : "."}`;

/** True when it's so far from the newest other day that it's probably a slip, and worth a look before it's kept. */
export function farFromLast(d, x) {
  const near = weighIns(weightLog(d)?.notes).find((o) => o.date !== x.date);
  return near && Math.abs(inUnit(x, near.unit) - near.value) > near.value * 0.1 ? near : null;
}

// ---------- understanding "January 1st, 150.5 pounds" ----------
// Older iPhones can't read a "not after a digit" rule in a pattern, so each pattern takes the character before it instead.

const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\b\\.?";
const YEAR = "(?:,?\\s+(20\\d\\d)(?![\\d.]))?";
const BEFORE = "(^|[^\\d.])";
const ISO_DAY = /(^|\W)(20\d\d)-(\d{1,2})-(\d{1,2})\b/;
const MONTH_DAY = new RegExp(`(^|\\W)${MONTH}\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?(?![\\d.])${YEAR}`);
const DAY_MONTH = new RegExp(`${BEFORE}(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}${YEAR}`);
const SLASH_DAY = new RegExp(`${BEFORE}(\\d{1,2})/(\\d{1,2})(?:/(20\\d\\d|\\d\\d))?(?![\\d/])`);
const AMOUNT = new RegExp(`${BEFORE}(\\d{2,3}(?:\\.\\d{1,2})?)(?![\\d.]*\\d)\\s*(lbs?|pounds?|kgs?|kilos?|kilograms?)?(?![a-z])`);
const spoken = (s) => s.toLowerCase().replace(/’/g, "'").replace(/(\d)\s+point\s+(\d)/g, "$1.$2")
  // "68,5 kg", the way much of the world writes it.
  .replace(/\b(\d{2,3}),(\d{1,2})(?=\s*(?:kg|kilo|lb|pound))/g, "$1.$2");
const SAID_TODAY = /\b(today|this morning|tonight)\b/;
const wordsOf = (s) => s.split(/[\s,.!:;]+/).filter(Boolean);
/** Anything besides a day and a weight must be one of these, so "buy 50 pounds of soil" stays an ordinary capture. */
const FILLER = ("i i'm im am was weigh weighed weighing weight weigh-in my is it it's today today's this morning afternoon evening tonight now on at for the " +
  "a of and scale says said log add record track put down in as please hey ok okay done new just").split(" ");
const MISHEARD_FILLER = [...FILLER, ..."you are you're to too two into".split(" ")];

/** Finds the day in lower-case text and gives [day, the text without it]. Today when there's none, null when it can't be right. */
export function takeDay(text, today = todayStr(), country = region()) {
  const cut = (m) => text.slice(0, m.index) + (m[1] ?? "") + " " + text.slice(m.index + m[0].length);
  const day = (y, m, d) => {
    const thisYear = +today.slice(0, 4);
    let x = realDay(y ?? thisYear, m, d);
    if (x && y == null && x > today) x = realDay(thisYear - 1, m, d);
    return x && x <= today ? x : null;
  };
  const month = (t) => MONTH_NAMES.findIndex((n) => n.toLowerCase().startsWith(t.slice(0, 3))) + 1;
  const found = (m, d) => (d ? [d, cut(m)] : null);
  let m;
  if ((m = ISO_DAY.exec(text))) return found(m, day(+m[2], +m[3], +m[4]));
  if ((m = MONTH_DAY.exec(text))) return found(m, day(m[4] ? +m[4] : null, month(m[2]), +m[3]));
  if ((m = DAY_MONTH.exec(text))) return found(m, day(m[4] ? +m[4] : null, month(m[3]), +m[2]));
  if ((m = SLASH_DAY.exec(text))) {
    const a = +m[2], b = +m[3], y = m[4] ? (+m[4] < 100 ? 2000 + +m[4] : +m[4]) : null;
    const order = country === "US" || a === b || b > 12 ? [a, b] : a > 12 ? [b, a] : null;
    return order ? found(m, day(y, ...order)) : null;
  }
  if ((m = /(^|\W)yesterday\b/.exec(text))) return [addDays(today, -1), cut(m)];
  return [today, text];
}

const maybeWeighIn = (t) => t.length <= 120 && !t.includes("?") && (t.match(/\d/g) ?? []).length >= 2;

/** The number as it was heard, believable or not. */
function readWeight(text, { last = null, name = "", today = todayStr(), country = region(), hasGoal = false, filler = FILLER } = {}) {
  if (!maybeWeighIn(text)) return null;
  const said = spoken(text), got = takeDay(said, today, country);
  if (!got) return null;
  const [date, rest] = got, saidDay = rest !== said || SAID_TODAY.test(said);
  const m = AMOUNT.exec(rest);
  if (!m) return null;
  const words = wordsOf(rest.slice(0, m.index) + m[1] + " " + rest.slice(m.index + m[0].length));
  if (words.some((x) => !filler.includes(x) && x !== name.toLowerCase())) return null;
  const value = +m[2], u = m[3] ?? "", weigh = words.some((x) => x.startsWith("weigh")), usual = ["US", "CA"].includes(country) ? "lb" : "kg";
  const unit = u.startsWith("k") ? "kg" : u ? "lb"
    : last && (weigh || Math.abs(value - last.value) <= last.value * 0.1) ? last.unit
    : weigh ? usual : !last && hasGoal && value >= 80 && saidDay ? usual : null;
  return unit ? { date, value, unit } : null;
}

/**
 * Reads a day and a weight, or null when the text says anything else. Without a day it means today; without a year, the latest such
 * day that isn't in the future. A bare number only counts when it's close to the last one, or comes with a day and there's a weight goal.
 */
export function parseWeighIn(text, opts = {}) { const x = readWeight(text, opts); return x && plausible(x) ? x : null; }

/**
 * "today in 30 pounds" is what a phone may hear for "today, 130 pounds". Gives the weights it could have been, likeliest first, to
 * choose from. Nothing is logged from a guess. Empty when the text is fine as it is, or isn't about a weight.
 */
export function guessMisheard(text, { last = null, ...opts } = {}) {
  const heard = readWeight(text, { ...opts, filler: MISHEARD_FILLER });
  if (!heard || heard.unit !== "lb" || heard.value >= 100) return [];
  const was = last && inUnit(last, "lb"), near = (v) => was != null && Math.abs(v - was) <= was * 0.1;
  if (near(heard.value)) return [];
  const all = [200, 100, 300].map((n) => heard.value + n), close = all.filter(near);
  const pick = close.length ? close.sort((a, b) => Math.abs(a - was) - Math.abs(b - was))
    : plausible(heard) ? [] : /\b(in|to|too|two|into|2)\s+\d/i.test(text) ? all.slice(0, 2) : [all[1], all[0]];
  return pick.map((value) => ({ ...heard, value }));
}
export const weighInFrom = (d, text) => parseWeighIn(text, { last: lastWeight(d), name: d.assistantName, hasGoal: weightGoal(d) != null });
export const misheardWeights = (d, text) => guessMisheard(text, { last: lastWeight(d), name: d.assistantName });

const TENS = /\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)\b/i;
/** False when the text has digits, but not these: the AI worked out a number that wasn't said, which needs your OK. */
export const saidNumber = (text, x) => TENS.test(text) || (spoken(text).match(/\d+(?:\.\d+)?/g) ?? []).some((n) => +n === x.value);

const ABOUT_WEIGHT = /\b(weigh\w*|scales?|lbs?|pounds?|kgs?|kilos?|kilograms?|heavier|lighter|gained|lost|down to|up to)\b/i;
/** Worth asking the AI about: it has a number, and either talks about weight or the number is close to the newest weigh-in. */
export function maybeAboutWeight(d, text) {
  if (text.length > 300) return false;
  const numbers = (text.match(/\d+(?:\.\d+)?/g) ?? []).filter((n) => /^\d{2,3}(\.|$)/.test(n)).map(Number);
  if (ABOUT_WEIGHT.test(text)) return numbers.length > 0 || TENS.test(text);
  const last = lastWeight(d);
  return !!last && numbers.some((n) => Math.abs(n - last.value) <= last.value * 0.1);
}

export const WEIGH_IN_SYSTEM = `One person jotted or dictated a note in their to-do app. Decide whether the note is reporting the person's own body weight on one day, in any wording, such as "scale was kinder today, two nineteen and a half" or "finally down to 184 this morning".
It is not a weigh-in when it's a task, a plan or a target ("get down to 180"), an amount lost or gained without the weight itself, someone else's weight, or the weight of a thing. When you can't tell, say it isn't.
Speech-to-text may have split or spelled out the number: "one forty nine point five" is 149.5. Work out the day from today's date; without one it's today. If they repeat or correct themselves, the last one counts. Never make up a number that wasn't said. Use the unit they said, or else the unit of their last weigh-in, or else lb.
"goal" is the one goal from their list that tracking this weight serves, copied exactly, or null.
Reply with only one JSON object, no other text:
{"weighIn": true or false, "date": "YYYY-MM-DD", "value": number, "unit": "lb" or "kg", "goal": string or null}`;

const weekday = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "long" }).toLowerCase(); };
export function weighInBrief(d, text, today = todayStr()) {
  const last = lastWeight(d);
  return `Today is ${today} (${weekday(today)}).\n${last ? `Last weigh-in: ${amountOf(last)} on ${last.date}.\n` : ""}Goals: ${d.horizons.goals.join("; ") || "none"}\nThe note: ${text}`;
}
const jsonIn = (raw) => { try { return JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)); } catch { return null; } };

/** A weigh-in the assistant or the AI reports, checked. */
export function weighInOf(o, today = todayStr()) {
  const date = dayOf(o?.date ?? today), m = typeof o?.value === "string" ? /^\s*(\d+(?:\.\d+)?)\s*(lb|kg)?/i.exec(o.value) : null;
  const x = { date, value: m ? +m[1] : o?.value, unit: o?.unit ?? m?.[2]?.toLowerCase() };
  return date && date <= today && typeof x.value === "number" && ["lb", "kg"].includes(x.unit) && plausible(x) ? x : null;
}
export function parseReading(raw, today = todayStr()) {
  const o = jsonIn(raw), weighIn = o?.weighIn === true && o.date ? weighInOf(o, today) : null;
  return weighIn && { weighIn, goal: typeof o.goal === "string" ? o.goal : null };
}

// ---------- other progress, read by the AI ----------

const SPELLED = /\b(an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\w+teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|half|quarter|dozen|once|twice)\b/gi;
const TO_DO = /^\s*(buy|call|email|text|book|schedule|pay|send|get|ask|remind|pick up|renew|order|find|return|fix|need|remember|don't forget|meet)\b/i;

/** Whether the number really is in the words, so one the AI worked out or misread isn't kept without asking. */
export function saidAmount(text, value) {
  const n = [...text.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((m) => [Number(m[0].replace(/,/g, "")), text[m.index + m[0].length]?.toLowerCase()]);
  if (!n.length) return (text.match(SPELLED) ?? []).length > 0;
  const is = (x) => Math.abs(x - Math.abs(value)) < 0.005, half = /\bhalf\b/i.test(text);
  return n.some(([x, next]) => is(x) || (next === "k" && is(x * 1000)) || (half && is(x + 0.5))) ||
    // "1 hour 20 minutes" is 80 minutes, or 1.33 hours.
    n.slice(1).some(([b], i) => is(n[i][0] * 60 + b) || is(n[i][0] + b / 60));
}

/** Whether a capture is worth a question to the AI: it has a number, doesn't start like something to do, and there's something to log for. */
export const maybeForLog = (d, text) => on(d, "datalog") && text.length <= 300 && (d.horizons.goals.length > 0 || activeProjects(d).length > 0) &&
  !TO_DO.test(text) && (/\d/.test(text) || (text.match(SPELLED) ?? []).some((x) => !["a", "an"].includes(x.toLowerCase())));

export const LOG_RULES = `A log entry reports something that already happened or a measurement as it stands now, and that tracks progress on one of their goals or projects: "ran 5 km", "put 50 dollars in savings", "two hours on the garden plan", "read 30 pages". It is not an entry when it's something to do, a plan, a target, an appointment, a price, a phone number or a fact to remember.
"log": a short plain name for what's measured, like "Running" or "Savings". When one of their logs already fits, use its name exactly. "adds": true when entries add up (distance, time spent, money put aside), false when each is a new reading of the same thing (an account balance, a blood pressure, a best time).
"value" and "unit": the number and unit as they said them, without converting or adding up. Use short units (km, mi, h, min, lb, kg) and $ for dollars. Use null and "" when it's only words. "text": any detail worth keeping, in a few words, or the whole entry when there's no number; otherwise "".
"for": the goal or project it belongs to, copied exactly from their lists, or null when none fits. "others": up to 2 more that could fit as well.
"sure": true only when it's clearly an entry, the number makes sense for it, and only one goal or project fits. Speech-to-text makes mistakes, so an odd number or unit means false.
Body weight is never one of these; it has its own log.`;

export const LOG_SYSTEM = `One person jotted or dictated a note in their to-do app. Decide whether the note is an entry for a log they'd keep to track progress.
${LOG_RULES}
Without a day it's today. Work out the date from today's date; it can't be in the future.
Reply with only one JSON object, no other text. When it isn't an entry: {"entry": false}. Otherwise:
{"entry": true, "sure": true or false, "date": "YYYY-MM-DD", "value": number or null, "unit": string, "text": string, "log": string, "adds": true or false, "for": string or null, "others": [string]}`;

export const logList = (d, today = todayStr()) => logs(d).map((l) =>
  `- ${logName(l.title)} (${l.source === LOG_SUM ? "adds up" : "latest reading"}), for: ${targetName(d, targetOf(d, l)) ?? "nothing yet"}. ${logSummary(l, today) ?? ""}`).join("\n");

export const logBrief = (d, text, today = todayStr()) => [`Today is ${today} (${weekday(today)}).`, "Goals:", ...d.horizons.goals.map((g) => `- ${g}`),
  "Projects:", ...activeProjects(d).map((p) => `- ${p.title}${p.outcome.trim() ? ` (done when: ${p.outcome.slice(0, 150)})` : ""}`),
  "Logs so far:", logList(d, today) || "none", `The note: ${text}`].join("\n");

/** One entry from the AI, for a capture or from the assistant. Null when something needed is missing. */
export function entryFrom(d, o, today = todayStr()) {
  const s = (v) => (typeof v === "string" ? v.trim() : "");
  const log = logName(s(o.log)).slice(0, 40);
  if (!log || eq(log, "weight")) return null;
  const date = dayOf(s(o.date) || today);
  if (!date || date > today) return null;
  const value = typeof o.value === "number" && isFinite(o.value) ? o.value : null;
  const detail = s(o.text).replace(/\n/g, " ").slice(0, 120);
  const text = value != null ? amountText(value, s(o.unit)) + (detail ? ` (${detail})` : "") : detail;
  if (!text) return null;
  const old = logNamed(d, log), target = logTarget(d, o.for) ?? (old && targetOf(d, old)), name = targetName(d, target);
  const others = (Array.isArray(o.others) ? o.others : []).map((x) => targetName(d, logTarget(d, x))).filter((x) => x && x !== name);
  return { date, text, log, target, adds: o.adds !== false, value, sure: o.sure === true && !!target, others: [...new Set(others)].slice(0, 2) };
}
export function parseLogReply(d, raw, today = todayStr()) { const o = jsonIn(raw); return o?.entry === true ? entryFrom(d, o, today) : null; }

// ---------- a capture on its way to a log ----------

export const questionKey = (id) => "log:" + id;
/** Keeps a question about a capture with the drafts, so it stays on this device until it's answered. */
export function askAbout(d, item, e) {
  const open = d.items.filter((i) => i.kind === "INBOX").map((i) => questionKey(i.id));
  const q = { date: e.date, text: e.text, log: e.log, adds: e.adds, options: [targetName(d, e.target), ...e.others].filter(Boolean) };
  return { ...d, drafts: { ...Object.fromEntries(Object.entries(d.drafts).filter(([k]) => !k.startsWith("log:") || open.includes(k))), [questionKey(item.id)]: JSON.stringify(q) } };
}
/** The entry being asked about for an inbox item and the goals and projects to choose from: [entry, options]. */
export function logQuestion(d, item) {
  const raw = d.drafts[questionKey(item.id)], o = raw && jsonIn(raw);
  const options = (Array.isArray(o?.options) ? o.options : []).filter((x) => logTarget(d, x));
  return o && dayOf(o.date) && o.text && o.log && options.length ? [{ date: o.date, text: o.text, log: o.log, target: null, adds: o.adds !== false }, options] : null;
}
/** The capture leaves the inbox for a log. */
export function movedToLog(d, item, add) {
  const n = add(d), drafts = { ...n.drafts };
  delete drafts[questionKey(item.id)];
  return { ...n, drafts, items: n.items.filter((i) => i.id !== item.id) };
}
/** Puts the capture back in the inbox and the log as it was, unless the log has changed since. */
export function undoMove(d, item, before, after) {
  if (d.items.some((i) => i.id === item.id)) return d;
  const moved = after.items.find((l) => isLog(l) && before.items.find((i) => i.id === l.id)?.notes !== l.notes);
  if (!moved) return d;
  const now = d.items.find((i) => i.id === moved.id), old = before.items.find((i) => i.id === moved.id);
  if (now && now.notes !== moved.notes) return d;
  return { ...d, items: [...(old ? d.items.map((i) => (i.id === old.id ? old : i)) : d.items.filter((i) => i.id !== moved.id)), item] };
}

// ---------- without the AI, for a log you already have ----------

const DID = ("ran run running walked walk biked cycled swam saved save put aside in savings spent worked work did practiced practised studied read wrote " +
  "logged another more extra my i've ive").split(" ");

/** "ran 5 km" when exactly one log is kept in kilometres. Anything less plain is left to the AI. */
export function quickEntry(d, text, today = todayStr(), country = region()) {
  const all = logs(d);
  if (!all.length || text.includes("?") || text.length > 120 || !/\d/.test(text)) return null;
  const got = takeDay(text.toLowerCase(), today, country);
  if (!got) return null;
  const [date, rest] = got, found = [...rest.matchAll(/([$€£])?\s?(\d[\d,]*(?:\.\d+)?)\s*([a-z%]+)?/g)];
  if (found.length !== 1) return null;
  const [m] = found, unit = m[1] || m[3], value = Number(m[2].replace(/,/g, ""));
  if (!unit || !isFinite(value) || rest[m.index - 1] === ".") return null;
  const words = wordsOf(`${rest.slice(0, m.index)} ${m[1] ? m[3] ?? "" : ""} ${rest.slice(m.index + m[0].length)}`);
  const fits = all.filter((l) => { const u = logLines(l.notes).find((x) => x.value != null); return u && convert(1, unit, u.unit) != null; });
  const named = (l) => logName(l.title).toLowerCase().split(" ");
  const byName = fits.filter((l) => named(l).some((x) => words.includes(x)));
  const log = byName.length === 1 ? byName[0] : fits.length === 1 ? fits[0] : null;
  if (!log || words.some((x) => !FILLER.includes(x) && !DID.includes(x) && !named(log).includes(x) && x !== d.assistantName.toLowerCase())) return null;
  const shown = unitName(unit) === "$" ? "$" : unit === "k" ? "km" : unit;
  return { date, text: amountText(value, shown), log: logName(log.title), target: targetOf(d, log), adds: log.source === LOG_SUM, value, sure: true, others: [] };
}
