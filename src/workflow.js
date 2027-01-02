// Ported from Workflow.kt: the whole GTD workflow on one page, drawn like a wall poster.
// Every box is a real list in the app, shows its live count, marks "YOU ARE HERE", and opens that list on tap.
import * as M from "./model.js";
import { S } from "./store.js";
import { esc } from "./ui.js";
import { w, say } from "./words.js";

export const WORKFLOW_SVG = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" style="display:block;margin:0 auto">
  <path fill="currentColor" d="M8 2h8v6H8zM2 16h8v6H2zM14 16h8v6h-8z"/>
  <path stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" d="M12 8v4M6 12h12M6 11v5M18 11v5"/>
</svg>`;

const PHASES = [
  { name: "Capture", blurb: "Collect what has your attention", color: M.KIND_COLOR.CALENDAR },
  { name: "Clarify", blurb: "Decide what each thing means", color: M.KIND_COLOR.REVIEW },
  { name: "Organize", blurb: "Put it where it belongs", color: M.PROJECT_COLOR },
  { name: "Reflect", blurb: "Look over it all, often", color: M.KIND_COLOR.SOMEDAY },
  { name: "Engage", blurb: "Simply do", color: M.KIND_COLOR.NEXT },
];

export function workflowSpot(tab) {
  return { INBOX: "inbox", NOW: "now", PROJECTS: "projects", PEOPLE: "Waiting for" }[tab] ?? null;
}

function phaseHeader(...idxs) {
  const first = PHASES[idxs[0]];
  const nums = idxs.map((i) => `<span class="wf-num" style="--c:${PHASES[i].color}">${i + 1}</span>`).join("");
  const names = idxs.map((i) => w(PHASES[i].name).toUpperCase()).join(" & ");
  const blurbs = idxs.map((i) => PHASES[i].blurb[0].toLowerCase() + PHASES[i].blurb.slice(1)).join(", then ");
  const sentence = blurbs[0].toUpperCase() + blurbs.slice(1) + ".";
  return `<div class="wf-phead"><div class="wf-prow">${nums}<b style="color:${first.color}">${esc(names)}</b></div><small>${esc(sentence)}</small></div>`;
}

function mapTile(title, blurb, color, icon, { small = false, count = null, here = false, dashed = false, note = null, to = null } = {}) {
  const tap = to ? `data-act="wfGo" data-to="${esc(to)}"` : "";
  const cls = ["wf-tile", small ? "small" : "", here ? "here" : "", dashed ? "dashed" : "", to ? "tap" : ""].filter(Boolean).join(" ");
  return `<div class="${cls}" style="--c:${color}" ${tap}>
    ${here ? `<span class="wf-here">YOU ARE HERE</span>` : ""}
    <div class="wf-thead"><span class="wf-ic">${icon}</span><b class="wf-tt">${esc(w(title))}</b>${count != null ? `<b class="wf-cnt">${count}</b>` : ""}</div>
    <div class="wf-blurb">${esc(blurb)}</div>
    ${note ? `<div class="wf-tnote">${esc(note)}</div>` : ""}
  </div>`;
}

function decision(lead, question, color, small = false) {
  return `<div class="wf-dec ${small ? "small" : ""}" style="--c:${color}">
    ${lead ? `<small>${esc(lead)}</small>` : ""}
    <b>${esc(question)}</b>
  </div>`;
}

function arrowDown(label = null, leftCol = false) {
  return `<div class="wf-arrow ${leftCol ? "left-col" : ""}">
    <span class="wf-line"><i></i></span>${label ? `<b>${esc(label)}</b>` : ""}
  </div>`;
}

function ladderRow(lead, question, branch, rightHtml, top = true) {
  return `<div class="wf-ladder">
    <div class="wf-lcol">
      <div class="wf-spine ${top ? "on" : ""}"></div>
      ${decision(lead, question, PHASES[1].color, true)}
      <div class="wf-spine on"></div>
    </div>
    <div class="wf-branch"><b>${esc(branch)}</b><span></span></div>
    <div class="wf-rcol">${rightHtml}</div>
  </div>`;
}

function horizonsStack(clickable) {
  const c = M.PROJECT_COLOR;
  const levels = [
    ["Purpose & principles", "Why you do it all", "Yearly"],
    ["Vision", "3 to 5 years out", "Yearly"],
    ["Goals", "This year and next", "Quarterly"],
    ["Areas of focus", "Roles and standards to keep up", "Monthly"],
    ["Projects", "Outcomes within a year", "Weekly"],
    ["Next actions", "The ground floor", "Daily"],
  ];
  const tap = clickable ? `data-act="wfGo" data-to="Horizons"` : "";
  return `<div class="wf-horizons ${clickable ? "tap" : ""}" style="--c:${c}" ${tap}>
    <div class="wf-thead"><span class="wf-ic">★</span><b class="wf-tt">${w("Horizons")}</b></div>
    <div class="wf-blurb" style="margin-bottom:8px">Review from the ground up. The higher the view, the less often it needs a look.</div>
    ${levels.map(([name, what, when], i) => `<div class="wf-hlevel" style="--a:${7 + i * 5}%">
      <div><b>${esc(name)}</b><small>${esc(what)}</small></div><span>${esc(when)}</span>
    </div>`).join("")}
  </div>`;
}

function choiceFunnel() {
  const c = PHASES[4].color;
  const steps = [
    ["Context", "What can I do where I am, with what I have?", 100],
    ["Time", "What fits the time I have before my next thing?", 90],
    ["Energy", "What do I have the energy for right now?", 80],
    ["Priority", "Of what's left, what matters most?", 70],
  ];
  return `<div class="wf-funnel">` + steps.map(([name, q, wide], i) =>
    `${i > 0 ? `<div class="wf-fstem"></div>` : ""}
     <div class="wf-fstep" style="--c:${c};--a:${9 + i * 6}%;width:${wide}%"><b>${i + 1}. ${esc(w(name))}</b><small>${esc(q)}</small></div>`
  ).join("") + `</div>`;
}

export function renderWorkflowMap(d, here = null, clickable = true) {
  const C = M.KIND_COLOR;
  const count = (k) => d.items.filter((i) => i.kind === k).length;
  const go = (k) => (clickable ? k : null);

  const pills = `<div class="wf-pills">` + PHASES.map((p, i) =>
    `<span class="wf-pill" style="--c:${p.color}"><span class="wf-num small" style="--c:${p.color}">${i + 1}</span><b>${esc(w(p.name))}</b></span>`
  ).join("") + `</div>`;

  return `<div class="wf-map">
    ${pills}
    ${phaseHeader(0)}
    ${mapTile("Anything on your mind", "Ideas, to-dos, promises, emails, papers, worries. Get it out of your head.", "#5f6368", "✎", { dashed: true })}
    ${arrowDown()}
    ${mapTile("Inbox", "One place that catches it all", C.INBOX, "✉", {
      count: M.inbox(d).length + M.toReview(d).length, here: here === "inbox", to: go("inbox"),
    })}

    ${phaseHeader(1, 2)}
    ${ladderRow("What is it?", "Is it actionable?", "No",
      mapTile(say("Trash", "Delete"), "Delete it, and let it go.", C.TRASH, "🗑", { small: true }) +
      mapTile("Someday/Maybe", "Not now. Park it for later.", C.SOMEDAY, "♡", {
        small: true, count: count("SOMEDAY") + d.projects.filter((p) => p.someday && !p.done).length, to: go("Someday/Maybe"),
      }) +
      mapTile("Reference", "Worth keeping. No action.", C.REFERENCE, "ℹ", {
        small: true, count: count("REFERENCE"), to: go("Reference"),
      }), false)}
    ${arrowDown("Yes", true)}
    ${ladderRow(null, "Under 2 minutes?", "Yes",
      mapTile("Do it now", "Done, and off your mind for good. No list needed.", C.DONE, "✓", {
        small: true, to: go("Done"),
      }))}
    ${arrowDown("No", true)}
    ${ladderRow(null, "More than one step?", "Yes",
      mapTile("Projects", "Name the outcome you want. Then pick its next action.", M.PROJECT_COLOR, M.PROJECT_ICON, {
        small: true, count: M.activeProjects(d).length, here: here === "projects", to: go("projects"),
      }))}

    <div class="wf-merge">
      <svg viewBox="0 0 200 34" preserveAspectRatio="none"><path d="M48 0 V15 H152 V0 M100 15 V28" stroke="currentColor" stroke-width="2" fill="none"/><polygon points="96,27 104,27 100,34" fill="currentColor"/></svg>
      <b class="wf-mlabel">No</b>
    </div>

    ${decision("What's the next action?", "Who does it, and when?", PHASES[1].color)}

    <div class="wf-fork">
      <svg viewBox="0 0 200 36" preserveAspectRatio="none"><path d="M100 0 V14 M48 14 H152 M48 14 V29 M152 14 V29" stroke="currentColor" stroke-width="2" fill="none"/><polygon points="44,28 52,28 48,35" fill="currentColor"/><polygon points="148,28 156,28 152,35" fill="currentColor"/></svg>
      <b class="wf-fl">Someone else</b><b class="wf-fr">Me</b>
    </div>

    <div class="wf-split">
      <div class="wf-scol">
        ${mapTile("Waiting for", "Delegate it, and track that it gets done.", C.WAITING, "👤", {
          small: true, count: count("WAITING"), here: here === "Waiting for", to: go("Waiting for"),
        })}
      </div>
      <div class="wf-scol">
        ${mapTile("Next actions", say("As soon as you can, by context", "As soon as you can, by place or tool"), C.NEXT, "▶", {
          small: true, count: count("NEXT"), to: go("now"),
        })}
        ${mapTile("Calendar", "Only if it must happen on a set day", C.CALENDAR, "📅", {
          small: true, count: count("CALENDAR"), to: go("Calendar"),
        })}
      </div>
    </div>

    <div class="wf-merge">
      <svg viewBox="0 0 200 34" preserveAspectRatio="none"><path d="M48 0 V15 H152 V0 M100 15 V28" stroke="currentColor" stroke-width="2" fill="none"/><polygon points="96,27 104,27 100,34" fill="currentColor"/></svg>
    </div>

    ${phaseHeader(3)}
    ${mapTile("Weekly review", "Once a week: empty the inbox, update every list, look ahead. It's what keeps the system trusted.", PHASES[3].color, "↻", {
      to: go("Weekly review"), note: d.lastReview ? `Last done ${d.lastReview}` : "Not done yet",
    })}
    ${horizonsStack(clickable)}
    ${mapTile("Routines", "Daily, weekly and monthly checklists that keep the review easy", PHASES[3].color, "☰", {
      small: true, to: go("Routines & checklists"),
    })}

    ${arrowDown()}
    ${phaseHeader(4)}
    ${choiceFunnel()}
    ${arrowDown()}
    ${mapTile("Do next", "Your next actions, with a filter for each of these. Narrow it down, pick one and do it.", PHASES[4].color, "▶", {
      here: here === "now", to: go("now"),
    })}

    <div class="wf-cycle" style="--c:${PHASES[0].color}">
      <span>↻</span>
      <small>New things will keep showing up. Capture them, and around it goes. A clear head is the goal.</small>
    </div>
  </div>`;
}

export function workflowPage(pg) {
  return `<div class="pad">
    <h2>How it all fits together</h2>
    <p class="muted">Everything you take on follows the same path, from a thought in your head to done. Follow the arrows, or tap a box to jump to that list.</p>
    ${renderWorkflowMap(S.data, workflowSpot(pg.from), true)}
  </div>`;
}
