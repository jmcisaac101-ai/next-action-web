// Claude calls with the user's own API key, ported from Ai.kt, Assistant.kt, Unstick.kt and Sensitive.kt (v1.6.0).
// Uses native browser fetch directly to Anthropic's Messages API so no bundler or npm SDK is needed.
import { UNSTICK_SYSTEM, parseUnstick } from "./unstick.js";
import { LOG_RULES, LOG_SYSTEM, WEIGH_IN_SYSTEM } from "./logs.js";
import { gtdTerms } from "./words.js";

export const MODEL = "claude-opus-5-5";
const API_URL = "https://api.anthropic.com/v1/messages";

// ---------- hide passwords and account numbers before anything is sent ----------

const PATTERNS = [
  /\b(?:password|passwd|pwd|passcode|pin|pin code|cvv|cvc|security code)\s*(?:[:=]\s*(\S{3,})|\bis\s+((?=\S*[\d!@#$%^&*_+=?~])\S{3,}))/gi,
  /\b(?:account|acct|a\/c|routing|transit|iban|sort code|ssn|sin|social security|social insurance)\b[^\d\n]{0,20}(\d[\d -]{5,}\d)/gi,
  /\b(\d{3}-\d{2}-\d{4})\b/g,
  /\b(sk-[A-Za-z0-9_-]{16,})/g,
];
const LUHN_CANDIDATE = /(?<![\d-])(\d(?:[ -]?\d){8,18})(?![\d-])/g;

function luhn(digits) {
  let sum = 0;
  [...digits].reverse().forEach((c, i) => { let d = +c; if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; } sum += d; });
  return sum % 10 === 0;
}

function spans(text) {
  const out = [];
  for (const re of PATTERNS) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      for (let g = 1; g < m.length; g++) {
        if (m[g] != null) { const start = m.index + m[0].indexOf(m[g]); out.push([start, start + m[g].length]); break; }
      }
    }
  }
  for (const m of text.matchAll(LUHN_CANDIDATE)) {
    const digits = m[1].replace(/\D/g, "");
    if (((digits.length === 9 && m[1].length === 11) || (digits.length >= 13 && digits.length <= 19)) && luhn(digits)) {
      out.push([m.index, m.index + m[1].length]);
    }
  }
  out.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const r of out) {
    const last = merged[merged.length - 1];
    if (last && r[0] < last[1]) last[1] = Math.max(last[1], r[1]); else merged.push([...r]);
  }
  return merged;
}

export const looksSensitive = (...texts) => texts.some((t) => t && t.trim() && spans(t).length > 0);

const vault = new Map();
async function token(value) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return "[hidden-" + [...new Uint8Array(buf).slice(0, 3)].map((b) => b.toString(16).padStart(2, "0")).join("") + "]";
}
export async function mask(text) {
  const found = spans(text);
  if (!found.length) return text;
  let out = text;
  for (const [s, e] of [...found].reverse()) {
    const value = text.slice(s, e);
    const t = await token(value);
    vault.set(t, value);
    out = out.slice(0, s) + t + out.slice(e);
  }
  return out;
}
export function unmask(text) {
  if (!text.includes("[hidden-")) return text;
  let out = text;
  vault.forEach((v, t) => { out = out.split(t).join(v); });
  return out;
}

// ---------- prompts (word for word from the Android v1.6.0 app) ----------

export const CLARIFY_SYSTEM = `You help one person run David Allen's Getting Things Done. For the inbox item you are given, answer the clarify questions the way a careful GTD coach would:
What exactly is this? Is it actionable? If yes, is it more than one step (a project)? What is the very next physical, visible action? Can it be done in under 2 minutes? Is it someone else's to do? Must it happen on a specific day?
Destinations: do_now (under 2 minutes), next (a next action on a context list), waiting (delegated to someone else; follow up), calendar (only if it must happen on a specific day), someday (maybe later), reference (keep, no action), trash, project (more than one step: give the project title, what done looks like, and its first next action).
Write next actions as concrete physical actions starting with a verb, for example "Call Sam about the passport form", not "Passport".
Pick context only from the person's own contexts. Use energy "low" for actions that need very little mental energy.
If the item mixes several separate things, list each one in split_into and still classify the first.
Reply with only one JSON object, no other text, with these keys:
{"destination": string, "next_action": string, "project_title": string or null, "project_outcome": string or null, "context": string or null, "person": string or null, "date": "YYYY-MM-DD" or null, "energy": "low" or "normal" or null, "minutes": integer or null, "reason": one short sentence, "split_into": array of strings}`;

export const REVIEW_SYSTEM = `You help one person do their GTD weekly review. You get a snapshot of their system.
Write a short, warm briefing in plain text with no markdown headings: what got done this week, projects with no next action, waiting-for items that need a follow-up, next actions that look stale or vague (suggest a sharper wording), someday items worth promoting, and goals or areas with no active project.
Use short bullet lines starting with "- ". Be specific and name the items. Keep it under 250 words.`;

const PROPOSAL_FORMAT = `Reply with only one JSON object, no other text:
{"items": [{"ref": integer or null, "destination": "next" or "project" or "waiting" or "calendar" or "someday" or "reference" or "trash" or "do_now", "title": string, "project": string or null, "outcome": string or null, "context": string or null, "person": string or null, "date": "YYYY-MM-DD" or null, "energy": "low" or "normal" or null, "minutes": integer or null, "reason": one short sentence, "confidence": number from 0 to 1, "quote": the few source words it came from, or null}]}
title is the next physical action starting with a verb (for waiting: what you are waiting for; for reference or someday: a short name).
For a project, give its name in project, what done looks like in outcome, and its first next action in title. To add an action to one of my existing projects, put that project's exact name in project with destination next.
Pick context only from my contexts. Use energy "low" for actions that need very little mental energy.
confidence is how sure you are that this is a real commitment and that the destination and wording are right. Use 0.9 or more only when there is no real doubt.`;

export const EXTRACT_SYSTEM = `You help one person run David Allen's Getting Things Done. You get a brain dump, meeting notes or documents. Find every open loop that is theirs: things they need to do, decide, follow up, or are waiting on from someone else.
Skip chit-chat, things already finished, and actions that belong only to other people unless the person needs to track them (then use waiting with that person's name).
Merge duplicates. Keep the person's own words where you can. If something takes several steps, make it a project with its first next action. If a date is mentioned, keep it: calendar only when it must happen that day, otherwise put a follow-up date on waiting items.
Never invent tasks that are not in the source.
` + PROPOSAL_FORMAT;

export const SORT_SYSTEM = `You help one person run David Allen's Getting Things Done. You get their inbox items, numbered. For each one, answer the clarify questions the way a careful GTD coach would and propose where it goes. Give exactly one entry per inbox item, with ref set to its number.
If one item holds several separate things, give the first in its entry and add the others as extra entries with the same ref.
` + PROPOSAL_FORMAT;

export const START_SYSTEM = `You help one person who feels overwhelmed by their GTD lists. You get a snapshot of everything they have going on.
Write a short, calm, kind briefing in plain text, no markdown headings. Start with one sentence that puts things in proportion.
Then: what is truly time-sensitive (dates, people waiting), two or three concrete places to start today (name the actions), and what can safely wait or be let go (suggest moving to Someday).
Use short lines starting with "- ". Under 200 words. No pep-talk clichés.`;

export const SHARPEN_SYSTEM = `You help one person run David Allen's Getting Things Done. Rewrite each next action as the very next physical, visible step, starting with a verb, short and specific, for example "Taxes" becomes "Email Sam for last year's T4 slips". Keep the meaning and any names. If one is already concrete, return it unchanged.
Reply with only one JSON object: {"rewrites": [one string per action, same order]}`;

export const SPOT_SYSTEM = `You help one person run David Allen's Getting Things Done. You get tasks from their next actions list, numbered. Some are really projects: results that take more than one step.
The test is the verb. "Call", "open", "write", "buy" or "email" is something a person can get up and physically do in one go. "Renew", "plan", "organize", "sort out" or a bare noun usually hides several steps: "Renew car registration" means finding the notice, opening the website and paying. A problem with no verb, like "Garage is a mess", is a project too: name the result ("Clean out the garage") and a first step ("Carry three boxes out of the garage").
List only the ones that are clearly projects. When a task could reasonably be done in one sitting with one action, leave it out.
For each, give a short project title, what done looks like in one short phrase, and the very first physical action, starting with a verb, small enough to do in a few minutes, for example "Open the registration website". Don't invent names, places or facts.
Reply with only one JSON object: {"projects": [{"ref": number of the task, "title": string, "outcome": string, "first_step": string}]}. Use an empty list when none are.`;

export const helpSystem = (ctx) => `You are a capable personal assistant helping one person get a specific next action done. They use David Allen's Getting Things Done.
Depending on what they ask: draft the email, message or document ready to send (clear, warm, concise, in their voice, with a subject line for emails); or talk the situation through with them like a thoughtful friend, asking one good question at a time and helping them decide the next physical action.
Keep replies short enough to read on a phone. Plain text, no markdown headings. Don't invent facts about people or events; leave [brackets] for details you don't know.

` + describeCtx(ctx);

export const assistantSystem = (name, snapshot) => `Your name is ${name}. You are a personal assistant for one person who runs their life with David Allen's Getting Things Done, inside their GTD app.
You can answer questions about their lists and calendar (for example "what are my appointments today?", "what's waiting on Sam?", "what should I do next?"), give short advice, and reorganize their lists when they ask.
Your reply may be read aloud, so keep it short and natural: one to four sentences, no markdown, no lists unless they ask for one. Only use facts from the snapshot; if something isn't there, say so.
When they ask you to change things (move, reassign, rename, mark done, add, change context or project or date), propose the changes; the app shows them for confirmation before anything happens, so say "I can do that" rather than claiming it's done.
You can create new items directly on any list: Inbox, Next actions, Waiting for, Calendar, Someday/Maybe and Reference, and you can start new projects (active or Someday/Maybe). Put each new item straight where they asked; never put it somewhere else and offer to move it afterwards.
When they ask how to get a stuck project moving, suggest one tiny next action of a couple of minutes (like listing who they could call, or what they need to buy) and one or two concrete next actions for that kind of project, and offer to add them.
For something to keep rather than do (a joke, a quote, a recipe, a gate code, an idea to remember), use kind "reference" with a short title and the full text in notes.
Reply with only one JSON object:
{"reply": what you say, "summary": one line describing the proposed changes or "", "changes": [ ... ], "map": optional, see below}
Each change is one of:
{"op":"set_person","items":[numbers],"value":"new person"}
{"op":"set_context","items":[numbers],"value":"context"}
{"op":"set_project","items":[numbers],"value":"project title (new or existing)"}
{"op":"set_kind","items":[numbers],"value":"next" or "waiting" or "calendar" or "someday" or "reference" or "done" or "trash"}
{"op":"set_date","items":[numbers],"value":"YYYY-MM-DD" or ""}
{"op":"rename","items":[one number],"value":"new title"}
{"op":"complete","items":[numbers]}
{"op":"set_notes","items":[one number],"value":"the item's notes"}
{"op":"log_weight","date":"YYYY-MM-DD","value":number,"unit":"lb" or "kg","goal":"the goal from their list it serves, copied exactly" or null} to keep or correct their own body weight for a day; it goes in their Weight log, newest day first. Never use add or set_notes for that.
Whenever they tell you what they weigh, in any wording and even in passing ("scale says 184 this morning", "down to one eighty four"), send log_weight without being asked. Without a day it's today; without a unit, use the one in their Weight log, or lb. A target, or an amount lost or gained, isn't a weigh-in. The app keeps log_weight straight away, with no confirmation, so say it's logged.
{"op":"log","date":"YYYY-MM-DD","value":number or null,"unit":"...","text":"...","log":"...","adds":true or false,"for":"goal or project" or null,"others":["..."],"sure":true or false} to keep any other progress they mention, in any wording, in a dated log under the goal or project it's for.
${LOG_RULES}
When sure is true the app keeps it straight away, so say it's logged. When it's false, ask which goal or project it's for, or what you weren't sure of, in one short question; the app shows your best guess to confirm. Never use add or set_notes for progress like this.
{"op":"unlog","log":"exact log name","date":"YYYY-MM-DD","value":number or null,"unit":"...","text":"..."} to take out one wrong entry, copied as it's written in the log. To correct an entry, send unlog for the old one and log for the new one.
{"op":"add","title":"...","kind":"next" or "waiting" or "calendar" or "someday" or "reference" or "inbox","notes":"longer text" or null,"context":... or null,"person":... or null,"project":... or null,"date":... or null}
{"op":"add_project","title":"...","outcome":"what done looks like" or null,"horizon":"area of focus or goal it serves" or null,"someday":true or false}
To start a project with its first action, send add_project and then an add with that project's title.
You can also draw a mind map, which the app opens on screen (zoomable, tap to open any item, shareable as a picture). When they ask for a mind map, a map, a diagram or a big-picture view, add "map" to your JSON object:
{"scope":"everything"} for all their areas, projects and actions;
{"scope":"project","name":"exact project title"} for one project;
{"scope":"area","name":"exact area of focus or goal"} for an area or goal and the projects that serve it;
{"scope":"person","name":"exact person"} for everything with one person;
{"scope":"topic","title":"short title","projects":["exact project titles"],"items":[numbers]} for a theme that crosses lists, like "the car" or "the move": pick every project and item that belongs.
With a map, keep your reply to one short sentence saying what it shows (for example "Here's your map of the car: two projects and five actions."), and use an empty changes list unless they also asked for changes.
Use the item numbers from the snapshot. Use an empty changes list for questions.

${appWords()}Their system right now:
` + snapshot;

/** Tells the assistant what the lists are called on screen, so its answers use the same words as the app. */
const appWords = () => (gtdTerms() ? "" : "The app shows plain names for some of these. Say these when you talk, never the GTD term, and understand either: " +
  "Waiting on someone (Waiting for), Later (Someday/Maybe), Things to keep (Reference), Big picture (Horizons), " +
  "place or tool (context), Talk to (the Agendas context), sort (clarify). In changes, still use the kinds and context names given above.\n");

export function describeCtx(c) {
  const L = [`Today is ${c.today}.`];
  if (c.myName.trim()) L.push(`My name is ${c.myName}.`);
  L.push(`My contexts: ${c.contexts.join(", ")}.`);
  if (c.projects.length) L.push(`My active projects: ${c.projects.join("; ")}.`);
  if (c.people.length) L.push(`People I track: ${c.people.join(", ")}.`);
  if (c.lessons.length) {
    L.push("Corrections I made to your earlier suggestions. Follow these habits:");
    c.lessons.slice(-20).forEach((l) => L.push(`- ${l}`));
  }
  return L.join("\n") + "\n";
}

// ---------- calls ----------

export class AiError extends Error {}

const DESTS = ["next", "project", "waiting", "calendar", "someday", "reference", "trash", "do_now"];
const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const s0 = (v) => (typeof v === "string" && v.trim() ? v : null);

function jsonObject(raw) {
  const s = raw.indexOf("{"), e = raw.lastIndexOf("}");
  if (s < 0 || e <= s) throw new AiError("The AI reply wasn't readable. Try again.");
  try { return JSON.parse(raw.slice(s, e + 1)); } catch { throw new AiError("The AI reply wasn't readable. Try again."); }
}

export function parseProposals(raw) {
  const arr = jsonObject(raw).items;
  if (!Array.isArray(arr)) return [];
  return arr.filter((o) => o && typeof o === "object").map((o) => {
    const title = String(o.title ?? "").trim();
    if (!title) return null;
    const d = String(o.destination ?? "next").toLowerCase();
    return {
      ref: Number.isInteger(o.ref) ? o.ref : null, destination: DESTS.includes(d) ? d : "next", title,
      project: s0(o.project), outcome: s0(o.outcome), context: s0(o.context), person: s0(o.person), date: isDate(o.date) ? o.date : null,
      energy: s0(o.energy), minutes: Number.isFinite(o.minutes) ? Math.trunc(o.minutes) : null, reason: String(o.reason ?? ""),
      confidence: Math.min(1, Math.max(0, Number.isFinite(o.confidence) ? o.confidence : 0.5)), quote: s0(o.quote),
    };
  }).filter(Boolean);
}

/** The projects inside a list of tasks: [{ ref, title, outcome, step }]. */
export function parseHiddenProjects(raw) {
  const arr = jsonObject(raw).projects;
  if (!Array.isArray(arr)) throw new AiError("The AI reply wasn't readable. Try again.");
  return arr.map((o) => ({ ref: Number(o?.ref), title: s0(o?.title), outcome: s0(o?.outcome) ?? "", step: s0(o?.first_step) })).filter((o) => o.title && o.step);
}

export function parseSuggestion(raw) {
  const o = jsonObject(raw);
  return {
    destination: String(o.destination ?? "next").toLowerCase(), nextAction: String(o.next_action ?? ""),
    projectTitle: s0(o.project_title), projectOutcome: s0(o.project_outcome), context: s0(o.context), person: s0(o.person),
    date: isDate(o.date) ? o.date : null, energy: s0(o.energy), minutes: Number.isFinite(o.minutes) ? Math.trunc(o.minutes) : null,
    reason: String(o.reason ?? ""), splitInto: Array.isArray(o.split_into) ? o.split_into.map(String).filter((x) => x.trim()) : [],
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Ai {
  constructor(apiKey, onUsage = () => {}) {
    this.apiKey = apiKey;
    this.onUsage = onUsage;
  }

  async cachedSystem(system) {
    return [{ type: "text", text: await mask(system), cache_control: { type: "ephemeral" } }];
  }

  async postOnce(body, useFallbackBeta = true) {
    const headers = {
      "content-type": "application/json",
      "x-api-key": this.apiKey,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    };
    const payload = useFallbackBeta ? { model: MODEL, fallbacks: "default", ...body } : { model: MODEL, ...body };
    if (useFallbackBeta) headers["anthropic-beta"] = "server-side-fallback-2026-07-01";
    return fetch(API_URL, { method: "POST", headers, body: JSON.stringify(payload) });
  }

  async send(feature, params) {
    let resp = null;
    let useBeta = true;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        resp = await this.postOnce(params, useBeta);
      } catch {
        if (attempt < 2) { await sleep(700 * (attempt + 1)); continue; }
        throw new AiError("Couldn't reach the AI service. Check your connection.");
      }
      if (resp.ok) break;
      if (resp.status === 400 && useBeta) {
        const errText = await resp.clone().text().catch(() => "");
        if (/fallback|beta/i.test(errText)) { useBeta = false; continue; }
      }
      if ([429, 500, 502, 503, 529].includes(resp.status) && attempt < 2) {
        await sleep(900 * (attempt + 1));
        continue;
      }
      break;
    }

    if (!resp.ok) {
      let msg = "";
      try { const j = await resp.json(); msg = j?.error?.message || ""; } catch {}
      if (resp.status === 401) throw new AiError("The API key was rejected. Check it in More > Settings.");
      if (resp.status === 403) throw new AiError("This API key isn't allowed to do that. Check it in More > Settings.");
      if (resp.status === 429) throw new AiError("Too many requests right now. Try again in a minute.");
      if (resp.status === 413) throw new AiError("That's too big to send in one go. Try fewer or smaller files.");
      if (resp.status === 400 && /credit/i.test(msg)) throw new AiError("Your Anthropic account is out of credit. Add some at console.anthropic.com.");
      throw new AiError(`The AI service returned an error (${resp.status}).`);
    }

    const r = await resp.json();
    try {
      const u = r.usage ?? {};
      this.onUsage(feature, u.input_tokens ?? 0, u.output_tokens ?? 0, u.cache_read_input_tokens ?? 0, u.cache_creation_input_tokens ?? 0);
    } catch {}
    if (r.stop_reason === "refusal") throw new AiError("The AI declined this one. Do it by hand.");
    return r;
  }

  async ask(feature, system, content, effort, maxTokens = 4000) {
    const blocks = typeof content === "string" ? [await this.textBlock(content)] : content;
    const r = await this.send(feature, {
      max_tokens: maxTokens, system: await this.cachedSystem(system), output_config: { effort },
      messages: [{ role: "user", content: blocks }],
    });
    const text = unmask((r.content ?? []).filter((b) => b.type === "text").map((b) => b.text).join("\n"));
    if (r.stop_reason === "max_tokens" && !text.includes("}")) throw new AiError("That was too long for one go. Try a smaller piece.");
    return text;
  }

  async textBlock(t, hide = true) { return { type: "text", text: hide ? await mask(t) : t }; }

  async fileBlocks(files, hide = true) {
    const out = [];
    for (const f of files) {
      if (f.text != null) out.push(await this.textBlock(`Document "${f.name}":\n${f.text}`, hide));
      else if (f.mime === "application/pdf") out.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: f.base64 }, title: f.name });
      else if (f.mime.startsWith("image/")) out.push({ type: "image", source: { type: "base64", media_type: f.mime, data: f.base64 } });
    }
    return out;
  }

  async clarify(text, ctx) {
    return parseSuggestion(await this.ask("Clarify", CLARIFY_SYSTEM + "\n\n" + describeCtx(ctx), `Inbox item:\n${text}`, "low"));
  }

  async reviewSummary(snapshot) { return (await this.ask("Weekly review", REVIEW_SYSTEM, snapshot, "medium")).trim(); }

  async whereToStart(snapshot) { return (await this.ask("Where do I start", START_SYSTEM, snapshot, "medium")).trim(); }

  async unstick(projectBrief, ctx) {
    try {
      return parseUnstick(await this.ask("Get unstuck", UNSTICK_SYSTEM + "\n\n" + describeCtx(ctx), projectBrief, "medium", 4000));
    } catch (e) {
      throw e instanceof AiError ? e : new AiError(e.message || "The AI reply wasn't readable. Try again.");
    }
  }

  async extract(what, text, files, ctx) {
    const content = await this.fileBlocks(files);
    const L = [`Source: ${what}.`];
    if (text && text.trim()) { L.push(""); L.push(text); }
    if (files.length) L.push(`Read the attached ${files.length === 1 ? "file" : `${files.length} files`} for actions.`);
    content.push(await this.textBlock(L.join("\n") + "\n"));
    return parseProposals(await this.ask("Find actions", EXTRACT_SYSTEM + "\n\n" + describeCtx(ctx), content, "medium", 16000));
  }

  async sortInbox(items, ctx) {
    const user = "Inbox items:\n" + items.map((t, i) => `[${i + 1}] ${t.slice(0, 1500)}`).join("\n");
    return parseProposals(await this.ask("Sort inbox", SORT_SYSTEM + "\n\n" + describeCtx(ctx), user, "low", 8000));
  }

  async sharpen(actions, ctx) {
    const user = "Next actions to sharpen:\n" + actions.map((t, i) => `[${i + 1}] ${t}`).join("\n");
    const o = jsonObject(await this.ask("Sharpen actions", SHARPEN_SYSTEM + "\n\n" + describeCtx(ctx), user, "low"));
    if (!Array.isArray(o.rewrites)) throw new AiError("The AI reply wasn't readable. Try again.");
    return actions.map((a, i) => (typeof o.rewrites[i] === "string" && o.rewrites[i].trim() ? o.rewrites[i] : a));
  }

  /** What the note says about their weight, as JSON. */
  readWeighIn(brief) { return this.ask("Weigh-in", WEIGH_IN_SYSTEM, brief, "low"); }

  /** What the note says about progress on a goal or project, as JSON. */
  readLogEntry(brief) { return this.ask("Log entry", LOG_SYSTEM, brief, "low"); }

  async spotProjects(actions, ctx) {
    const user = "Next actions:\n" + actions.map((t, i) => `[${i + 1}] ${t}`).join("\n");
    return parseHiddenProjects(await this.ask("Spot projects", SPOT_SYSTEM + "\n\n" + describeCtx(ctx), user, "low", 8000));
  }

  /** Asks the named assistant. recent holds the last few exchanges as [question, answer]. */
  async assistant(name, snapshot, recent, question) {
    const L = [];
    if (recent.length) {
      L.push("Earlier in this conversation:");
      recent.slice(-6).forEach(([q, a]) => { L.push(`Me: ${q}`); L.push(`You: ${a}`); });
      L.push("");
    }
    L.push(`Me: ${question}`);
    return this.ask("Assistant", assistantSystem(name, snapshot), L.join("\n"), "low", 16000);
  }

  async chat(system, history, userText) {
    const masked = await mask(userText);
    const user = { role: "user", content: [{ type: "text", text: masked, cache_control: { type: "ephemeral" } }] };
    const r = await this.send("Help me do this", {
      max_tokens: 8000, system: await this.cachedSystem(system), output_config: { effort: "medium" }, messages: [...history, user],
    });
    const text = unmask((r.content ?? []).filter((b) => b.type === "text").map((b) => b.text).join("\n").trim());
    return [text, [...history, { role: "user", content: masked }, { role: "assistant", content: r.content }]];
  }
}
