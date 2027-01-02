// Basic mode shows the few things a newcomer needs. Advanced shows everything. The same rules as Modes.kt on Android.
// Switching only changes what's on screen: nothing is deleted, and anything already in use stays visible in Basic.
import * as M from "./model.js";
import { w } from "./words.js";

export const advanced = (d) => M.on(d, "advanced");

const starter = (c) => M.defaultChecklists().some((x) => x.name === c.name && JSON.stringify(x.steps) === JSON.stringify(c.steps));
/** Pages that Basic leaves out until there's something of the person's own on them. */
const USES = {
  "Projects": (d) => d.projects.some((p) => !p.done),
  "People": (d) => M.people(d).length > 0,
  "Calendar": (d) => d.items.some((i) => i.kind === "CALENDAR"),
  "Reference": (d) => d.items.some((i) => i.kind === "REFERENCE"),
  "Horizons": ({ horizons: h }) => !!(h.purpose.trim() || h.vision.trim() || h.goals.length || h.areas.length),
  "Routines & checklists": (d) => d.checklists.some((c) => c.ticked.length || !starter(c)),
  // A review is worth offering once there's a week or so to look back on.
  "Weekly review": (d) => d.lastReview != null || d.items.some((i) => Date.now() - i.createdAt > 5 * 86_400_000),
  "Mind map": (d) => M.activeProjects(d).length >= 3,
  "Fresh start": (d) => d.items.some((i) => i.kind === "NEXT" && M.ageDays(i) > 30),
};
export const uses = (d, section) => USES[section]?.(d) ?? true;
/** Whether a page is offered: always in Advanced, and in Basic when it's one of the basics or already in use. */
export const shows = (d, section) => advanced(d) || uses(d, section);
/** The extra pages Basic is still showing because they're in use. */
export const keptInBasic = (d) => ["Projects", "People", "Calendar", "Reference", "Horizons", "Routines & checklists"].filter((s) => uses(d, s));
/** The tabs along the bottom. In Basic, projects and people are under More once there are some. */
export const tabIds = (d) => (advanced(d) ? ["OVERVIEW", "INBOX", "NOW", "PROJECTS", "PEOPLE", "MORE"] : ["OVERVIEW", "INBOX", "NOW", "MORE"]);

/** What a brand-new person starts with: Basic mode and plain words. */
export const freshData = () => ({ ...M.emptyData(), switches: { advanced: false, gtd: false } });

const RENAMED_STEPS = {
  "Review today's calendar and the Now list": "Review today's calendar and the Do next page",
  "Pick the next actions for today from Now": "Pick the next actions for today from Do next",
};
/** People who had the app before Basic mode keep every tool and the terms they know. */
export function withModeChosen(d) {
  if ("advanced" in d.switches && "gtd" in d.switches) return d;
  const had = d.onboarded || d.items.length > 0 || d.projects.length > 0;
  return { ...d, switches: { advanced: had, gtd: had, ...d.switches },
    checklists: d.checklists.map((c) => (c.steps.some((s) => RENAMED_STEPS[s]) ? { ...c, steps: c.steps.map((s) => RENAMED_STEPS[s] ?? s) } : c)) };
}
/** Lists from a backup or an account that never chose a mode keep the one this device is in. */
export function keepMode(d, from) {
  const mine = Object.fromEntries(Object.entries(from.switches).filter(([k]) => k === "advanced" || k === "gtd"));
  return { ...d, switches: { ...mine, ...d.switches } };
}

/** Looks in every list, whatever the mode hides. Names that match come before notes that match. */
export function searchAll(d, query) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const hit = (...parts) => parts.some((p) => String(p ?? "").toLowerCase().includes(q));
  const out = [], big = w("Horizons");
  const add = (title, where, page) => out.push({ title, where, page });
  for (const i of d.items) {
    const p = M.projectFor(d, i)?.title;
    if (i.kind === "TRASH" || !hit(i.title, i.notes, i.person, i.whenWhere, i.captured, p)) continue;
    add(i.title, [M.listName(i.kind), i.person, p].filter(Boolean).join(" · "), { type: ["INBOX", "REVIEW"].includes(i.kind) ? "clarify" : "edit", id: i.id });
  }
  d.projects.filter((p) => hit(p.title, p.outcome, p.supportNotes)).forEach((p) =>
    add(p.title, p.done ? "Finished project" : p.someday ? `Project, ${M.listName("SOMEDAY")}` : "Project", { type: "project", id: p.id }));
  d.checklists.filter((c) => hit(c.name, ...c.steps)).forEach((c) => add(c.name, "Checklist", { type: "checklist", id: c.id }));
  const horizons = { type: "section", name: "Horizons" };
  d.horizons.goals.filter((g) => hit(g)).forEach((g) => add(g, `Goal · ${big}`, horizons));
  d.horizons.areas.filter((a) => hit(a)).forEach((a) => add(a, `Area · ${big}`, horizons));
  if (hit(d.horizons.purpose)) add("Your purpose", big, horizons);
  if (hit(d.horizons.vision)) add("Your vision", big, horizons);
  const named = (f) => f.title.toLowerCase().includes(q);
  return [...out.filter(named), ...out.filter((f) => !named(f))];
}
