// Writes tests/sync-cases.json from the scenarios below. Each expected result is written by hand here; the tests
// then check that both apps reach it. Copy the file to the Android repository (app/src/test/resources) when it changes.
import { writeFileSync } from "node:fs";

const T = { id: "t1", title: "Call the plumber", notes: "", kind: "NEXT", context: "Phone", createdAt: 1000 };
const settings = {
  horizons: { purpose: "", vision: "", areas: [], goals: [] }, contexts: ["Home", "Phone"], myName: "", assistantName: "Sage",
  switches: {}, sweepPrompts: [], onboarded: false, reviewDates: [], zeroDays: [], revived: 0, reviewLog: [], lessons: [], aiOutcomes: {}, usage: {},
};
const starter = (id) => ({ id, name: "Start of day", type: "me", frequency: "Daily", steps: ["Check email", "Empty in-basket"], ticked: [] });
const doc = (o = {}) => ({ version: 3, ...settings, items: [], projects: [], checklists: [], places: [], drafts: {}, ...o });
const defaults = doc({ checklists: [starter("fresh")] });
const prefs = (o = {}) => ({ contexts: ["Home", "Phone"], myName: "", assistantName: "Sage", switches: {}, sweepPrompts: [], onboarded: false, ...o });
const history = (o = {}) => ({ reviewDates: [], zeroDays: [], revived: 0, reviewLog: [], lessons: [], aiOutcomes: {}, usage: {}, ...o });
const horizons = settings.horizons;
/** A device that has synced before: the settings are known, plus the records given as { key: body }. */
const synced = (records = {}, rev = 10) => ({
  rev, joined: true,
  base: Object.fromEntries(Object.entries({ "settings/horizons": horizons, "settings/prefs": prefs(), "settings/history": history(), ...records })
    .map(([k, body]) => [k, body.deleted ? { rev: 5, deleted: true } : { rev: 5, body }])),
});
const row = (key, body, rev = 11) => ({ type: key.split("/")[0], id: key.split("/")[1], rev, deleted: false, body });
const gone = (key, rev = 11) => ({ type: key.split("/")[0], id: key.split("/")[1], rev, deleted: true, body: {} });
const reply = (...records) => ({ rev: 11, accepted: [], records });
const change = (key, body, rev) => ({ type: key.split("/")[0], id: key.split("/")[1], rev, body });

const cases = [];
/** `expect` lists only the parts of the data to check; `sends` is what the device should send next. */
const add = (name, { local, state, records = [], sent = [], accepted, expect, sends }) => cases.push({
  name, defaults, doc: local, state, sent, reply: { ...reply(...records), ...(accepted ? { accepted } : {}) }, expect, sends,
});

add("different fields of one task are both kept", {
  local: doc({ items: [{ ...T, title: "Call the plumber today" }] }), state: synced({ "item/t1": T }), records: [row("item/t1", { ...T, context: "Home" })],
  expect: { items: [{ ...T, title: "Call the plumber today", context: "Home" }] },
  sends: [change("item/t1", { ...T, title: "Call the plumber today", context: "Home" }, 11)],
});
add("the same field: the last device to sync wins", {
  local: doc({ items: [{ ...T, title: "Mine" }] }), state: synced({ "item/t1": T }), records: [row("item/t1", { ...T, title: "Theirs" })],
  expect: { items: [{ ...T, title: "Mine" }] }, sends: [change("item/t1", { ...T, title: "Mine" }, 11)],
});
add("a field cleared here stays cleared", {
  local: doc({ items: [{ ...T, context: null }] }), state: synced({ "item/t1": T }), records: [row("item/t1", { ...T, title: "New title" })],
  expect: { items: [{ id: "t1", title: "New title", notes: "", kind: "NEXT", createdAt: 1000 }] },
  sends: [change("item/t1", { id: "t1", title: "New title", notes: "", kind: "NEXT", createdAt: 1000 }, 11)],
});
add("finished elsewhere, reworded here", {
  local: doc({ items: [{ ...T, title: "Ring the plumber" }] }), state: synced({ "item/t1": T }), records: [row("item/t1", { ...T, kind: "DONE", doneAt: 2000 })],
  expect: { items: [{ ...T, title: "Ring the plumber", kind: "DONE", doneAt: 2000 }] },
  sends: [change("item/t1", { ...T, title: "Ring the plumber", kind: "DONE", doneAt: 2000 }, 11)],
});
add("moved to two places: the whole move from this device", {
  local: doc({ items: [{ ...T, kind: "CALENDAR", date: "2027-01-05" }] }), state: synced({ "item/t1": T }), records: [row("item/t1", { ...T, kind: "DONE", doneAt: 2000 })],
  expect: { items: [{ ...T, kind: "CALENDAR", date: "2027-01-05" }] }, sends: [change("item/t1", { ...T, kind: "CALENDAR", date: "2027-01-05" }, 11)],
});
add("deleted elsewhere, untouched here: goes", {
  local: doc({ items: [T] }), state: synced({ "item/t1": T }), records: [gone("item/t1")], expect: { items: [] }, sends: [],
});
add("deleted elsewhere, edited here: the edit wins", {
  local: doc({ items: [{ ...T, title: "Still needed" }] }), state: synced({ "item/t1": T }), records: [gone("item/t1")],
  expect: { items: [{ ...T, title: "Still needed" }] }, sends: [change("item/t1", { ...T, title: "Still needed" }, 11)],
});
add("deleted here, edited elsewhere: the edit wins", {
  local: doc(), state: synced({ "item/t1": T }), records: [row("item/t1", { ...T, title: "Edited" })],
  expect: { items: [{ ...T, title: "Edited" }] }, sends: [],
});
add("deleted here: the delete is sent", {
  local: doc(), state: synced({ "item/t1": T }), expect: { items: [] }, sends: [{ type: "item", id: "t1", rev: 5, deleted: true }],
});
add("fields from a newer version of the app are kept on the server", {
  local: doc({ items: [{ ...T, title: "Edited here" }] }), state: synced({ "item/t1": { ...T, futureField: { a: 1 } } }),
  expect: { items: [{ ...T, title: "Edited here" }] }, sends: [change("item/t1", { ...T, title: "Edited here", futureField: { a: 1 } }, 5)],
});
add("a change made while syncing goes out next time", {
  local: doc({ items: [{ ...T, title: "Second edit" }] }), state: synced({ "item/t1": T }), sent: [change("item/t1", { ...T, title: "First edit" }, 5)],
  accepted: [{ type: "item", id: "t1", rev: 11 }], expect: { items: [{ ...T, title: "Second edit" }] }, sends: [change("item/t1", { ...T, title: "Second edit" }, 11)],
});
add("the reply to a new task was lost: a later edit here is kept", {
  local: doc({ items: [{ ...T, title: "Edited since" }] }), state: synced(), records: [row("item/t1", T)],
  expect: { items: [{ ...T, title: "Edited since" }] }, sends: [change("item/t1", { ...T, title: "Edited since" }, 11)],
});
add("new tasks go at the end, and this device's order is kept", {
  local: doc({ items: [{ ...T, id: "b" }, { ...T, id: "a" }] }), state: synced({ "item/a": { ...T, id: "a" }, "item/b": { ...T, id: "b" } }),
  records: [row("item/d", { ...T, id: "d", createdAt: 4000 }), row("item/c", { ...T, id: "c", createdAt: 3000 })],
  expect: { items: [{ ...T, id: "b" }, { ...T, id: "a" }, { ...T, id: "c", createdAt: 3000 }, { ...T, id: "d", createdAt: 4000 }] }, sends: [],
});

const C = { id: "c1", name: "Travel", type: "me", frequency: "As needed", steps: ["Passport", "Charger", "Tickets"], ticked: [0] };
add("checklist ticks from both devices are combined", {
  local: doc({ checklists: [{ ...C, ticked: [0, 1] }] }), state: synced({ "checklist/c1": C }), records: [row("checklist/c1", { ...C, ticked: [2] })],
  expect: { checklists: [{ ...C, ticked: [1, 2] }] }, sends: [change("checklist/c1", { ...C, ticked: [1, 2] }, 11)],
});
add("checklist steps changed elsewhere: ticks follow the new steps", {
  local: doc({ checklists: [{ ...C, ticked: [0, 1] }] }), state: synced({ "checklist/c1": C }), records: [row("checklist/c1", { ...C, steps: ["Tickets", "Passport"], ticked: [1] })],
  expect: { checklists: [{ ...C, steps: ["Tickets", "Passport"], ticked: [1] }] }, sends: [],
});

add("contexts added on both devices, and one removed", {
  local: doc({ contexts: ["Phone", "Garden"] }), state: synced(), records: [row("settings/prefs", prefs({ contexts: ["Home", "Phone", "Shop"] }))],
  expect: { contexts: ["Phone", "Shop", "Garden"] }, sends: [change("settings/prefs", prefs({ contexts: ["Phone", "Shop", "Garden"] }), 11)],
});
{
  const base = history({ reviewDates: ["2026-12-20"], usage: { "2026-12|clarify": [10, 100, 50, 0, 0] }, aiOutcomes: { "2026-12|accepted": 4 }, revived: 2 });
  const mine = history({ reviewDates: ["2026-12-20", "2026-12-27"], usage: { "2026-12|clarify": [12, 120, 60, 0, 0] }, aiOutcomes: { "2026-12|accepted": 5 }, revived: 4 });
  const theirs = history({ reviewDates: ["2026-12-20", "2026-12-28"], usage: { "2026-12|clarify": [11, 110, 55, 0, 0], "2026-12|ask": [1, 5, 5, 0, 0] }, aiOutcomes: { "2026-12|accepted": 6 }, revived: 3 });
  const both = history({ reviewDates: ["2026-12-20", "2026-12-27", "2026-12-28"], usage: { "2026-12|clarify": [13, 130, 65, 0, 0], "2026-12|ask": [1, 5, 5, 0, 0] }, aiOutcomes: { "2026-12|accepted": 7 }, revived: 5 });
  add("streak dates and counts are combined, not counted twice", {
    local: doc(mine), state: synced({ "settings/history": base }), records: [row("settings/history", theirs)], expect: both, sends: [change("settings/history", both, 11)],
  });
}
add("places and drafts never leave the device", {
  local: doc({ places: [{ id: "p", name: "Home", lat: 47.5, lon: -52.7, radius: 150, context: "Home" }], drafts: { brain: "secret" } }), state: synced(),
  expect: { places: [{ id: "p", name: "Home", lat: 47.5, lon: -52.7, radius: 150, context: "Home" }], drafts: { brain: "secret" } }, sends: [],
});

const first = { rev: 0, joined: false, base: {} };
add("first sync into an empty account: everything here is sent", {
  local: doc({ items: [T], checklists: [starter("mine")], myName: "Jo" }), state: first, expect: { items: [T], checklists: [starter("mine")], myName: "Jo" },
  sends: [change("checklist/mine", starter("mine"), 0), change("item/t1", T, 0), change("settings/history", history(), 0), change("settings/horizons", horizons, 0), change("settings/prefs", prefs({ myName: "Jo" }), 0)],
});
{
  const ph = prefs({ contexts: ["Phone", "Boat"], myName: "Jo", assistantName: "Nova", onboarded: true });
  add("a new device joins: the account's settings win over untouched defaults, and Start of day isn't doubled", {
    local: doc({ checklists: [starter("web")] }), state: first,
    records: [row("item/t1", T, 1), row("checklist/phone", starter("phone"), 2), row("settings/prefs", ph, 3), row("settings/history", history({ zeroDays: ["2026-12-01"] }), 4), row("settings/horizons", { ...horizons, purpose: "Be useful" }, 5)],
    expect: { items: [T], checklists: [starter("phone")], ...ph, zeroDays: ["2026-12-01"], horizons: { ...horizons, purpose: "Be useful" } }, sends: [],
  });
}
{
  const mineUsage = { "2026-12|ask": [5, 50, 50, 0, 0] };
  add("a device with an imported copy joins: the account's task wins, its own extras are kept, counts aren't doubled", {
    local: doc({ items: [{ ...T, title: "Old wording" }, { ...T, id: "t2", title: "Only here" }], usage: mineUsage }), state: first,
    records: [row("item/t1", T, 1), row("settings/history", history({ usage: { "2026-12|ask": [6, 60, 60, 0, 0] } }), 2), row("settings/prefs", prefs(), 3), row("settings/horizons", horizons, 4)],
    expect: { items: [T, { ...T, id: "t2", title: "Only here" }], usage: { "2026-12|ask": [6, 60, 60, 0, 0] } }, sends: [change("item/t2", { ...T, id: "t2", title: "Only here" }, 0)],
  });
}

writeFileSync(new URL("./sync-cases.json", import.meta.url), JSON.stringify(cases, null, 1) + "\n");
console.log(`${cases.length} cases written`);
