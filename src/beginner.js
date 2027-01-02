// The first minute, Basic and Advanced, search, tasks that are really projects, and the log cards. From Beginner.kt, HiddenProjects.kt and Logs.kt.
import * as M from "./model.js";
import { S } from "./store.js";
import * as R from "./store.js";
import * as L from "./logs.js";
import { NAMES, say, w, plural } from "./words.js";
import { advanced, keptInBasic, searchAll } from "./modes.js";
import { firstSteps, hiddenProjects, loneActions } from "./first-step.js";
import { canListen } from "./device.js";
import { ideasCard, sortAll } from "./sort.js";
import { U, cur, esc, err, note, btn, aiBtn, chips, field, card, robot, micIcon, sectionTitle, register, actions, open, home, pageInit, part, livePart, listen, stopListening, dropQuickDraft } from "./ui.js";

const C = M.KIND_COLOR, GOAL = "#AD1457";
const byId = (id) => S.data.items.find((i) => i.id === id);

// ---------- the first minute ----------

pageInit("welcome", (pg) => { pg.wtext = ""; });
part("welcomeHint", (pg) => esc(pg.wtext?.trim() ? "Press Enter or tap Add when you're done."
  : canListen ? "Type it, or tap the microphone and say it." : "Type it, or tap the microphone on your keyboard and say it."));

/** The first thing a new person sees: one question and one box. No setup, no key, no system to learn first. */
function welcome(pg) {
  const added = M.inbox(S.data);
  return `<div class="pad welcome"><h1>What's nagging at you right now?</h1>
    <p class="lead muted">Get it out of your head. Errands, work, worries, half-baked ideas: big or small, any order.</p>
    <div class="inline-add"><input data-bind="wtext" data-enter="welcomeAdd" enterkeyhint="done" autocapitalize="sentences" aria-label="What's nagging at you right now?" placeholder="${added.length ? "Anything else?" : "Renew the car registration"}" value="${esc(pg.wtext)}">
      ${canListen ? `<button class="icon mic ${pg.listening ? "on" : ""}" data-act="${pg.listening ? "stopListening" : "welcomeMic"}" aria-label="${pg.listening ? "Stop listening" : "Speak instead"}">${micIcon}</button>` : ""}</div>
    ${pg.listening ? `<p class="listening small">Listening... <span data-partial>${esc(pg.partial ?? "")}</span></p>` : `<div class="small muted">${livePart("welcomeHint", pg)}</div>`}${err(pg.error)}
    ${btn("Add", "welcomeAdd", { "data-needs": "wtext", disabled: !pg.wtext.trim() }, "filled")}
    ${added.length ? `<ul class="added">${[...added].reverse().map((i) => `<li>${esc(i.title)}</li>`).join("")}</ul>
      <p class="muted">${added.length < 3 ? "Add a few more, or carry on when you're ready." : "Nice. That's out of your head now."}</p>
      ${btn(added.length === 1 ? "Sort this one" : `Sort these ${added.length} things`, "welcomeSort", {}, "filled wide")}`
      : `<p class="small muted">Stuck? Start with one of these:</p><div class="chips">${["Call", "Buy", "Book", "Fix", "Reply to", "Ask"].map((s) => `<button class="chip" data-act="welcomeStart" data-val="${s}">${s}...</button>`).join("")}</div>`}
    <div class="rowb">${btn("How does this work?", "page", { "data-page": "howItWorks" })}<span class="grow"></span>${btn("Skip", "welcomeSkip")}</div></div>`;
}

const onboarded = () => R.update((d) => ({ ...d, onboarded: true }));
actions({
  welcomeAdd: () => { const pg = cur(); if (pg.wtext.trim()) { R.capture(pg.wtext); pg.wtext = ""; } },
  welcomeMic: () => listen((p) => R.capture(p)),
  welcomeStart: (el) => {
    cur().wtext = el.dataset.val + " ";
    setTimeout(() => { const box = document.querySelector('[data-bind="wtext"]'); box?.focus(); box?.setSelectionRange(99, 99); }, 0);
  },
  welcomeSort: () => { stopListening(); onboarded(); U.stack = []; open(sortAll(M.inbox(S.data), { welcome: true })); },
  welcomeSkip: () => { onboarded(); home("OVERVIEW"); },
});

/** The whole idea in three steps. The full map is one tap further, for anyone who wants it. */
function howItWorks() {
  const steps = [
    ["Get it out of your head", "Type or say anything on your mind. It all lands in one place, your Inbox, so you can stop trying to remember it.", C.CALENDAR],
    ["Sort it with a tap", "For each one: do it soon, waiting on someone, later, or delete it. That's all you have to decide.", C.REVIEW],
    ["See one thing to do", "The Do next page picks one thing that fits. Do it, tick it off, and it shows you the next.", C.NEXT],
  ];
  return `<div class="pad">${steps.map(([t, text, c], i) => card(`<h3 style="color:${c}">${i + 1}. ${t}</h3><p>${text}</p>`, c, "tint")).join("")}
    <p>Once a week, look over your lists so nothing slips. The app will offer when it's time.</p>
    ${note("It's based on Getting Things Done, a method by David Allen. You don't need to know it to use the app.")}
    ${btn("See the whole system on one map", "workflow")}${btn("What each word means", "page", { "data-page": "names" })}</div>`;
}

const ABOUT = {
  "Waiting on someone": "Someone else has the next move.", "Later": "Ideas and things you might do, but not now.",
  "Place or tool": "Where you need to be, or what you need, to do something.", "Talk to": "Things to talk about with someone next time you see them.",
  "Sort": "Deciding what something is and where it goes.", "Things to keep": "Worth keeping, but nothing to do about it.",
  "Big picture": "Your purpose, vision, goals and areas of life.", "Clear your head": "Going area by area to find what's on your mind.",
};
/** Every plain name beside its GTD name, so nobody wonders where a list went. */
const names = () => `<div class="pad"><p>The same lists, worded two ways: in plain words, or in Getting Things Done (GTD) terminology. Switch in Settings any time.</p>
  ${NAMES.map(([plain, gtd]) => `<div class="mrow"><div class="title b">${plain}</div><b class="small" style="color:${M.ASK_COLOR}">GTD: ${gtd}</b><small class="muted">${ABOUT[plain]}</small></div>`).join("")}</div>`;

// ---------- Basic and Advanced ----------

/** At the top of Settings: how much of the app to show, and which words it uses. */
export function modeSettings() {
  const d = S.data, kept = keptInBasic(d);
  const option = (on, title, text) => `<button class="mode ${advanced(d) === on ? "on" : ""}" role="radio" aria-checked="${advanced(d) === on}" data-act="setMode" data-val="${on ? 1 : 0}"><i></i><span><b>${title}</b><small>${text}</small></span></button>`;
  return `<h4>How much to show</h4><div role="radiogroup">${option(false, "Basic", "Capture, sort and do. The rest appears once you use it.")}
    ${option(true, "Advanced", "Every tool, all the time: projects, people, reviews, goals, mind maps and more.")}</div>
    ${note("Switch any time. Nothing is deleted or changed, and search finds everything in both." +
      (!advanced(d) && kept.length ? ` Still showing because you use them: ${kept.map(sectionTitle).join(", ")}.` : ""))}
    <h4>Wording</h4><label class="switch"><span><b>Use GTD terminology</b><br><small>Like "Someday/Maybe" for Later. For people who know Getting Things Done.</small></span>
      <input type="checkbox" data-act="switch" data-key="gtd" ${M.on(d, "gtd") ? "checked" : ""}><i></i></label>
    ${btn("See what each word means", "page", { "data-page": "names" })}`;
}
actions({ setMode: (el) => R.setSwitch("advanced", el.dataset.val === "1") });

// ---------- search ----------

/** What was searched for, kept while you open a result and come back. */
let lastSearch = "";
pageInit("search", (pg) => { pg.q = lastSearch; if (!pg.q) setTimeout(() => document.querySelector('[data-bind="q"]')?.focus(), 50); });
part("searchResults", (pg) => {
  lastSearch = pg.q;
  if (!pg.q.trim()) return note("Looks in every list, including finished things and your notes.");
  const found = searchAll(S.data, pg.q).slice(0, 200);
  return found.length ? found.map((f) => `<div class="mrow tap" data-act="openFound" data-type="${f.page.type}" data-id="${esc(f.page.id ?? "")}" data-name="${esc(f.page.name ?? "")}">
    <div class="title">${esc(f.title)}</div><small class="muted">In ${esc(f.where)}</small></div>`).join("") : note(`Nothing matches "${pg.q.trim()}".`);
});
const search = (pg) => `<div class="pad"><input type="search" data-bind="q" placeholder="Search everything" aria-label="Search everything" value="${esc(pg.q)}">${livePart("searchResults", pg)}</div>`;
actions({ openFound: (el) => { const { type, id, name } = el.dataset; open(type === "section" ? { type, name } : { type, id }); } });

/** The one-line introduction, for anyone who hasn't met the assistant. */
export const meetAssistant = (name) => `<div class="meet">${robot(40)}<div><h3>Hi, I'm ${esc(name)}.</h3>
  <p>I'm the AI helper in this app. I can sort your inbox, answer questions about your lists, and make changes when you ask.</p></div></div>`;

// ---------- tasks that are really projects ----------

/** One task that's probably more than one step. One at a time, and never again once you say it's fine. */
export function hiddenProjectCard(suggested) {
  const list = hiddenProjects(S.data);
  if (!M.on(S.data, "nudges") || !list.length) return "";
  const item = list.find((i) => i.id === suggested?.id) ?? list[0];
  return card(`<b style="color:${M.PROJECT_COLOR}">"${esc(item.title)}" sounds like more than one step.</b><small>Make it a project, and put just its next action on your list.</small>
    <div class="rowb">${btn("Find its next action", "section", { "data-name": HIDDEN })}${btn("It's just one action", "keepOneStep", { "data-id": item.id })}</div>`, M.PROJECT_COLOR, "tint");
}
export const HIDDEN = "Really a project?";

export function hiddenProjectsPage(pg) {
  const d = S.data, { found, busy, message } = R.spotter, name = d.assistantName;
  pg.rows ??= {};
  const plain = hiddenProjects(d), list = loneActions(d).filter((i) => found[i.id] || plain.includes(i));
  let h = `<div class="pad">${note('An action is something you can get up and do, like "call" or "open". "Renew the car registration" is really several steps. These could be projects, each with one clear next action.')}`;
  if (S.apiKey) h += aiBtn(busy ? `${name} is looking...` : `Ask ${name} to check my list`, "spotProjects", { disabled: busy }, "filled ask");
  if (message) h += `<p class="small">${esc(message)}</p>`;
  if (!list.length && !message) h += note("Nothing here right now. Every action looks like a single step.");
  for (const item of list) {
    const idea = found[item.id], id = item.id, t = `title:${id}`, s = `step:${id}`;
    if (!pg.rows[id] || pg.rows[id].from !== idea) {
      pg.rows[id] = { id, from: idea };
      pg[t] = idea?.title ?? item.title; pg[s] = idea?.step ?? firstSteps(item.title)[0];
    }
    const row = pg.rows[id];
    h += card(`<h3>${esc(item.title)}</h3>${idea ? `<small style="color:${M.ASK_COLOR}">${esc(name)} suggests</small>` : ""}
      ${field("Project", t, pg[t])}${field("Next action", s, pg[s], { hint: "Keep this idea, or type your own." })}${row.choosing ? ideasCard(item.title, row) : ""}
      <div class="rowb">${btn("Make it a project", "makeProject", { "data-id": id, "data-needs": `${t},${s}`, disabled: !pg[t].trim() || !pg[s].trim() }, "filled")}
      ${row.choosing ? "" : btn("Other ideas", "otherIdeas", { "data-id": id })}${btn("It's just one action", "keepOneStep", { "data-id": id })}</div>`, M.PROJECT_COLOR, "tint");
  }
  return h + `</div>`;
}
actions({
  spotProjects: () => R.spotProjects(loneActions(S.data).slice(0, 60)),
  spotFromList: () => { open({ type: "section", name: HIDDEN }); return R.spotProjects(loneActions(S.data).slice(0, 60)); },
  otherIdeas: (el) => { cur().rows[el.dataset.id].choosing = true; },
  keepOneStep: (el) => R.itsOneStep(byId(el.dataset.id)),
  makeProject: (el) => {
    const pg = cur(), id = el.dataset.id;
    R.makeItAProject(byId(id), pg[`step:${id}`].trim(), pg[`title:${id}`].trim(), R.spotter.found[id]?.outcome ?? "");
    delete pg.rows[id];
  },
});

// ---------- logs: weigh-ins and other progress ----------

const logCard = (title, body, color = GOAL) => card(`<h3 style="color:${color}">${esc(title)}</h3>${body}`, color, "tint");
const logIt = (i = 0) => btn("Log it", "logIt", { "data-i": i }, "filled");
const under = (goal) => (goal ? `, under "${esc(goal)}".` : ".");

/** What a capture would put in a log: [misheard weights to pick from, a weigh-in, or a plain entry in a log you already have]. */
function loggable(text) {
  const d = S.data;
  const guesses = L.misheardWeights(d, text);
  if (guesses.length) return { guesses };
  const weight = L.weighInFrom(d, text);
  return weight ? { weight } : { entry: L.quickEntry(d, text) };
}
/** In the capture box, when what's there is a weigh-in or other progress: what will be kept and where, and one tap to keep it. */
part("captureLog", (c) => {
  const text = (c?.ctext ?? "").trim(), d = S.data;
  if (!text) return "";
  const { guesses, weight, entry } = loggable(text);
  if (guesses) {
    return logCard(`Is this your weight for ${L.dayText(guesses[0].date)}?`, `<small>It may have been misheard. Tap the right one to log it, or fix the number above.</small>
      <div class="rowb">${guesses.map((g, i) => btn(L.amountOf(g), "logIt", { "data-i": i }, "outline")).join("")}</div>`);
  }
  if (weight) {
    const before = L.weighIns(L.weightLog(d)?.notes).find((x) => x.date === weight.date), far = L.farFromLast(d, weight);
    return logCard(`${L.amountOf(weight)}, ${L.dayText(weight.date)}`, `<small>Goes in your weight log${under(L.weightGoal(d))}</small>
      ${before && L.amountOf(before) !== L.amountOf(weight) ? `<small>Replaces ${esc(L.amountOf(before))} for that day.</small>` : ""}
      ${far ? `<small class="warn">That's a long way from your last one, ${esc(L.amountOf(far))}. Check the number.</small>` : ""}${logIt()}`);
  }
  if (!entry) return "";
  return logCard(`${entry.text}, ${L.dayText(entry.date)}`, `<small>Goes in your ${esc(L.logNamed(d, entry.log, entry.target)?.title)}${under(L.targetName(d, entry.target))}</small>${logIt()}`);
});

/** What the assistant wasn't sure about, with one tap per possible goal or project. */
export function logQuestionCard(item) {
  const q = L.logQuestion(S.data, item);
  if (!q) return "";
  const [e, options] = q;
  return card(`<small>You said: "${esc((item.notes.trim() || item.title).slice(0, 120))}"</small><h3 style="color:${M.ASK_COLOR}">Log ${esc(e.text)} for ${L.dayText(e.date)}? If so, which is it for?</h3>
    ${options.map((o) => btn(o, "logFor", { "data-id": item.id, "data-val": o }, "outline")).join("")}${btn("No, leave it in the inbox", "logNo", { "data-id": item.id })}`, M.ASK_COLOR, "tint");
}

actions({
  logIt: (el) => {
    const { guesses, weight, entry } = loggable(U.capture.ctext.trim()), x = guesses ? guesses[+el.dataset.i] : weight;
    if (!x && !entry) return;
    stopListening();
    U.capture = null;
    dropQuickDraft();
    R.undoable("", () => R.update((d) => (x ? L.logWeight(d, x) : L.addToLog(d, entry))));
    S.undo.text = x ? L.loggedWeightText(S.data, x) : L.loggedText(S.data, entry);
  },
  logFor: (el) => {
    const item = byId(el.dataset.id), [e] = L.logQuestion(S.data, item), chosen = { ...e, target: L.logTarget(S.data, el.dataset.val) };
    const moved = R.moveToLog(item, (d) => L.addToLog(d, chosen), (d) => L.loggedText(d, chosen));
    if (moved) S.undo = { text: moved[0], run: moved[1] };
  },
  logNo: (el) => R.setDraft(L.questionKey(el.dataset.id), ""),
});

const logRow = (log, summary) => `<div class="hrow small"><span class="grow">${esc(L.logName(log.title))}: ${esc(summary)}</span>${btn("Open log", "edit", { "data-id": log.id }, "text small")}</div>`;
/** Under a goal: every log kept for it, with where it stands. */
export function goalLogs(goal) {
  const d = S.data, weight = L.weightLog(d), now = weight && L.weightGoal(d) === goal ? L.weightSummary(weight.notes) : null;
  return (now ? logRow(weight, now) : "") + L.logs(d).filter((l) => L.targetOf(d, l)?.goal === goal).map((l) => { const s = L.logSummary(l); return s ? logRow(l, s) : ""; }).join("");
}
/** On a project's page: its logs. */
export function projectLogs(id) {
  const list = L.logs(S.data).filter((l) => l.projectId === id);
  return list.length ? `<h4>Logs</h4>` + list.map((l) => logRow(l, L.logSummary(l) ?? "nothing logged yet.")).join("") : "";
}

register({
  pages: { welcome, howItWorks, names, search },
  titles: { welcome: "", howItWorks: "How the app works", names: "What each word means", search: "Search" },
  colors: { welcome: "#00897B", howItWorks: "#00897B", names: "#00897B" },
});
