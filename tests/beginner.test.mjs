// Basic and Advanced, plain words, and tasks that are really projects: the same rules as BasicModeTest.kt on Android.
import test from "node:test";
import assert from "node:assert/strict";
import * as M from "../src/model.js";
import * as Y from "../src/sync-core.js";
import { advanced, freshData, keepMode, keptInBasic, searchAll, shows, tabIds, withModeChosen } from "../src/modes.js";
import { contextFromLabel, contextTag, plural, useTerms, w } from "../src/words.js";
import { firstSteps, hiddenProjects, looksLikeProject, startWith } from "../src/first-step.js";
import { parseHiddenProjects } from "../src/ai.js";

const eq = assert.deepEqual, item = M.makeItem, project = M.makeProject;
const load = (d) => M.dataFromJson(JSON.parse(JSON.stringify(M.dataToJson(d))));
const data = (o) => ({ ...M.emptyData(), ...o });
const basic = (o) => ({ ...freshData(), ...o });
const gtd = (d) => M.on(d, "gtd");

test("new people start in Basic with plain words", () => {
  const d = withModeChosen(load(freshData()));
  eq([advanced(d), gtd(d), tabIds(d)], [false, false, ["OVERVIEW", "INBOX", "NOW", "MORE"]]);
});

test("people who had the app keep everything", () => {
  const d = withModeChosen(load(data({ onboarded: true, checklists: [M.makeChecklist({ name: "x", steps: ["Review today's calendar and the Now list"] })] })));
  eq(d.switches, { advanced: true, gtd: true });
  eq(d.checklists[0].steps, ["Review today's calendar and the Do next page"]);
  // A choice already made is left alone.
  assert.ok(!advanced(withModeChosen({ ...d, switches: { advanced: false, gtd: true } })));
});

test("the Braindead context becomes low energy", () => {
  const d = load(data({ contexts: ["Home", "Braindead"], items: [item({ id: "a", title: "Tidy photos", kind: "NEXT", context: "Braindead" }), item({ id: "b", title: "Call Sam", kind: "NEXT", context: "Home" })] }));
  eq(d.contexts, ["Home"]);
  eq(d.items.map((i) => [i.context, i.energy]), [[null, "low"], ["Home", null]]);
});

test("Basic hides only what's unused", () => {
  for (const s of ["Projects", "Horizons", "Routines & checklists", "Calendar"]) assert.ok(!shows(basic(), s), s);
  for (const s of ["Someday/Maybe", "Settings"]) assert.ok(shows(basic(), s), s);
  const used = basic({ projects: [project({ title: "Shed" })], horizons: { ...M.emptyData().horizons, goals: ["Run 5k"] },
    items: [item({ title: "Quote", kind: "WAITING", person: "Mike" }), item({ title: "Knot", kind: "REFERENCE" })] });
  eq(keptInBasic(used), ["Projects", "People", "Reference", "Horizons"]);
  assert.ok(!shows(used, "Calendar"));
});

test("search looks in every list", () => {
  const d = basic({ projects: [project({ title: "Kitchen", outcome: "New counter" })], horizons: { ...M.emptyData().horizons, goals: ["Counter debt"] }, items: [
    item({ title: "Measure counter", kind: "SOMEDAY" }), item({ title: "Buy milk" }), item({ title: "Old counter", kind: "DONE" }), item({ title: "Ask Sam", notes: "about the counter", kind: "WAITING" })] });
  eq(searchAll(d, "counter").map((f) => f.title), ["Measure counter", "Old counter", "Counter debt", "Ask Sam", "Kitchen"]);
  eq(searchAll(d, "  "), []);
});

test("an account that never chose a mode keeps this device's", () => {
  const body = Y.split(M.dataToJson(data({ onboarded: true })))["settings/prefs"];
  for (const on of [false, true]) {
    const here = basic({ switches: { advanced: on, gtd: false } });
    const out = Y.apply(M.dataToJson(here), Y.emptyState(), [], { rev: 5, accepted: [], records: [{ type: "settings", id: "prefs", rev: 5, body }] }, M.dataToJson(freshData()));
    const d = keepMode(M.dataFromJson(out.doc), here);
    eq([advanced(d), gtd(d)], [on, false]);
  }
  assert.ok(advanced(keepMode(data({ switches: { advanced: true, gtd: true } }), basic())));
});

test("words follow the setting", () => {
  useTerms(() => false);
  eq([M.kindLabel("SOMEDAY"), M.listName("NEXT"), contextTag("Agendas"), contextFromLabel("talk to")], ["Later", "Next actions", "Talk to", "Agendas"]);
  eq(w(M.WEEKLY_REVIEW_STEPS[7]), "Any Later items to make active projects now?");
  useTerms(() => true);
  eq([M.kindLabel("SOMEDAY"), contextTag("Agendas"), w("Clarify")], ["Someday/Maybe", "@Agendas", "Clarify"]);
  useTerms(() => false);
  eq([plural(1, "project"), plural(0, "project"), plural(2, "project has", "projects have")], ["1 project", "0 projects", "2 projects have"]);
});

test("a big task becomes a project with a real next action", () => {
  eq(firstSteps("Renew car registration")[0], "Sit down at your computer and open the website");
  eq(firstSteps("Getaway payload"), firstSteps("zzz"));
  const big = item({ id: "a", title: "Renew car registration", kind: "NEXT", minutes: 5 });
  const d = startWith(basic({ items: [big] }), big, "Open the website");
  eq([d.projects[0].title, d.items[0].title, d.items[0].projectId, d.items[0].captured], ["Renew car registration", "Open the website", d.projects[0].id, "Renew car registration"]);
  eq(startWith(d, d.items[0], "Get out your credit card").projects.length, 1);
});

test("tasks that are really projects are spotted", () => {
  for (const t of ["Renew car registration", "Plan the spring garden", "garage is a mess", "The garage is a mess!", "Back yard needs work"]) assert.ok(looksLikeProject(t), t);
  for (const t of ["Call the dentist", "Buy milk", "Renew", "Call Mike, the sink is broken"]) assert.ok(!looksLikeProject(t), t);
  const d = basic({ projects: [project({ id: "p", title: "Garden" })], items: [item({ id: "a", title: "Renew car registration", kind: "NEXT" }),
    item({ id: "b", title: "Plan the beds", kind: "NEXT", projectId: "p" }), item({ id: "d", title: "Arrange flowers", kind: "NEXT", oneStep: true })] });
  eq(hiddenProjects(d).map((i) => i.id), ["a"]);
  // "It's just one action" is remembered.
  eq(hiddenProjects(load(d)).map((i) => i.id), ["a"]);
  eq(parseHiddenProjects('{"projects":[{"ref":2,"title":"Car registered","outcome":"New sticker","first_step":"Open the website"},{"ref":3,"title":"No step"}]}'),
    [{ ref: 2, title: "Car registered", outcome: "New sticker", step: "Open the website" }]);
});
