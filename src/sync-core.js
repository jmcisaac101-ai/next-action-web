// The merge rules for syncing, with no network or storage. SyncCore.kt on Android follows the same rules,
// and both are checked against tests/sync-cases.json.
//
// A "record" is one task, project, checklist or settings group, keyed "type/id". Each device remembers the
// records as they were at its last sync (the "base"), so it can tell what changed here and what changed elsewhere.
//
//   state = { rev, joined, base: { "item/abc": { rev, body } or { rev, deleted: true } } }
//
// "joined" is false until the first reply. The first request must send no changes, so the account's lists arrive first.

import { isLog, mergeLogNotes } from "./logs.js";

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const list = (v) => (Array.isArray(v) ? v : []);
const obj = (v) => (isObj(v) ? v : {});

export const emptyState = () => ({ rev: 0, joined: false, base: {} });

/** Fields each record can have. A field on the server that isn't listed here came from a newer version, and is left alone. */
export const KNOWN = {
  item: ["id", "title", "notes", "kind", "context", "projectId", "person", "date", "energy", "minutes", "createdAt", "doneAt",
    "proposed", "reason", "source", "proposedProject", "proposedOutcome", "confidence", "original", "checkedAt", "whenWhere", "today", "captured", "oneStep"],
  project: ["id", "title", "outcome", "horizon", "supportNotes", "done", "someday", "docs", "createdAt", "snoozedAt"],
  checklist: ["id", "name", "type", "frequency", "steps", "ticked"],
  settings: ["purpose", "vision", "areas", "goals", "contexts", "myName", "assistantName", "switches", "sweepPrompts", "onboarded",
    "lastReview", "reviewDates", "zeroDays", "revived", "reviewLog", "lessons", "aiOutcomes", "usage"],
};

/** The settings groups, and the parts of the saved data in each. Places and drafts are left out: they stay on the device. */
const GROUPS = {
  prefs: ["contexts", "myName", "assistantName", "switches", "sweepPrompts", "onboarded", "refFolders"],
  history: ["lastReview", "reviewDates", "zeroDays", "revived", "reviewLog", "lessons", "aiOutcomes", "usage"],
};
const LISTS = { items: "item", projects: "project", checklists: "checklist" };

// ---------- comparing ----------

/** Equal whatever the order of the fields. A missing field and an empty (null) one are the same. */
export function same(a, b) {
  if (a === b) return true;
  if (a == null || b == null) return a == null && b == null;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((v, i) => same(v, b[i]));
  if (isObj(a)) return isObj(b) && [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => same(a[k], b[k]));
  return false;
}

const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined));

// ---------- between the saved data and records ----------

/** Splits the saved data (the backup file's shape) into records: { "item/abc": body }. */
export function split(doc) {
  const out = {};
  for (const [field, type] of Object.entries(LISTS)) {
    for (const o of list(doc[field])) {
      const body = clean(o);
      if (type === "checklist") body.ticked = [...list(body.ticked)].sort((a, b) => a - b);
      out[`${type}/${o.id}`] = body;
    }
  }
  out["settings/horizons"] = clean(obj(doc.horizons));
  for (const [id, keys] of Object.entries(GROUPS)) {
    out[`settings/${id}`] = clean(Object.fromEntries(keys.map((k) => [k, doc[k]])));
  }
  return out;
}

/** Puts records back into the saved data. Keeps this device's order, and adds new ones at the end, oldest first. */
export function join(records, doc) {
  const out = { ...doc };
  for (const [field, type] of Object.entries(LISTS)) {
    const kept = list(doc[field]).map((o) => `${type}/${o.id}`).filter((k) => records[k]);
    const have = new Set(kept);
    const added = Object.keys(records).filter((k) => k.startsWith(type + "/") && !have.has(k))
      .sort((a, b) => (records[a].createdAt ?? 0) - (records[b].createdAt ?? 0) || (a < b ? -1 : 1));
    out[field] = [...kept, ...added].map((k) => records[k]);
  }
  if (records["settings/horizons"]) out.horizons = records["settings/horizons"];
  for (const id of Object.keys(GROUPS)) Object.assign(out, records[`settings/${id}`] ?? {});
  return out;
}

const typeOf = (key) => key.slice(0, key.indexOf("/"));
const idOf = (key) => key.slice(key.indexOf("/") + 1);

/** This device's version of a record, plus any fields from the last sync that this version of the app doesn't know. */
function withUnknown(key, local, base, known) {
  const names = known[typeOf(key)] ?? [];
  const out = { ...local };
  for (const [k, v] of Object.entries(obj(base))) if (!(k in out) && !names.includes(k)) out[k] = v;
  return out;
}

// ---------- what to send ----------

/** What changed on this device since the last sync, ready for sync_records. */
export function diff(doc, state, known = KNOWN) {
  const local = split(doc);
  const changes = [];
  for (const [key, mine] of Object.entries(local)) {
    const b = state.base[key];
    const body = withUnknown(key, mine, b?.body, known);
    if (!b || b.deleted || !same(body, b.body)) changes.push({ type: typeOf(key), id: idOf(key), rev: b?.rev ?? 0, body });
  }
  for (const [key, b] of Object.entries(state.base)) {
    if (!b.deleted && !(key in local)) changes.push({ type: typeOf(key), id: idOf(key), rev: b.rev, deleted: true });
  }
  return changes;
}

// ---------- merging ----------

const keyOf = (v) => (isObj(v) ? "id:" + (v.id ?? v.date ?? JSON.stringify(v)) : "v:" + String(v));

/** Two edited lists: keeps the server's order, drops what was removed here, and adds what was added here at the end. */
function mergeList(mine, base, theirs) {
  const m = list(mine), b = list(base), t = list(theirs);
  const mk = new Map(m.map((v) => [keyOf(v), v])), bk = new Map(b.map((v) => [keyOf(v), v])), tk = new Set(t.map(keyOf));
  const kept = t.filter((v) => mk.has(keyOf(v)) || !bk.has(keyOf(v)))
    .map((v) => { const k = keyOf(v); return mk.has(k) && bk.has(k) && !same(mk.get(k), bk.get(k)) ? mk.get(k) : v; });
  return [...kept, ...m.filter((v) => !tk.has(keyOf(v)) && !bk.has(keyOf(v)))];
}

function mergeMap(mine, base, theirs, pick) {
  const m = obj(mine), b = obj(base), t = obj(theirs), out = {};
  for (const k of new Set([...Object.keys(t), ...Object.keys(m)])) {
    const v = same(m[k], b[k]) ? t[k] : same(t[k], b[k]) || same(m[k], t[k]) ? m[k] : pick(m[k], b[k], t[k]);
    if (v !== undefined && v !== null) out[k] = v;
  }
  return out;
}

const dates = (a, b, keep) => [...new Set([...list(a), ...list(b)])].sort().slice(-keep);
const num = (v) => (typeof v === "number" ? v : 0);

/**
 * The value of a field that changed both here and elsewhere. When the two have synced before, this device wins,
 * because it is the last to sync. The first time, the account wins, and counts take the larger so nothing is counted twice.
 * Two equal values count as one change, since that is what a lost reply looks like; at worst a statistic is one short.
 */
function mergeField(name, mine, base, theirs, first) {
  const winner = first ? theirs : mine;
  const count = (m, b, t) => (first ? Math.max(num(m), num(t)) : Math.max(0, num(m) + num(t) - num(b)));
  switch (name) {
    case "contexts": case "refFolders": case "areas": case "goals": case "docs":
      return mergeList(mine, base, theirs);
    case "lessons": return mergeList(mine, base, theirs).slice(-20);
    case "switches": return mergeMap(mine, base, theirs, (m, _b, t) => (first ? t : m));
    case "reviewDates": return dates(mine, theirs, 300);
    case "zeroDays": return dates(mine, theirs, 400);
    case "lastReview": return String(mine ?? "") > String(theirs ?? "") ? mine : theirs;
    case "onboarded": return !!(mine || theirs);
    case "revived": return count(mine, base, theirs);
    case "aiOutcomes": return mergeMap(mine, base, theirs, count);
    case "usage": return mergeMap(mine, base, theirs, (m, b, t) =>
      Array.from({ length: Math.max(list(m).length, list(t).length) }, (_, i) => count(list(m)[i], list(b)[i], list(t)[i])));
    case "reviewLog": {
      const byDate = new Map();
      for (const r of first ? [...list(mine), ...list(theirs)] : [...list(theirs), ...list(mine)]) byDate.set(r.date, r);
      return [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).slice(-104);
    }
    default: return winner;
  }
}

/** Merges one record that changed both here and elsewhere, field by field. */
export function mergeBody(type, mine, base, theirs, first = false) {
  const b = obj(base), out = {};
  for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
    const v = same(mine[k], b[k]) ? theirs[k] : same(theirs[k], b[k]) ? mine[k] : same(mine[k], theirs[k]) ? mine[k]
      : mergeField(k, mine[k], b[k], theirs[k], first);
    if (v !== undefined && v !== null) out[k] = v;
  }
  const take = (from, keys) => keys.forEach((k) => { if (from[k] === undefined || from[k] === null) delete out[k]; else out[k] = from[k]; });
  if (type === "item") {
    // Filed in two different places: take the whole move from one side, so a date never lands on the wrong kind of task.
    if (!same(mine.kind, b.kind) && !same(theirs.kind, b.kind) && !same(mine.kind, theirs.kind)) take(first ? theirs : mine, ["kind", "date", "doneAt"]);
    if (out.kind !== "DONE") delete out.doneAt;
    // A log that changed in both places keeps every entry from both.
    if (isLog(mine) && isLog(theirs)) out.notes = first ? mergeLogNotes(theirs.notes, b.notes, mine.notes, out.source) : mergeLogNotes(mine.notes, b.notes, theirs.notes, out.source);
  }
  if (type === "checklist") {
    // Ticks are step numbers, so they only make sense with the steps they were made on.
    if (!same(mine.steps, b.steps)) take(mine, ["steps", "ticked"]);
    else if (!same(theirs.steps, b.steps)) take(theirs, ["steps", "ticked"]);
    else {
      const [m, bt, t] = [mine, b, theirs].map((x) => new Set(list(x.ticked)));
      out.ticked = [...new Set([...m, ...t])].filter((n) => (m.has(n) && t.has(n)) || !bt.has(n)).sort((x, y) => x - y);
    }
  }
  return out;
}

const sameChecklist = (a, b) => ["name", "type", "frequency", "steps"].every((k) => same(a[k], b[k]));

/**
 * Works a reply from sync_records into this device's data.
 *
 * doc       the saved data as it is now, which may have changed since the request was sent
 * state     what this device knew at its last sync
 * sent      the changes that were sent
 * reply     { rev, accepted, records }
 * defaults  a brand-new, empty copy of the saved data, so untouched default settings never override the account's
 */
export function apply(doc, state, sent, reply, defaults, known = KNOWN) {
  const local = split(doc);
  const fresh = split(defaults);
  const base = { ...state.base };
  const firstSync = !state.joined;

  const sentBy = new Map(sent.map((c) => [`${c.type}/${c.id}`, c]));
  for (const a of list(reply.accepted)) {
    const key = `${a.type}/${a.id}`, c = sentBy.get(key);
    if (c) base[key] = c.deleted ? { rev: a.rev, deleted: true } : { rev: a.rev, body: c.body };
  }

  const incoming = list(reply.records);
  if (firstSync && incoming.length) {
    // Every install starts with its own "Start of day". Joining an account that already has lists must not add another.
    const starters = Object.entries(fresh).filter(([k]) => typeOf(k) === "checklist").map(([, v]) => v);
    for (const key of Object.keys(local)) {
      if (typeOf(key) === "checklist" && !base[key] && starters.some((s) => sameChecklist(s, local[key]))) delete local[key];
    }
  }

  for (const r of incoming) {
    const key = `${r.type}/${r.id}`;
    const b = base[key];
    const known0 = b && !b.deleted;
    const mine = local[key] && withUnknown(key, local[key], b?.body, known);
    if (r.deleted) {
      // Deleted elsewhere: goes here too, unless it was changed here since.
      if (mine && known0 && same(mine, b.body)) delete local[key];
      base[key] = { rev: r.rev, deleted: true };
      continue;
    }
    const theirs = clean(obj(r.body));
    if (!mine) {
      // Deleted here: stays deleted, unless it was changed elsewhere since.
      if (!known0 || !same(theirs, b.body)) local[key] = theirs;
    } else if (known0) {
      local[key] = mergeBody(r.type, mine, b.body, theirs);
    } else if (!firstSync) {
      // This device sent it before, but the reply never arrived. What is here now is at least as new.
      local[key] = withUnknown(key, mine, theirs, known);
    } else if (r.type === "settings") {
      local[key] = mergeBody(r.type, mine, fresh[key], theirs, true);
    } else if (r.type === "item" && isLog(mine) && isLog(theirs)) {
      // A log is only ever added to, so joining an account keeps the entries from both.
      local[key] = mergeBody(r.type, mine, null, theirs, true);
    } else {
      local[key] = theirs;
    }
    base[key] = { rev: r.rev, body: theirs };
  }

  return { doc: join(local, doc), state: { rev: Math.max(state.rev, num(reply.rev)), joined: true, base } };
}
