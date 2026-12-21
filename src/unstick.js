// Ported from Unstick.kt: spots projects with no progress for a week, suggests quick starters, and prepares Sage's unstick prompt.
import { activeProjects, nextActionsFor, ageDays, looksVague, KIND_LABEL } from "./model.js";

const DAY_MS = 86_400_000;
export const STUCK_DAYS = 7;
export const STUCK_COLOR = "#E65100";

/** The last time anything happened on a project: started, or one of its actions was added, done or confirmed. 0 if unknown. */
export function lastMoved(d, p) {
  const times = [p.createdAt ?? 0];
  for (const it of d.items) {
    if (it.projectId === p.id) {
      if (it.createdAt) times.push(it.createdAt);
      if (it.doneAt) times.push(it.doneAt);
      if (it.checkedAt) times.push(it.checkedAt);
    }
  }
  return Math.max(...times);
}

/** Days since anything moved on the project, or null when the app has no record of it moving at all. */
export function quietDays(d, p, now = Date.now()) {
  const last = lastMoved(d, p);
  return last > 0 ? Math.trunc((now - last) / DAY_MS) : null;
}

/** Active projects with no progress for a week or more, longest-quiet first. "Not this week" hides one for 7 days. */
export function stuckProjects(d, now = Date.now()) {
  return activeProjects(d)
    .filter((p) => (quietDays(d, p, now) ?? Number.MAX_SAFE_INTEGER) >= STUCK_DAYS &&
      (p.snoozedAt == null || now - p.snoozedAt > STUCK_DAYS * DAY_MS))
    .sort((a, b) => (quietDays(d, b, now) ?? Number.MAX_SAFE_INTEGER) - (quietDays(d, a, now) ?? Number.MAX_SAFE_INTEGER));
}

export function quietText(d, p, now = Date.now()) {
  const days = quietDays(d, p, now);
  if (days == null) return "No progress recorded yet";
  if (days < STUCK_DAYS) return `Moved ${days <= 0 ? "today" : `${days} day${days === 1 ? "" : "s"} ago`}`;
  if (days < 14) return `No progress for ${days} days`;
  if (days < 60) return `No progress for ${Math.trunc(days / 7)} weeks`;
  return `No progress for ${Math.trunc(days / 30)} months`;
}

// ---------- Ideas to get it moving ----------

const starter = (title, context = null, minutes = null, why = "") => ({ title, context, minutes, why });

const PROJECT_KINDS = [
  {
    words: ["buy", "purchase", "new ", "replace", "upgrade", "shop", "laptop", "phone", "car ", "tv ", "furniture", "couch", "bike", "appliance"],
    ideas: (t) => [
      starter(`List exactly what you need to buy for ${t}`, "Anywhere", 2, "A purchase stalls until you know what you're shopping for."),
      starter(`Set a budget for ${t}`, "Anywhere", 2, "A number makes the choice smaller."),
      starter(`Look up three options for ${t} and note the prices`, "Computer", 15, "Comparing three is enough to decide."),
    ],
  },
  {
    words: ["fix", "repair", "renovat", "paint", "garage", "basement", "deck", "roof", "fence", "kitchen", "bathroom", "yard", "garden", "leak", "install", "build"],
    ideas: (t) => [
      starter(`Go look at ${t} for 2 minutes and write down the first job`, "Home", 2, "Seeing it again turns a big job into a first step."),
      starter(`List the tools and materials needed for ${t}`, "Home", 5, "Often the real blocker is a missing part."),
      starter(`Text someone who's done this before and ask how they'd start ${t}`, "Phone", 2, "A quick tip from someone who's done it saves hours."),
      starter(`Call for a quote on ${t}`, "Phone", 10, "If it's not a DIY job, the next action is a call."),
    ],
  },
  {
    words: ["trip", "vacation", "holiday", "travel", "party", "wedding", "birthday", "event", "visit", "reunion", "anniversary", "christmas"],
    ideas: (t) => [
      starter(`Pick a date for ${t}`, "Anywhere", 2, "Everything else waits on the date."),
      starter(`Write the guest list or who's going for ${t}`, "Anywhere", 5, "Knowing who decides where and how big."),
      starter(`Book the first thing for ${t} (venue, flight or table)`, "Computer", 15, "One booking makes it real."),
    ],
  },
  {
    words: ["hire", "contractor", "quote", "find a", "lawyer", "accountant", "plumber", "electrician", "babysitter", "tutor", "mechanic"],
    ideas: (t) => [
      starter(`Ask a friend or neighbour who they'd recommend for ${t}`, "Phone", 2, "A recommendation beats a search."),
      starter(`List three people or companies to contact for ${t}`, "Computer", 10, "Three names gets you from thinking to calling."),
    ],
  },
  {
    words: ["tax", "insurance", "bank", "budget", "finance", "mortgage", "loan", "estate", "pension", "rrsp", "invest", "claim", "bills", "paperwork", "forms", "passport", "licen"],
    ideas: (t) => [
      starter(`Gather the papers for ${t} into one folder`, "Home", 10, "Paperwork stalls when the pieces are in different places."),
      starter(`Write the one question you need answered for ${t}, and who can answer it`, "Anywhere", 2, "Most paperwork is blocked on a single question."),
      starter(`Email or call that person with the question about ${t}`, "Email", 5, "Hand the question off and it moves while you wait."),
    ],
  },
  {
    words: ["doctor", "dentist", "health", "fitness", "gym", "diet", "weight", "run", "physio", "appointment", "eye"],
    ideas: (t) => [
      starter(`Call to book the appointment for ${t}`, "Phone", 5, "Most health projects move with one phone call."),
      starter(`Put a first session for ${t} in the calendar`, "Anywhere", 2, "A time on the calendar beats an intention."),
    ],
  },
  {
    words: ["learn", "course", "study", "reading", "certif", "lesson", "practice", "language", "guitar", "piano", "skill"],
    ideas: (t) => [
      starter(`Open the material for ${t} and do just 10 minutes`, "Anywhere", 10, "Starting small gets past the dread."),
      starter(`Find one beginner resource for ${t}`, "Computer", 10, "Choosing where to start is often the block."),
    ],
  },
  {
    words: ["write", "report", "plan", "proposal", "presentation", "deck", "document", "article", "book", "speech", "resume", "cv", "website", "blog"],
    ideas: (t) => [
      starter(`Open a blank page and write the title and three headings for ${t}`, "Computer", 5, "A skeleton is easier to fill than a blank page."),
      starter(`Talk through ${t} out loud for 2 minutes and capture the main point`, "Anywhere", 2, "Saying it first makes writing it easier."),
    ],
  },
  {
    words: ["sell", "declutter", "clean", "organiz", "organis", "sort", "move", "moving", "donate", "closet", "storage", "attic"],
    ideas: (t) => [
      starter(`Set a 10-minute timer and do one shelf or one box for ${t}`, "Home", 10, "A small, timed piece beats waiting for a free day."),
      starter(`Take photos of the first item to sell for ${t}`, "Home", 5, "Photos are the first step to a listing."),
    ],
  },
  {
    words: ["client", "team", "launch", "meeting", "boss", "manager", "strategy", "work "],
    ideas: (t) => [
      starter(`Email the one person who can unblock ${t} with a clear question`, "Email", 5, "Work projects often wait on someone else's answer."),
      starter(`Add ${t} to the agenda for your next meeting`, "Agendas", 2, "Raising it in person gets a decision."),
    ],
  },
];

const generalStarters = (t) => [
  starter(`Sit for 2 minutes and list who you could call about ${t}`, "Anywhere", 2, "Most stuck projects need one person's help or answer."),
  starter(`Write one sentence on what's blocking ${t}`, "Anywhere", 2, "Naming the block usually shows the next step."),
  starter(`List what you'd need to buy or get for ${t}`, "Anywhere", 2, "Something missing is a common hidden block."),
  starter(`Do the smallest rough first step on ${t}: 5 minutes, no more`, "Anywhere", 5, "Five rough minutes beats waiting for the right mood."),
  starter(`Decide whether ${t} still matters this month, or move it to Someday`, "Anywhere", 2, "Letting go on purpose is progress too."),
];

/** Ideas worked out on this device, no AI needed: what's missing first, then what usually moves this kind of project. */
export function starters(d, p) {
  const t = p.title.trim();
  const text = " " + [p.title, p.outcome, p.supportNotes, p.horizon ?? ""].join(" ").toLowerCase().replace(/[^a-z0-9]+/g, " ") + " ";
  const out = [];
  if (!p.outcome.trim()) out.push(starter(`Write one sentence: what does done look like for ${t}?`, "Anywhere", 2, "A fuzzy finish line is the most common reason projects stall."));
  d.items.filter((i) => i.projectId === p.id && i.kind === "WAITING" && ageDays(i) >= 5).slice(0, 2).forEach((w) => {
    out.push(starter(`Follow up with ${w.person ?? "them"} on ${w.title}`, w.person ? "Phone" : "Email", 5,
      `This has been waiting ${ageDays(w)} days and may be what's holding the project.`));
  });
  nextActionsFor(d, p).filter((i) => ageDays(i) >= STUCK_DAYS && ((i.minutes ?? 0) > 30 || looksVague(i.title))).slice(0, 1).forEach((n) => {
    out.push(starter(`Break "${n.title}" into a step you can do in 10 minutes`, "Anywhere", 2,
      `It's been sitting ${ageDays(n)} days; it may be too big or too vague to start.`));
  });
  PROJECT_KINDS.filter((k) => k.words.some((w) => text.includes(" " + w))).slice(0, 2).forEach((k) => out.push(...k.ideas(t)));
  out.push(...generalStarters(t));

  const existing = new Set(d.items.filter((i) => i.projectId === p.id && i.kind !== "TRASH").map((i) => i.title.toLowerCase()));
  const seen = new Set();
  const unique = [];
  for (const s of out) {
    const key = s.title.toLowerCase();
    if (existing.has(key) || seen.has(key)) continue;
    seen.add(key);
    const matchedCtx = s.context ? d.contexts.find((c) => c.toLowerCase() === s.context.toLowerCase()) ?? null : null;
    unique.push({ ...s, context: matchedCtx });
  }
  return unique;
}

export function unstickBrief(d, p, now = Date.now()) {
  const L = [];
  L.push(`Project: ${p.title}`);
  L.push(`What done looks like: ${p.outcome.trim() || "not written yet"}`);
  if (p.horizon) L.push(`Serves: ${p.horizon}`);
  if (p.supportNotes.trim()) L.push(`Notes: ${p.supportNotes.slice(0, 1500)}`);
  if (p.docs?.length) L.push(`Support documents: ${p.docs.map((x) => x.name).join(", ")}`);
  L.push(quietText(d, p, now) + ".");
  const mine = d.items.filter((i) => i.projectId === p.id);
  const open = mine.filter((i) => ["NEXT", "WAITING", "CALENDAR", "SOMEDAY"].includes(i.kind));
  L.push("Open actions:" + (open.length ? "" : " none"));
  open.forEach((it) => {
    L.push(`- ${KIND_LABEL[it.kind]}: ${it.title}` +
      (it.context ? ` @${it.context}` : "") +
      (it.person ? ` (with ${it.person})` : "") +
      (it.date ? ` on ${it.date}` : "") +
      ` · ${ageDays(it, now)} days old` +
      (it.notes.trim() ? ` · notes: ${it.notes.replace(/\n/g, " ").slice(0, 200)}` : ""));
  });
  const done = mine.filter((i) => i.kind === "DONE").sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0)).slice(0, 10);
  if (done.length) L.push("Already done: " + done.map((i) => i.title).join("; "));
  L.push(`My contexts: ${d.contexts.join(", ")}`);
  return L.join("\n") + "\n";
}

export const UNSTICK_SYSTEM = `You help one person get a stuck project moving again. They run their life with David Allen's Getting Things Done. You get one project: its name, what done looks like, notes, its open and finished actions, and how long since anything moved.
First work out what kind of project this is and what usually moves that kind forward. For example: a purchase needs a list, a budget, options and a decision; a repair needs a look, materials and maybe a tradesperson; an event needs a date, a guest list and a first booking; paperwork needs the papers in one place and one question to the right person; a piece of writing needs an outline.
In "why", name the most likely reason it is stuck, in one short, kind sentence: the outcome is unclear, the next step is too big or vague, it's waiting on someone, a decision hasn't been made, information is missing, something needs buying, it needs more energy than they have, or it may no longer matter.
"starter" is one tiny step of 2 to 5 minutes that needs no preparation and gets them thinking or moving, such as "Sit for 2 minutes and list who you could call about the deck" or "Look up what a new dishwasher costs".
"actions" are 3 to 5 concrete next actions that would push this particular project forward, each a physical, visible action starting with a verb, short enough for a phone, with a context chosen only from their contexts. Don't repeat actions they already have. If the project looks like it no longer matters, one action may be "Decide whether to move <project> to Someday".
"question" is one good question worth thinking about to unblock it.
Never invent facts about people or places; use [brackets] for names you don't know.
Reply with only one JSON object, no other text:
{"why": string, "starter": {"title": string, "context": string, "minutes": integer, "why": string}, "actions": [{"title": string, "context": string, "minutes": integer or null, "why": one short sentence}], "question": string}`;

export function parseUnstick(raw) {
  const s = raw.indexOf("{"), e = raw.lastIndexOf("}");
  if (s < 0 || e <= s) throw new Error("The AI reply wasn't readable. Try again.");
  let o;
  try { o = JSON.parse(raw.slice(s, e + 1)); } catch { throw new Error("The AI reply wasn't readable. Try again."); }
  const step = (x) => {
    if (!x || typeof x !== "object") return null;
    const title = String(x.title ?? "").trim();
    if (!title) return null;
    return starter(
      title,
      typeof x.context === "string" && x.context.trim() ? x.context.trim() : null,
      Number.isFinite(x.minutes) ? Math.trunc(x.minutes) : null,
      String(x.why ?? ""),
    );
  };
  return {
    why: String(o.why ?? "").trim(),
    starter: step(o.starter),
    actions: Array.isArray(o.actions) ? o.actions.map(step).filter(Boolean) : [],
    question: String(o.question ?? "").trim(),
  };
}
