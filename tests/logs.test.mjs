// Weigh-ins and other logs: the same rules as LogsTest.kt and WeightLogTest.kt on Android. Every number here is made up.
import test from "node:test";
import assert from "node:assert/strict";
import * as M from "../src/model.js";
import * as Y from "../src/sync-core.js";
import * as L from "../src/logs.js";

const eq = assert.deepEqual, run = "Run a 10 km race", today = "2026-03-10";
const data = (goals = [], o = {}) => ({ ...M.emptyData(), horizons: { ...M.emptyData().horizons, goals }, ...o });
const start = data([run, "Save for a trip", "Lose 10 lb"], { projects: [M.makeProject({ id: "p", title: "Garden plan" })] });
const km = (d, v = 5) => ({ date: `2026-03-0${d}`, text: `${v} km`, log: "Running", target: L.logTarget(start, run), adds: true, value: v, sure: true, others: [] });
const add = (d, ...es) => es.reduce(L.addToLog, d);
const on = { today: "2027-01-10", name: "Sage", country: "US" };
const last = { date: "2027-01-08", value: 150.5, unit: "lb" };
const lb = (date, value, unit = "lb") => ({ date, value, unit });

test("entries go under their goal or project", () => {
  let d = add(start, km(1), km(8, 7.5), km(8, 7.5));
  const log = L.logs(d)[0];
  eq([log.title, log.notes], ["Running log", `2026-03-08: 7.5 km\n2026-03-08: 7.5 km\n2026-03-01: 5 km\nGoal: ${run}`]);
  eq(L.logSummary(log, today), "20 km in 3 entries. Last: 7.5 km on March 8.");
  const e = L.parseLogReply(d, '{"entry":true,"sure":true,"date":"2026-03-09","value":90,"unit":"min","text":"raised beds","log":"Garden time","adds":true,"for":"garden plan"}', today);
  assert.ok(e.sure);
  d = add(d, e);
  eq(L.logNamed(d, "garden time").projectId, "p");
  eq(L.targetOf(L.renameLogGoal({ ...d, horizons: { ...d.horizons, goals: ["Run a race"] } }, run, "Run a race"), L.logNamed(L.renameLogGoal(d, run, "Run a race"), "Running")).goal, "Run a race");
});

test("anything doubtful is asked", () => {
  for (const r of ['{"entry":false}', `{"entry":true,"sure":true,"date":"2026-04-01","value":5,"unit":"km","log":"Running","for":"${run}"}`]) assert.equal(L.parseLogReply(start, r, today), null);
  const odd = L.parseLogReply(start, `{"entry":true,"sure":true,"value":5,"unit":"km","text":"","log":"Walking","for":"Get fit","others":["${run}","Nope"]}`, today);
  eq([odd.sure, odd.target, odd.others], [false, null, [run]]);
  for (const [t, v] of [["ran 5 km", 5], ["saved 2k", 2000], ["ran five km", 5], ["1 hour 20 minutes", 80]]) assert.ok(L.saidAmount(t, v), t);
  assert.ok(!L.saidAmount("ran 50 km", 5));
  for (const t of ["buy 2 litres of milk", "call the dentist at 3:30", "a walk"]) assert.ok(!L.maybeForLog(start, t), t);
});

test("plain entries need no AI", () => {
  const d = add(start, km(1)), q = (t) => { const e = L.quickEntry(d, t, today, "US"); return e && [e.log, e.text, e.date]; };
  eq(q("ran 5 km"), ["Running", "5 km", today]);
  eq(q("Yesterday I ran 3 miles"), ["Running", "3 miles", "2026-03-09"]);
  for (const t of ["ran 5", "5 km to the airport", "ran 5 km and 3 km", "how far is 5 km?"]) assert.equal(q(t), null, t);
});

test("weigh-ins are read, and other captures left alone", () => {
  const read = (t, l = null) => L.parseWeighIn(t, { ...on, last: l });
  for (const t of ["January 1st, 150.5 pounds, done", "Jan 1 150.5 lb", "1 January 150.5 lbs", "January the 1st 150 point 5 pounds", "1/1/27 150.5 lbs"]) eq(read(t), lb("2027-01-01", 150.5), t);
  eq(read("yesterday 68,5 kg"), lb("2027-01-09", 68.5, "kg"));
  eq(read("149.2", last), lb("2027-01-10", 149.2));
  for (const t of ["buy 50 pounds of topsoil", "January 15 dentist", "call 555 1234", "lose 20 pounds by June 1", "5 pounds", "150 pounds and 140 pounds", "am I under 150 pounds?", ""]) assert.equal(read(t, last), null, t);
});

test("weigh-ins go under the weight goal, and never mix with other logs", () => {
  let d = data(["Save 5000 pounds", "My weight loss journey"]);
  for (const x of [lb("2027-01-01", 150.5), lb("2027-01-08", 148), lb("2027-01-08", 149)]) d = L.logWeight(d, x);
  eq([L.weightGoal(d), d.items.length, d.items[0].notes], ["My weight loss journey", 1, "2027-01-08: 149 lb\n2027-01-01: 150.5 lb"]);
  eq(L.farFromLast(d, lb("2027-01-09", 190)).value, 149);
  const bench = add(start, { ...km(1), text: "150 lb", value: 150, log: "Bench press", adds: false });
  assert.equal(L.weightLog(bench), null);
});

test("a misheard number is only ever suggested", () => {
  const guess = (t, l = null) => L.guessMisheard(t, { ...on, last: l }).map((x) => x.value);
  assert.equal(L.parseWeighIn("today in 30 Pounds", on), null);
  assert.ok(guess("today in 30 Pounds").length > 1);
  eq(guess("today 49 pounds", last), [149]);
  for (const t of ["buy 20 pounds of flour", "lost 20 pounds", "150 pounds"]) eq(guess(t), [], t);
  assert.ok(!L.saidNumber("today in 30 pounds", lb("2027-01-10", 130)));
  assert.ok(L.saidNumber("one forty nine", lb("2027-01-10", 149)));
});

test("every entry survives sync", () => {
  const base = add(start, km(1)), id = L.logs(base)[0].id, here = add(base, km(2), km(2)), there = add(base, km(3, 8));
  const entries = Object.entries(Y.split(M.dataToJson(base)));
  const synced = { rev: 1, joined: true, base: Object.fromEntries(entries.map(([k, body]) => [k, { rev: 1, body }])) };
  const body = M.dataToJson(there).items.find((i) => i.id === id);
  for (const state of [synced, Y.emptyState()]) {
    const out = Y.apply(M.dataToJson(here), state, [], { rev: 5, accepted: [], records: [{ type: "item", id, rev: 5, body }] }, M.dataToJson(M.emptyData()));
    eq(L.logs(M.dataFromJson(out.doc))[0].notes, `2026-03-03: 8 km\n2026-03-02: 5 km\n2026-03-02: 5 km\n2026-03-01: 5 km\nGoal: ${run}`);
  }
});

test("undo never loses something logged since", () => {
  const item = M.makeItem({ title: "ran 5 km" }), before = add({ ...start, items: [item] }, km(1)), after = L.movedToLog(before, item, (d) => L.addToLog(d, km(2)));
  const undone = L.undoMove(after, item, before, after);
  eq([L.logs(undone), M.inbox(undone)], [L.logs(before), [item]]);
  const later = add(after, km(3));
  eq(L.undoMove(later, item, before, after), later);
});

test("the assistant logs and corrects, and never rewrites a log", () => {
  const d = add(start, km(1), km(2, 6)), ids = M.assistantSnapshot(d)[1];
  const r = M.parseAssistant(`{"reply":"ok","changes":[{"op":"unlog","log":"Running","date":"2026-03-02","value":6,"unit":"km"},
    {"op":"log","log":"Running","date":"2026-03-02","value":8,"unit":"km","adds":true,"for":"${run}","sure":true},{"op":"set_notes","items":[1],"value":"x"}]}`, ids, d);
  eq(r.changes.map((c) => c.op), ["unlog", "log"]);
  eq(L.logs(M.applyChanges(d, r.changes))[0].notes, `2026-03-02: 8 km\n2026-03-01: 5 km\nGoal: ${run}`);
});
