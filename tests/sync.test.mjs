// Run with: node --test tests/*.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as Y from "../src/sync-core.js";
import * as M from "../src/model.js";

const sortChanges = (cs) => [...cs].sort((a, b) => (`${a.type}/${a.id}` < `${b.type}/${b.id}` ? -1 : 1));

for (const c of JSON.parse(readFileSync(new URL("./sync-cases.json", import.meta.url), "utf8"))) {
  test(c.name, () => {
    const out = Y.apply(c.doc, c.state, c.sent, c.reply, c.defaults);
    for (const [k, v] of Object.entries(c.expect)) assert.ok(Y.same(out.doc[k], v), `${k}: ${JSON.stringify(out.doc[k])}\nexpected ${JSON.stringify(v)}`);
    const sends = sortChanges(Y.diff(out.doc, out.state));
    assert.ok(Y.same(sends, sortChanges(c.sends)), `sends ${JSON.stringify(sends)}\nexpected ${JSON.stringify(c.sends)}`);
  });
}

// ---------- several devices making random changes, sometimes offline or losing a reply ----------

/** The same rules as sync_records in the database script. */
class Server {
  rev = 0; rows = new Map();
  sync(since, changes) {
    const accepted = [], done = new Set(), stale = new Set();
    for (const c of structuredClone(changes)) {
      const key = `${c.type}/${c.id}`;
      if ((this.rows.get(key)?.rev ?? 0) !== c.rev) { stale.add(key); continue; }
      this.rows.set(key, { type: c.type, id: c.id, rev: ++this.rev, deleted: !!c.deleted, body: c.deleted ? {} : c.body });
      accepted.push({ type: c.type, id: c.id, rev: this.rev }); done.add(key);
    }
    const records = [...this.rows].filter(([k, r]) => (r.rev > since || stale.has(k)) && !done.has(k)).map(([, r]) => r);
    return structuredClone({ rev: this.rev, accepted, records });
  }
}

function random(seed) {
  let s = seed;
  const next = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
  return { chance: (p) => next() < p, pick: (a) => a[Math.floor(next() * a.length)] };
}

const reload = (doc) => M.dataToJson(M.dataFromJson(doc));

test("devices always end up the same, whatever order they sync in", () => {
  for (let seed = 1; seed <= 1500; seed++) {
    const r = random(seed), server = new Server();
    let n = 0;
    const devices = [0, 1, 2].map(() => ({ doc: reload(M.dataToJson(M.emptyData())), state: Y.emptyState() }));
    const sync = (d, lose = false) => {
      const sent = d.state.joined ? Y.diff(d.doc, d.state) : [];
      const reply = server.sync(d.state.rev, sent);
      if (lose) return;
      const out = Y.apply(d.doc, d.state, sent, reply, M.dataToJson(M.emptyData()));
      d.doc = reload(out.doc); d.state = out.state;
    };
    for (let step = 0; step < 60; step++) {
      const d = r.pick(devices), items = d.doc.items, it = items.length ? r.pick(items) : null;
      const set = (f) => { d.doc = { ...d.doc, items: items.map((x) => (x === it ? { ...x, ...f } : x)) }; };
      const what = r.pick(["add", "add", "title", "kind", "project", "delete", "context", "tick", "usage", "sync", "sync", "lose"]);
      if (what === "add") d.doc = { ...d.doc, items: [...items, { id: `i${++n}`, title: `Task ${n}`, notes: "", kind: "INBOX", createdAt: n }] };
      else if (what === "title" && it) set({ title: `Edit ${++n}` });
      else if (what === "kind" && it) set(r.pick([{ kind: "DONE", doneAt: ++n }, { kind: "NEXT", doneAt: null }, { kind: "CALENDAR", date: "2027-01-01", doneAt: null }]));
      else if (what === "project" && it) {
        const p = { id: `p${++n}`, title: `Project ${n}`, outcome: "", supportNotes: "", done: false, someday: false, docs: [], createdAt: n };
        d.doc = { ...d.doc, projects: [...d.doc.projects, p], items: items.map((x) => (x === it ? { ...x, projectId: p.id } : x)) };
      } else if (what === "delete" && it) d.doc = { ...d.doc, items: items.filter((x) => x !== it) };
      else if (what === "context") d.doc = { ...d.doc, contexts: r.chance(0.5) && d.doc.contexts.length > 3 ? d.doc.contexts.slice(1) : [...d.doc.contexts, `C${++n}`] };
      else if (what === "tick" && d.doc.checklists.length) d.doc = { ...d.doc, checklists: d.doc.checklists.map((c, i) => (i ? c : { ...c, ticked: r.pick([[0], [1, 2], []]) })) };
      else if (what === "usage") d.doc = { ...d.doc, revived: d.doc.revived + 1 };
      else if (what === "sync" || what === "lose") sync(d, what === "lose");
    }
    // Like the apps, a device syncs again straight away while it still has something to send.
    const settle = (d) => { let tries = 0; do { sync(d); assert.ok(++tries <= 4, `seed ${seed}: never settles`); } while (Y.diff(d.doc, d.state).length); };
    for (let i = 0; i < 2; i++) devices.forEach(settle);
    const views = devices.map((d) => Y.split(d.doc));
    for (const v of views.slice(1)) for (const k of new Set([...Object.keys(views[0]), ...Object.keys(v)])) {
      assert.ok(Y.same(views[0][k], v[k]), `seed ${seed}: ${k} differs: ${JSON.stringify(views[0][k])} and ${JSON.stringify(v[k])}`);
    }
    devices.forEach((d) => assert.deepEqual(Y.diff(d.doc, d.state), [], `seed ${seed}: still has something to send`));
    assert.equal(views[0]["settings/prefs"].contexts.length, new Set(views[0]["settings/prefs"].contexts).size, `seed ${seed}: doubled context`);
  }
});
