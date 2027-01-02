// Ported from MindMap.kt: interactive zoomable mind map on an HTML5 canvas.
// Supports Everything, Project, Horizon (Area/Goal), Person, and Topic maps, branch folding, and PNG image export/share.
import * as M from "./model.js";
import { w, say, contextTag } from "./words.js";
import { S } from "./store.js";
import * as R from "./store.js";
import { cur, open, btn, render } from "./ui.js";
import { saveOrShareBlob } from "./device.js";

const OPEN_KINDS = ["NEXT", "WAITING", "CALENDAR", "REFERENCE", "SOMEDAY"];
const AREA_COLOR = "#00695C";
const GOAL_COLOR = "#AD1457";
const STALLED_COLOR = "#D32F2F";
const PEOPLE_COLOR = "#EF6C00";
const EVERYTHING_COLOR = "#1F4E79";
const BRANCH_COLORS = ["#1E88E5", "#43A047", "#F4511E", "#8E24AA", "#00ACC1", "#F9A825", "#6D4C41", "#D81B60"];

function makeNode(id, label, color, { note = null, itemId = null, projectId = null, children = [], folded = false } = {}) {
  const node = { id, label, color, note, itemId, projectId, children, folded };
  node.count = () => 1 + node.children.reduce((a, c) => a + c.count(), 0);
  return node;
}

function shortDate(iso) {
  try {
    const d = M.parseDate(iso);
    return d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  } catch { return iso; }
}

function groupLabel(k) {
  return M.listName(k);
}

function itemNode(d, i, showProject = false) {
  const parts = [];
  if (i.kind === "NEXT") {
    const sub = [i.context ? contextTag(i.context) : null, M.isToday(i) ? "Today" : null].filter(Boolean).join(" · ");
    if (sub) parts.push(sub);
  } else if (i.kind === "WAITING") {
    parts.push("Waiting" + (i.person ? ` on ${i.person}` : ""));
  } else if (i.kind === "CALENDAR") {
    parts.push("Calendar" + (i.date ? ` · ${shortDate(i.date)}` : ""));
  } else {
    parts.push(M.kindLabel(i.kind));
  }
  if (i.person && i.kind !== "WAITING") parts.push(`with ${i.person}`);
  if (showProject) {
    const p = M.projectFor(d, i);
    if (p) parts.push(p.title);
  }
  return makeNode(`i:${i.id}`, i.title, M.KIND_COLOR[i.kind], { note: parts.join(" · ") || null, itemId: i.id });
}

function openItemsOf(d, p) {
  return d.items
    .filter((i) => i.projectId === p.id && OPEN_KINDS.includes(i.kind))
    .sort((a, b) => (OPEN_KINDS.indexOf(a.kind) - OPEN_KINDS.indexOf(b.kind)) ||
      (a.date ?? "").localeCompare(b.date ?? "") ||
      a.title.toLowerCase().localeCompare(b.title.toLowerCase()));
}

function projectNode(d, p, grouped = false, folded = false) {
  const openList = openItemsOf(d, p);
  const stalled = !p.done && !p.someday && !openList.some((i) => ["NEXT", "WAITING", "CALENDAR"].includes(i.kind));
  const note = p.someday ? w("Someday/Maybe project") : stalled ? "No next action" : null;
  let children;
  if (!grouped) {
    children = openList.map((i) => itemNode(d, i));
  } else {
    children = OPEN_KINDS.map((k) => {
      const list = openList.filter((i) => i.kind === k).map((i) => itemNode(d, i));
      if (k === "REFERENCE" && p.docs?.length) {
        p.docs.forEach((doc) => list.push(makeNode(`d:${doc.id || doc.name}`, doc.name, M.KIND_COLOR.REFERENCE, { note: "File", projectId: p.id })));
      }
      return list.length ? makeNode(`g:${p.id}:${k}`, groupLabel(k), M.KIND_COLOR[k], { children: list }) : null;
    }).filter(Boolean);
  }
  return makeNode(`p:${p.id}`, p.title, stalled ? STALLED_COLOR : M.PROJECT_COLOR, { note, projectId: p.id, children, folded });
}

function everythingMap(d) {
  const branches = [];
  const placed = new Set();
  const horizons = [...d.horizons.goals.map((g) => [g, true]), ...d.horizons.areas.map((a) => [a, false])];
  for (const [name, isGoal] of horizons) {
    const ps = M.activeProjects(d).filter((p) => p.horizon?.toLowerCase() === name.toLowerCase() && !placed.has(p.id));
    ps.forEach((p) => placed.add(p.id));
    branches.push(makeNode(`h:${name}`, name, isGoal ? GOAL_COLOR : AREA_COLOR, {
      note: (isGoal ? "Goal" : "Area") + (ps.length === 0 ? " · no active projects" : ""),
      children: ps.map((p) => projectNode(d, p)),
    }));
  }
  const other = M.activeProjects(d).filter((p) => !placed.has(p.id));
  if (other.length) {
    branches.push(makeNode("g:projects", placed.size === 0 ? "Projects" : "Other projects", M.PROJECT_COLOR, {
      children: other.map((p) => projectNode(d, p)),
    }));
  }
  const openProjectIds = new Set(d.projects.filter((p) => !p.done).map((p) => p.id));
  const loose = (k) => d.items.filter((i) => i.kind === k && !openProjectIds.has(i.projectId));

  const single = loose("NEXT");
  if (single.length) {
    const byCtx = new Map();
    single.forEach((i) => { const c = i.context ?? "No context"; if (!byCtx.has(c)) byCtx.set(c, []); byCtx.get(c).push(i); });
    const ctxChildren = [...byCtx.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([c, list]) =>
      makeNode(`g:ctx:${c}`, c === "No context" ? w(c) : contextTag(c), M.KIND_COLOR.NEXT, { children: list.map((i) => itemNode(d, i)) })
    );
    branches.push(makeNode("g:single", "Single actions", M.KIND_COLOR.NEXT, { children: ctxChildren }));
  }

  const waiting = loose("WAITING");
  if (waiting.length) {
    const byWho = new Map();
    waiting.forEach((i) => { const who = i.person ?? "Someone"; if (!byWho.has(who)) byWho.set(who, []); byWho.get(who).push(i); });
    const whoChildren = [...byWho.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([who, list]) =>
      makeNode(`g:who:${who}`, who, M.KIND_COLOR.WAITING, { children: list.map((i) => itemNode(d, i)) })
    );
    branches.push(makeNode("g:waiting", M.listName("WAITING"), M.KIND_COLOR.WAITING, { children: whoChildren }));
  }

  const cal = loose("CALENDAR").sort((a, b) => (a.date ?? "9").localeCompare(b.date ?? "9"));
  if (cal.length) branches.push(makeNode("g:calendar", "Calendar", M.KIND_COLOR.CALENDAR, { children: cal.map((i) => itemNode(d, i)) }));

  const laterProjects = d.projects.filter((p) => !p.done && p.someday);
  const laterItems = loose("SOMEDAY");
  if (laterProjects.length || laterItems.length) {
    branches.push(makeNode("g:someday", M.listName("SOMEDAY"), M.KIND_COLOR.SOMEDAY, {
      children: [...laterProjects.map((p) => projectNode(d, p)), ...laterItems.map((i) => itemNode(d, i))],
      folded: true,
    }));
  }

  const inb = M.inbox(d);
  if (inb.length) {
    branches.push(makeNode("g:inbox", "Inbox", M.KIND_COLOR.INBOX, {
      note: `${inb.length} to ${w("clarify")}`,
      children: inb.map((i) => itemNode(d, i)),
      folded: true,
    }));
  }

  const purposeLine = d.horizons.purpose.split("\n")[0]?.slice(0, 90)?.trim() || null;
  return makeNode("all", "Everything", EVERYTHING_COLOR, { note: purposeLine, children: branches });
}

export function buildMindMap(d, scope) {
  if (!scope || scope.kind === "everything") return everythingMap(d);
  if (scope.kind === "project") {
    const p = d.projects.find((x) => x.id === scope.projectId);
    if (!p) return null;
    const node = projectNode(d, p, true);
    const extra = p.horizon ? [makeNode("g:serves", p.horizon, AREA_COLOR, {
      note: "Serves this " + (d.horizons.goals.includes(p.horizon) ? "goal" : "area"),
    })] : [];
    return makeNode(node.id, p.title, M.PROJECT_COLOR, {
      note: p.outcome.trim() ? `Done = ${p.outcome}` : node.note,
      projectId: p.id,
      children: [...node.children, ...extra],
    });
  }
  if (scope.kind === "horizon") {
    const all = [...d.horizons.goals, ...d.horizons.areas];
    const name = all.find((x) => x.toLowerCase() === scope.name.toLowerCase()) ?? scope.name;
    const isGoal = d.horizons.goals.includes(name);
    const active = M.activeProjects(d).filter((p) => p.horizon?.toLowerCase() === name.toLowerCase());
    const later = d.projects.filter((p) => !p.done && p.someday && p.horizon?.toLowerCase() === name.toLowerCase());
    const children = [...active.map((p) => projectNode(d, p))];
    if (later.length) children.push(makeNode("g:later", M.listName("SOMEDAY"), M.KIND_COLOR.SOMEDAY, { children: later.map((p) => projectNode(d, p)) }));
    return makeNode(`h:${name}`, name, isGoal ? GOAL_COLOR : AREA_COLOR, { note: isGoal ? "Goal" : "Area of focus", children });
  }
  if (scope.kind === "person") {
    const mine = d.items.filter((i) => i.person?.toLowerCase() === scope.name.toLowerCase() && OPEN_KINDS.includes(i.kind));
    const who = mine[0]?.person ?? scope.name;
    const groups = [
      ["Waiting on them", mine.filter((i) => i.kind === "WAITING")],
      ["To talk about or do with them", mine.filter((i) => i.kind === "NEXT" || i.kind === "CALENDAR")],
      [say("Someday and reference", "Later, and things to keep"), mine.filter((i) => i.kind === "SOMEDAY" || i.kind === "REFERENCE")],
    ].filter(([, l]) => l.length);
    return makeNode("person", who, PEOPLE_COLOR, {
      note: `${mine.length} open item${mine.length === 1 ? "" : "s"}`,
      children: groups.map(([label, list]) =>
        makeNode(`g:${label}`, label, M.KIND_COLOR[list[0].kind], { children: list.map((i) => itemNode(d, i, true)) })
      ),
    });
  }
  if (scope.kind === "topic") {
    const ps = (scope.projectIds ?? []).map((id) => d.projects.find((p) => p.id === id)).filter(Boolean);
    const inProjects = new Set(ps.map((p) => p.id));
    const loose = (scope.itemIds ?? []).map((id) => d.items.find((i) => i.id === id))
      .filter((i) => i && !inProjects.has(i.projectId) && i.kind !== "TRASH" && i.kind !== "DONE");
    const byProject = new Map();
    const byKind = new Map();
    loose.forEach((i) => {
      const p = M.projectFor(d, i);
      if (p) { if (!byProject.has(p.id)) byProject.set(p.id, [p, []]); byProject.get(p.id)[1].push(i); }
      else { if (!byKind.has(i.kind)) byKind.set(i.kind, []); byKind.get(i.kind).push(i); }
    });
    const children = [
      ...ps.map((p) => projectNode(d, p)),
      ...[...byProject.values()].map(([p, list]) => makeNode(`p:${p.id}`, p.title, M.PROJECT_COLOR, { projectId: p.id, children: list.map((i) => itemNode(d, i)) })),
      ...[...byKind.entries()].map(([k, list]) => makeNode(`g:${k}`, groupLabel(k), M.KIND_COLOR[k], { children: list.map((i) => itemNode(d, i)) })),
    ];
    return makeNode("topic", scope.title || "Mind map", M.ASK_COLOR, { children });
  }
  return everythingMap(d);
}

export function mindMapTitle(d, scope) {
  let t = "Mind map";
  if (scope?.kind === "project") t = d.projects.find((p) => p.id === scope.projectId)?.title ?? "Mind map";
  else if (scope?.kind === "horizon" || scope?.kind === "person") t = scope.name;
  else if (scope?.kind === "topic") t = scope.title;
  return t === "Mind map" ? t : `Map: ${t}`;
}

function defaultFolds(root) {
  const out = new Set();
  const big = root.count() > 70;
  const walk = (n, depth) => {
    if (n.children.length && (n.folded || (big && depth >= 2))) out.add(n.id);
    n.children.forEach((c) => walk(c, depth + 1));
  };
  walk(root, 0);
  return out;
}

function allBranches(root) {
  const out = new Set();
  const walk = (n) => { if (n.children.length) out.add(n.id); n.children.forEach(walk); };
  walk(root);
  out.delete(root.id);
  return out;
}

// ---------- layout & canvas drawing ----------

const FONT_FAMILY = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif';

function wrapLines(ctx, text, maxWidth, maxLines) {
  const words = String(text ?? "").split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let curLine = words[0];
  for (let i = 1; i < words.length; i++) {
    const test = curLine + " " + words[i];
    if (ctx.measureText(test).width <= maxWidth) curLine = test;
    else {
      lines.push(curLine);
      curLine = words[i];
      if (lines.length === maxLines - 1) {
        const rest = [curLine, ...words.slice(i + 1)].join(" ");
        curLine = ellipsize(ctx, rest, maxWidth);
        break;
      }
    }
  }
  if (lines.length < maxLines) lines.push(ellipsize(ctx, curLine, maxWidth));
  return lines;
}

function ellipsize(ctx, s, maxWidth) {
  if (ctx.measureText(s).width <= maxWidth) return s;
  let out = s;
  while (out.length > 1 && ctx.measureText(out + "…").width > maxWidth) out = out.slice(0, -1);
  return out.trimEnd() + "…";
}

function mixHex(surfaceHex, nodeHex, t) {
  const parse = (h) => {
    const c = h.replace("#", "");
    return [parseInt(c.slice(0, 2), 16), parseInt(c.slice(2, 4), 16), parseInt(c.slice(4, 6), 16)];
  };
  const [r1, g1, b1] = parse(surfaceHex), [r2, g2, b2] = parse(nodeHex);
  const m = (a, b) => Math.round(a + (b - a) * t);
  return `rgb(${m(r1, r2)}, ${m(g1, g2)}, ${m(b1, b2)})`;
}

function hexAlpha(hex, a) {
  const c = hex.replace("#", "");
  const r = parseInt(c.slice(0, 2), 16), g = parseInt(c.slice(2, 4), 16), b = parseInt(c.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

function layoutMap(root, folded, ctx) {
  const padH = 10, padV = 6, hGap = 42;
  const sizes = new Map();

  const fontFor = (depth) => (depth === 0 ? `700 18px ${FONT_FAMILY}` : depth === 1 ? `600 15px ${FONT_FAMILY}` : `400 13px ${FONT_FAMILY}`);
  const lineHFor = (depth) => (depth === 0 ? 22 : depth === 1 ? 19 : 17);
  const noteFont = `400 11px ${FONT_FAMILY}`;
  const noteLineH = 14;

  const measure = (n, depth) => {
    if (sizes.has(n.id)) return sizes.get(n.id);
    const maxW = depth === 0 ? 230 : 180;
    ctx.font = fontFor(depth);
    const lines = wrapLines(ctx, n.label, maxW, 3);
    const tw = Math.max(20, ...lines.map((l) => ctx.measureText(l).width));
    const th = lines.length * lineHFor(depth);
    let noteLines = [], nw = 0, nh = 0;
    if (n.note) {
      ctx.font = noteFont;
      noteLines = wrapLines(ctx, n.note, maxW, 2);
      nw = Math.max(0, ...noteLines.map((l) => ctx.measureText(l).width));
      nh = noteLines.length * noteLineH;
    }
    const w = Math.ceil(Math.max(tw, nw) + 2 * padH);
    const h = Math.ceil(th + (nh ? nh + 2 : 0) + 2 * padV);
    const m = { lines, noteLines, th, nh, w, h, lineH: lineHFor(depth) };
    sizes.set(n.id, m);
    return m;
  };

  const kids = (n) => (folded.has(n.id) ? [] : n.children);
  const gap = (depth) => (depth <= 1 ? 16 : 8);
  const heights = new Map();
  const subtree = (n, depth) => {
    if (heights.has(n.id)) return heights.get(n.id);
    const k = kids(n);
    const sum = k.reduce((a, c) => a + subtree(c, depth + 1), 0) + gap(depth + 1) * Math.max(0, k.length - 1);
    const res = Math.max(measure(n, depth).h, sum);
    heights.set(n.id, res);
    return res;
  };

  const nodes = [];
  const place = (n, edgeX, centerY, depth, right, parent, branch, children) => {
    const m = measure(n, depth);
    const left = depth === 0 ? -m.w / 2 : right ? edgeX : edgeX - m.w;
    const rect = { left, top: centerY - m.h / 2, right: left + m.w, bottom: centerY + m.h / 2, width: m.w, height: m.h, cx: left + m.w / 2, cy: centerY };
    const hidden = folded.has(n.id) ? n.count() - 1 : 0;
    const knobText = depth === 0 || !n.children.length ? null : (hidden > 0 ? `+${hidden}` : "−");
    const me = { node: n, rect, depth, right, parent, branch, m, knobText, knobGap: 13 };
    nodes.push(me);
    if (depth === 0) return;
    const total = children.reduce((a, c) => a + subtree(c, depth + 1), 0) + gap(depth + 1) * Math.max(0, children.length - 1);
    let y = centerY - total / 2;
    const nx = right ? rect.right + hGap : rect.left - hGap;
    for (const k of children) {
      const sh = subtree(k, depth + 1);
      place(k, nx, y + sh / 2, depth + 1, right, me, branch, kids(k));
      y += sh + gap(depth + 1);
    }
  };

  place(root, 0, 0, 0, true, null, root.color, []);
  const centre = nodes[0];
  const top = kids(root);
  const total = top.reduce((a, k) => a + subtree(k, 1), 0);
  const rightSide = [], leftSide = [];
  let rh = 0;
  for (const k of top) {
    if (!rightSide.length || rh + subtree(k, 1) / 2 <= total / 2) { rightSide.push(k); rh += subtree(k, 1); }
    else leftSide.push(k);
  }
  for (const [side, right] of [[rightSide, true], [[...leftSide].reverse(), false]]) {
    const h = side.reduce((a, k) => a + subtree(k, 1), 0) + gap(1) * Math.max(0, side.length - 1);
    let y = -h / 2;
    for (const k of side) {
      const sh = subtree(k, 1);
      const color = BRANCH_COLORS[top.indexOf(k) % BRANCH_COLORS.length];
      place(k, right ? centre.rect.right + hGap : centre.rect.left - hGap, y + sh / 2, 1, right, centre, color, kids(k));
      y += sh + gap(1);
    }
  }

  let b = { ...centre.rect };
  for (const p of nodes) {
    b = {
      left: Math.min(b.left, p.rect.left - 22),
      top: Math.min(b.top, p.rect.top - 8),
      right: Math.max(b.right, p.rect.right + 22),
      bottom: Math.max(b.bottom, p.rect.bottom + 8),
    };
  }
  b.width = b.right - b.left;
  b.height = b.bottom - b.top;
  b.cx = (b.left + b.right) / 2;
  b.cy = (b.top + b.bottom) / 2;
  return { nodes, bounds: b, fontFor, noteFont };
}

function knobCenter(p) {
  return { x: p.right ? p.rect.right + p.knobGap : p.rect.left - p.knobGap, y: p.rect.cy };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h);
}

function drawMap(ctx, layout, palette) {
  for (const p of layout.nodes) {
    const par = p.parent;
    if (!par) continue;
    const start = par.depth === 0 ? { x: p.right ? par.rect.right - 6 : par.rect.left + 6, y: par.rect.cy } : knobCenter(par);
    const end = { x: p.right ? p.rect.left : p.rect.right, y: p.rect.cy };
    const mid = (start.x + end.x) / 2;
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.bezierCurveTo(mid, start.y, mid, end.y, end.x, end.y);
    ctx.strokeStyle = hexAlpha(p.branch, 0.78);
    ctx.lineWidth = p.depth === 1 ? 3.5 : 2;
    ctx.stroke();
  }

  ctx.textBaseline = "top";
  for (const p of layout.nodes) {
    const r = p.rect;
    let textColor, noteColor;
    if (p.depth === 0) {
      roundRect(ctx, r.left, r.top, r.width, r.height, 14);
      ctx.fillStyle = p.node.color;
      ctx.fill();
      textColor = "#ffffff";
      noteColor = "rgba(255,255,255,0.86)";
    } else {
      roundRect(ctx, r.left, r.top, r.width, r.height, 10);
      ctx.fillStyle = mixHex(palette.surface, p.node.color, p.depth === 1 ? 0.22 : 0.12);
      ctx.fill();
      ctx.strokeStyle = p.node.color;
      ctx.lineWidth = p.depth === 1 ? 2 : 1.25;
      ctx.stroke();
      textColor = palette.text;
      noteColor = palette.subtle;
    }

    ctx.font = layout.fontFor(p.depth);
    ctx.fillStyle = textColor;
    p.m.lines.forEach((line, idx) => {
      ctx.fillText(line, r.left + 10, r.top + 6 + idx * p.m.lineH);
    });

    if (p.m.noteLines.length) {
      ctx.font = layout.noteFont;
      ctx.fillStyle = noteColor;
      const baseY = r.top + 6 + p.m.th + 2;
      p.m.noteLines.forEach((line, idx) => {
        ctx.fillText(line, r.left + 10, baseY + idx * 14);
      });
    }

    if (p.knobText) {
      const kc = knobCenter(p);
      ctx.font = `700 10px ${FONT_FAMILY}`;
      const kw = ctx.measureText(p.knobText).width;
      const radius = Math.max(10, kw / 2 + 4);
      ctx.beginPath();
      ctx.arc(kc.x, kc.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = p.branch;
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(p.knobText, kc.x, kc.y + 0.5);
      ctx.textAlign = "start";
      ctx.textBaseline = "top";
    }
  }
}

// ---------- page & gestures ----------

export function initMindMapPage(pg) {
  R.markMapOfferAnswered();
  const root = buildMindMap(S.data, pg.scope);
  pg.folded = root ? defaultFolds(root) : new Set();
  pg.scale = 1;
  pg.ox = 0;
  pg.oy = 0;
  pg.fitted = false;
}

export function mindMapPage(pg) {
  const root = buildMindMap(S.data, pg.scope);
  if (!root) return null;
  const allOpen = pg.folded.size === 0;
  return `<div class="mm-wrap">
    <div class="mm-bar">
      ${btn("Fit", "mmFit")}
      ${allOpen ? btn("Fold all", "mmFoldAll") : btn("Open all", "mmOpenAll")}
      <span class="grow"></span>
      ${btn("Share", "mmShare")}
      ${btn("Save image", "mmSave")}
    </div>
    <div class="mm-stage"><canvas id="mindmapCanvas"></canvas></div>
    <small class="mm-hint">Pinch or scroll to zoom, drag to move. Tap a box to open it; tap its circle to fold or open the branch.</small>
  </div>`;
}

function screenPalette() {
  const dark = window.matchMedia?.("(prefers-color-scheme: dark)").matches;
  return dark
    ? { bg: "#151518", surface: "#1d1d20", text: "#ececef", subtle: "#a5a5ad" }
    : { bg: "#f8f7fb", surface: "#ffffff", text: "#1c1b1f", subtle: "#5f6368" };
}

function fitLayout(pg, layout, vw, vh) {
  if (!vw || !vh) return;
  const b = layout.bounds;
  const s = Math.max(0.45, Math.min(vw / b.width, vh / b.height, 1.15));
  pg.scale = s;
  const focus = b.width * s <= vw * 1.05 && b.height * s <= vh * 1.05 ? { x: b.cx, y: b.cy } : { x: layout.nodes[0].rect.cx, y: layout.nodes[0].rect.cy };
  pg.ox = vw / 2 - focus.x * s;
  pg.oy = vh / 2 - focus.y * s;
}

export function mountMindMapCanvas() {
  const pg = cur();
  if (pg?.type !== "mindmap") return;
  const canvas = document.getElementById("mindmapCanvas");
  if (!canvas) return;
  const root = buildMindMap(S.data, pg.scope);
  if (!root) return;

  const ctx = canvas.getContext("2d");
  let layout = layoutMap(root, pg.folded, ctx);

  const resizeAndPaint = () => {
    const rect = canvas.parentElement.getBoundingClientRect();
    const vw = Math.max(1, Math.floor(rect.width));
    const vh = Math.max(1, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    if (canvas.width !== Math.round(vw * dpr) || canvas.height !== Math.round(vh * dpr)) {
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
    }
    if (!pg.fitted) { fitLayout(pg, layout, vw, vh); pg.fitted = true; }
    const pal = screenPalette();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, vw, vh);
    ctx.translate(pg.ox, pg.oy);
    ctx.scale(pg.scale, pg.scale);
    drawMap(ctx, layout, pal);
  };

  pg._fit = () => {
    const rect = canvas.parentElement.getBoundingClientRect();
    layout = layoutMap(root, pg.folded, ctx);
    fitLayout(pg, layout, rect.width, rect.height);
    resizeAndPaint();
  };

  resizeAndPaint();

  const hitTest = (clientX, clientY) => {
    const r = canvas.getBoundingClientRect();
    const mx = (clientX - r.left - pg.ox) / pg.scale;
    const my = (clientY - r.top - pg.oy) / pg.scale;
    const reach = Math.min(40, Math.max(13, 20 / pg.scale));
    for (let i = layout.nodes.length - 1; i >= 0; i--) {
      const p = layout.nodes[i];
      if (p.knobText) {
        const kc = knobCenter(p);
        if (Math.hypot(mx - kc.x, my - kc.y) <= reach) return [p, true];
      }
    }
    for (let i = layout.nodes.length - 1; i >= 0; i--) {
      const p = layout.nodes[i];
      if (mx >= p.rect.left && mx <= p.rect.right && my >= p.rect.top && my <= p.rect.bottom) return [p, false];
    }
    return null;
  };

  const toggleNode = (p) => {
    const next = new Set(pg.folded);
    if (next.has(p.node.id)) next.delete(p.node.id); else next.add(p.node.id);
    const nextLayout = layoutMap(root, next, ctx);
    const after = nextLayout.nodes.find((x) => x.node.id === p.node.id);
    if (after) {
      pg.ox += (p.rect.left - after.rect.left) * pg.scale;
      pg.oy += (p.rect.top - after.rect.top) * pg.scale;
    }
    pg.folded = next;
    render();
  };

  const onTap = (clientX, clientY) => {
    const hit = hitTest(clientX, clientY);
    if (!hit) return;
    const [p, onKnob] = hit;
    if (onKnob) toggleNode(p);
    else if (p.node.itemId) open({ type: "edit", id: p.node.itemId });
    else if (p.node.projectId && !(pg.scope?.kind === "project" && p.depth === 0)) open({ type: "project", id: p.node.projectId });
    else if (p.node.children.length && p.depth > 0) toggleNode(p);
  };

  // Mouse drag & wheel zoom
  let drag = null;
  canvas.onmousedown = (e) => {
    if (e.button !== 0) return;
    drag = { sx: e.clientX, sy: e.clientY, ox: pg.ox, oy: pg.oy, moved: false };
  };
  window.onmousemove = (e) => {
    if (!drag || !canvas.isConnected) return;
    const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    if (Math.hypot(dx, dy) > 5) drag.moved = true;
    pg.ox = drag.ox + dx;
    pg.oy = drag.oy + dy;
    resizeAndPaint();
  };
  window.onmouseup = (e) => {
    if (!drag) return;
    const wasMoved = drag.moved;
    drag = null;
    if (!wasMoved && e.target === canvas) onTap(e.clientX, e.clientY);
  };
  canvas.onwheel = (e) => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    const cx = e.clientX - r.left, cy = e.clientY - r.top;
    const factor = Math.exp(-e.deltaY * 0.0015);
    const ns = Math.min(3, Math.max(0.15, pg.scale * factor));
    pg.ox = cx - (cx - pg.ox) * (ns / pg.scale);
    pg.oy = cy - (cy - pg.oy) * (ns / pg.scale);
    pg.scale = ns;
    resizeAndPaint();
  };

  // Touch pan & two-finger pinch zoom
  let touchState = null;
  canvas.ontouchstart = (e) => {
    if (e.touches.length === 1) {
      const t = e.touches[0];
      touchState = { mode: "one", sx: t.clientX, sy: t.clientY, ox: pg.ox, oy: pg.oy, moved: false };
    } else if (e.touches.length === 2) {
      const [a, b] = [e.touches[0], e.touches[1]];
      const r = canvas.getBoundingClientRect();
      touchState = {
        mode: "pinch",
        dist: Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY) || 1,
        mx: (a.clientX + b.clientX) / 2 - r.left,
        my: (a.clientY + b.clientY) / 2 - r.top,
        scale: pg.scale, ox: pg.ox, oy: pg.oy, moved: true,
      };
    }
  };
  canvas.ontouchmove = (e) => {
    if (!touchState) return;
    e.preventDefault();
    if (e.touches.length === 1 && touchState.mode === "one") {
      const t = e.touches[0];
      const dx = t.clientX - touchState.sx, dy = t.clientY - touchState.sy;
      if (Math.hypot(dx, dy) > 7) touchState.moved = true;
      pg.ox = touchState.ox + dx;
      pg.oy = touchState.oy + dy;
      resizeAndPaint();
    } else if (e.touches.length === 2 && touchState.mode === "pinch") {
      const [a, b] = [e.touches[0], e.touches[1]];
      const r = canvas.getBoundingClientRect();
      const dist = Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY) || 1;
      const mx = (a.clientX + b.clientX) / 2 - r.left;
      const my = (a.clientY + b.clientY) / 2 - r.top;
      const ns = Math.min(3, Math.max(0.15, touchState.scale * (dist / touchState.dist)));
      pg.ox = mx - (touchState.mx - touchState.ox) * (ns / touchState.scale);
      pg.oy = my - (touchState.my - touchState.oy) * (ns / touchState.scale);
      pg.scale = ns;
      resizeAndPaint();
    }
  };
  canvas.ontouchend = (e) => {
    if (touchState && touchState.mode === "one" && !touchState.moved && e.changedTouches.length === 1) {
      const t = e.changedTouches[0];
      onTap(t.clientX, t.clientY);
    }
    if (e.touches.length === 0) touchState = null;
  };
}

export async function exportMindMapImage(preferShare) {
  const pg = cur();
  const root = buildMindMap(S.data, pg?.scope);
  if (!root) return;
  try {
    const tmp = document.createElement("canvas");
    const tctx = tmp.getContext("2d");
    const layout = layoutMap(root, pg.folded, tctx);
    const b = layout.bounds;
    const margin = 24;
    const w0 = b.width + 2 * margin;
    const h0 = b.height + 2 * margin + 24;
    let k = Math.min(2, 4096 / Math.max(w0, h0));
    k = Math.min(k, Math.sqrt(16_000_000 / (w0 * h0)));
    tmp.width = Math.max(1, Math.round(w0 * k));
    tmp.height = Math.max(1, Math.round(h0 * k));
    const ctx = tmp.getContext("2d");
    ctx.scale(k, k);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w0, h0);
    ctx.save();
    ctx.translate(margin - b.left, margin - b.top);
    drawMap(ctx, layout, { surface: "#ffffff", text: "#1b1b1b", subtle: "#5f6368" });
    ctx.restore();
    ctx.font = `400 11px ${FONT_FAMILY}`;
    ctx.fillStyle = "#9e9e9e";
    const stamp = "Next Action · " + new Date().toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
    ctx.fillText(stamp, margin, h0 - margin);

    const blob = await new Promise((res) => tmp.toBlob(res, "image/png"));
    if (!blob) throw new Error("no blob");
    const slug = root.label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "map";
    await saveOrShareBlob(blob, `mind-map-${slug}.png`, `Mind map: ${root.label}`, preferShare);
  } catch {
    S.notice = ["Couldn't make the picture. Try folding some branches first.", false];
    render();
  }
}

export function mindMapActions() {
  return {
    mmFit: () => { cur()?._fit?.(); },
    mmFoldAll: () => { const pg = cur(), root = buildMindMap(S.data, pg.scope); if (root) { pg.folded = allBranches(root); pg.fitted = false; } },
    mmOpenAll: () => { const pg = cur(); pg.folded = new Set(); pg.fitted = false; },
    mmShare: () => exportMindMapImage(true),
    mmSave: () => exportMindMapImage(false),
    openMap: (el) => open({ type: "mindmap", scope: el.dataset.project ? { kind: "project", projectId: el.dataset.project } : { kind: "everything" } }),
  };
}
