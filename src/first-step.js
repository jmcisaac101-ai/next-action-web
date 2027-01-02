// Telling a task from a project by its words, and ideas for a next action. No AI needed. The same lists as FirstStep.kt and HiddenProjects.kt.
import { makeProject, projectFor } from "./model.js";

const STEPS = [
  ["dentist doctor appointment haircut mechanic plumber electrician vet checkup",
    ["Look up the phone number", "Check your calendar for a free day", "Call and ask what times they have"]],
  ["renew regist appl licen passport insurance tax bill pay cancel claim",
    ["Sit down at your computer and open the website", "Get out your credit card", "Find the last letter or email about it"]],
  ["birthday party trip vacation holiday dinner wedding weekend visit",
    ["Text the people involved to pick a date", "Write down who's coming", "Decide how much to spend"]],
  ["ask tell talk email reply text message call thank",
    ["Write one line about what you want to say", "Look up their number or email", "Text them to ask when's a good time"]],
  ["buy get order shop gift replace",
    ["Write down exactly what you need", "Check the price online", "Pick the store and the day you'll go"]],
  ["write report present budget resume document draft essay",
    ["Open a blank page and write the first line", "Find the last version of it", "List the three points it has to make"]],
  ["clean tidy sort organi garage closet declutter fix repair paint install build",
    ["Set a timer for 10 minutes and start with one corner", "Take a photo of what needs doing", "Get out the tools you'll need"]],
  ["learn research find study practi",
    ["Watch one 10-minute beginner video", "Write down the one thing you want to know", "Text someone who already knows"]],
].map(([starts, steps]) => [starts.split(" "), steps]);
const ANY_STEP = ["Write down the first three things it needs", "Spend 5 minutes looking up how it's done", "Text someone who'd know"];

/** Small things you could physically do first. The first group whose words match wins. */
export function firstSteps(title) {
  const words = title.toLowerCase().split(/[^a-z']+/).filter(Boolean);
  const hit = STEPS.find(([starts]) => words.some((x) => starts.some((s) => (s.length <= 4 ? x === s || x === s + "s" : x.startsWith(s)))));
  return hit?.[1] ?? ANY_STEP;
}

/** The task becomes its next action, and what it was becomes the project, so the rest isn't forgotten. */
export function startWith(d, item, step, title = item.title, outcome = "") {
  const inProject = projectFor(d, item) && !projectFor(d, item).done;
  const whole = makeProject({ title, outcome });
  return {
    ...d,
    projects: inProject ? d.projects : [...d.projects, whole],
    items: d.items.map((i) => (i.id !== item.id ? i : { ...i, title: step, captured: i.captured ?? i.title, projectId: inProject ? i.projectId : whole.id })),
  };
}

// ---------- tasks that are really projects ----------

/** Words that name a result, not something you can get up and do: "renew" hides several steps, "call" doesn't. */
const RESULT_VERBS = new Set(("renew register apply plan organize organise arrange renovate remodel redecorate prepare launch redo refinance declutter " +
  "host complete handle manage resolve improve build develop implement").split(" "));
const RESULT_PHRASES = ["set up ", "sort out ", "deal with ", "figure out ", "get ready ", "work on ", "take care of "];
/** A problem with no action in it at all, like "Garage is a mess". Only short ones, so "Call Mike, the sink is broken" isn't caught. */
const PROBLEM = /^(?:(?:the|my|our|this) )?[a-z']+(?: [a-z']+)? (?:(?:is|are|looks) (?:such |still |all )?(?:a (?:total |huge |complete )?(?:mess|disaster|wreck)|messy|cluttered|broken|falling apart|out of control|overdue)|needs (?:work|fixing|cleaning|organi[sz]ing|sorting))[.!]*$/;

/** True when a task starts with a result instead of an action. A gentle guess, made on the device. */
export function looksLikeProject(title) {
  const t = title.trim().toLowerCase();
  return (t.includes(" ") && RESULT_VERBS.has(t.split(" ")[0].replace(/^[,.:]+|[,.:]+$/g, ""))) || RESULT_PHRASES.some((p) => t.startsWith(p)) || PROBLEM.test(t);
}
/** Next actions that could be projects: not in one already, and not ones you've said are a single step. */
export const loneActions = (d) => d.items.filter((i) => i.kind === "NEXT" && !i.oneStep && !projectFor(d, i));
/** The ones the wording gives away. Something you've timed at 15 minutes or less is taken as one step. */
export const hiddenProjects = (d) => loneActions(d).filter((i) => looksLikeProject(i.title) && (i.minutes ?? 99) > 15);
