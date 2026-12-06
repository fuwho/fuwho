// Thuraya: the interactive chart and the pages built from data/profile.json.
// Everything is built with textContent and DOM APIs; no HTML from data is parsed.

"use strict";

const SVG = "http://www.w3.org/2000/svg";
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const $ = (sel) => document.querySelector(sel);

function el(tag, attrs = {}, text) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text;
  return node;
}
function svg(tag, attrs = {}) {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

const store = {
  get(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ } },
};

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" });
const shortFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long" });
const fmtDate = (iso) => (iso ? dateFmt.format(new Date(iso)) : "");

function listJoin(items) {
  if (items.length <= 1) return items.join("");
  return items.slice(0, -1).join(", ") + " and " + items[items.length - 1];
}

function topLanguages(langs, n = 4) {
  const entries = Object.entries(langs || {});
  const total = entries.reduce((s, [, b]) => s + b, 0) || 1;
  return entries.sort((a, b) => b[1] - a[1]).slice(0, n).map(([name, bytes]) => ({ name, pct: Math.round((bytes / total) * 100) }));
}

// ---------- chart geometry ----------
// Slots follow Thuraya (the Pleiades) roughly as they sit in the sky.
const SLOTS = [
  [459, 340], // Alcyone, the brightest: first project
  [200, 93],  // Taygeta
  [312, 378], // Merope
  [293, 184], // Maia
  [122, 260], // Electra
];
const TARGET_SLOT = [665, 312]; // Atlas
const LOST_SLOT = [690, 255];   // Pleione, the lost one

function extraSlots(count, taken) {
  const rnd = mulberry(20261206);
  const out = [];
  let guard = 0;
  while (out.length < count && guard++ < 5000) {
    const p = [60 + rnd() * 680, 60 + rnd() * 440];
    const ok = [...taken, ...out].every(([x, y]) => Math.hypot(x - p[0], y - p[1]) > 95);
    if (ok) out.push(p);
  }
  return out;
}
function mulberry(a) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Minimum spanning tree: the constellation lines double as a network.
function spanningTree(points) {
  const n = points.length, inTree = new Array(n).fill(false), best = new Array(n).fill(Infinity), parent = new Array(n).fill(-1);
  best[0] = 0;
  const edges = [];
  for (let k = 0; k < n; k++) {
    let u = -1;
    for (let i = 0; i < n; i++) if (!inTree[i] && (u === -1 || best[i] < best[u])) u = i;
    inTree[u] = true;
    if (parent[u] !== -1) edges.push([parent[u], u]);
    for (let v = 0; v < n; v++) {
      const d = Math.hypot(points[u][0] - points[v][0], points[u][1] - points[v][1]);
      if (!inTree[v] && d < best[v]) { best[v] = d; parent[v] = u; }
    }
  }
  return edges;
}

function treePath(edges, n, from, to) {
  const adj = Array.from({ length: n }, () => []);
  for (const [a, b] of edges) { adj[a].push(b); adj[b].push(a); }
  const prev = new Array(n).fill(-1), seen = new Array(n).fill(false), queue = [from];
  seen[from] = true;
  while (queue.length) {
    const u = queue.shift();
    for (const v of adj[u]) if (!seen[v]) { seen[v] = true; prev[v] = u; queue.push(v); }
  }
  const path = [];
  for (let v = to; v !== -1; v = prev[v]) path.unshift(v);
  return path;
}

// ---------- state ----------
let data = null;
let stars = [];          // { item, x, y, node, kind }
let activeIndex = 0;
let lostFound = store.get("thuraya.lost", false);
const visited = new Set(store.get("thuraya.visited", []));

// ---------- boot ----------
fetch("data/profile.json", { cache: "no-cache" })
  .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then((json) => { data = json; render(); })
  .catch(() => {
    $("#progress").textContent = "The chart is waiting for its first daily refresh.";
    $("#scan").hidden = true;
  });

function render() {
  bindText();
  drawChart();
  renderProjects();
  renderSkills();
  renderActivity();
  renderFooter();
  wireControls();
}

function bindText() {
  const p = data.profile;
  const map = { name: p.name, nameArabic: p.nameArabic, tagline: p.tagline, about0: p.about?.[0] || "", about1: p.about?.[1] || "" };
  for (const node of document.querySelectorAll("[data-bind]")) {
    const value = map[node.dataset.bind];
    if (value) node.textContent = value; else if (value === "") node.hidden = true;
  }
  for (const node of document.querySelectorAll("[data-bind-href]")) {
    const href = p.links?.[node.dataset.bindHref];
    if (href) node.href = href;
  }
  document.title = `${p.name}, cybersecurity student`;
}

// ---------- the chart ----------
function drawChart() {
  const sky = $("#sky");
  sky.textContent = "";
  const projects = data.projects;

  const positions = SLOTS.slice(0, projects.length);
  if (projects.length > SLOTS.length) positions.push(...extraSlots(projects.length - SLOTS.length, [...SLOTS, TARGET_SLOT, LOST_SLOT]));
  stars = projects.map((item, i) => ({ item, x: positions[i][0], y: positions[i][1], kind: item.status === "soon" ? "soon" : "project" }));
  if (data.target) stars.push({ item: { id: "target", title: data.target.title, short: data.target.short, tagline: data.target.tagline, notes: data.target.notes, status: "target" }, x: TARGET_SLOT[0], y: TARGET_SLOT[1], kind: "target" });

  // dust
  const rnd = mulberry(7), dust = svg("g", { "aria-hidden": "true" });
  for (let i = 0; i < 110; i++) {
    dust.append(svg("circle", { class: "dust", cx: (rnd() * 800).toFixed(1), cy: (rnd() * 560).toFixed(1), r: [0.6, 0.8, 1, 1.2][Math.floor(rnd() * 4)], opacity: (0.1 + rnd() * 0.35).toFixed(2) }));
  }
  sky.append(dust);

  // the name, large and quiet, behind the stars
  const mark = svg("text", { class: "watermark", x: 790, y: 540, "text-anchor": "end", lang: "ar", "aria-hidden": "true" });
  mark.textContent = data.profile.nameArabic || "";
  sky.append(mark);

  // network lines
  const pts = stars.map((s) => [s.x, s.y]);
  const edges = spanningTree(pts);
  const lines = svg("g", { "aria-hidden": "true" });
  edges.forEach(([a, b], i) => {
    const len = Math.hypot(pts[a][0] - pts[b][0], pts[a][1] - pts[b][1]);
    const line = svg("line", { class: "edge draw", x1: pts[a][0], y1: pts[a][1], x2: pts[b][0], y2: pts[b][1] });
    line.style.setProperty("--len", len.toFixed(1));
    line.style.setProperty("--delay", `${600 + i * 120}ms`);
    lines.append(line);
  });
  sky.append(lines);

  // the lost star and the scan ring
  const lost = svg("g", { class: "lost" + (lostFound ? " found" : ""), id: "lost-star", role: "button", "aria-label": "Pleione, the lost star", tabindex: lostFound ? "0" : "-1" });
  lost.append(svg("circle", { class: "ring", cx: LOST_SLOT[0], cy: LOST_SLOT[1], r: 7 }), svg("circle", { class: "core", cx: LOST_SLOT[0], cy: LOST_SLOT[1], r: 3.6 }));
  lost.addEventListener("click", openLost);
  lost.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openLost(); } });
  sky.append(lost);
  sky.append(svg("circle", { class: "sweep", id: "sweep", cx: TARGET_SLOT[0], cy: TARGET_SLOT[1], r: 0 }));

  // stars
  stars.forEach((s, i) => {
    const big = i === 0 && s.kind === "project";
    const r = s.kind === "target" ? 6 : big ? 7 : 5;
    const g = svg("g", {
      class: `star appear ${s.kind}` + (visited.has(s.item.id) ? " visited" : ""),
      role: "button", tabindex: i === 0 ? "0" : "-1",
      "aria-label": `${s.item.title}. ${s.item.tagline || ""}`.trim(),
      "data-index": i,
    });
    g.style.setProperty("--delay", `${i * 70}ms`);
    g.append(svg("circle", { class: "halo", cx: s.x, cy: s.y, r: r + 7 }));
    g.append(svg("circle", { class: "core", cx: s.x, cy: s.y, r }));
    const right = s.x < 600;
    const label = svg("text", { class: "label", x: s.kind === "target" ? s.x : right ? s.x + r + 10 : s.x - r - 10, y: s.kind === "target" ? s.y + 30 : s.y + 5, "text-anchor": s.kind === "target" ? "middle" : right ? "start" : "end" });
    label.textContent = s.item.short || s.item.title;
    g.append(label);
    g.addEventListener("click", () => { setActive(i, false); openDossier(i); });
    g.addEventListener("mouseenter", () => showTip(i));
    g.addEventListener("mouseleave", hideTip);
    g.addEventListener("focus", () => { activeIndex = i; showTip(i); });
    g.addEventListener("blur", hideTip);
    g.addEventListener("keydown", onStarKey);
    s.node = g;
    sky.append(g);
  });

  // one packet travelling the network toward the target
  const targetIdx = stars.findIndex((s) => s.kind === "target");
  if (targetIdx > -1 && !reduceMotion) {
    let far = 0, farLen = -1;
    for (let i = 0; i < stars.length; i++) {
      const len = treePath(edges, stars.length, i, targetIdx).length;
      if (len > farLen) { farLen = len; far = i; }
    }
    const route = treePath(edges, stars.length, far, targetIdx).map((i) => pts[i]);
    animatePacket(sky, route, stars[targetIdx]);
  }

  updateProgress();
}

function animatePacket(sky, route, target) {
  if (route.length < 2) return;
  const dot = svg("circle", { class: "packet", r: 2.6, cx: route[0][0], cy: route[0][1], opacity: 0 });
  sky.append(dot);
  const segs = [];
  let total = 0;
  for (let i = 1; i < route.length; i++) {
    const len = Math.hypot(route[i][0] - route[i - 1][0], route[i][1] - route[i - 1][1]);
    segs.push({ a: route[i - 1], b: route[i], len, start: total });
    total += len;
  }
  const travel = 5200, rest = 3800, cycle = travel + rest;
  const core = target.node.querySelector(".core");
  const t0 = performance.now() + 2200; // after the entrance
  function frame(now) {
    const t = now - t0;
    if (t >= 0) {
      const k = t % cycle;
      if (k < travel) {
        const p = easeInOut(k / travel) * total;
        const seg = segs.find((s) => p <= s.start + s.len) || segs[segs.length - 1];
        const f = seg.len ? (p - seg.start) / seg.len : 1;
        dot.setAttribute("cx", (seg.a[0] + (seg.b[0] - seg.a[0]) * f).toFixed(1));
        dot.setAttribute("cy", (seg.a[1] + (seg.b[1] - seg.a[1]) * f).toFixed(1));
        dot.setAttribute("opacity", Math.min(1, k / 300).toFixed(2));
        core.setAttribute("r", 6);
      } else {
        dot.setAttribute("opacity", "0");
        const after = k - travel;
        core.setAttribute("r", after < 500 ? (6 + 3 * Math.sin((after / 500) * Math.PI)).toFixed(2) : 6);
      }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
const easeInOut = (x) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);

function setActive(i, focus = true) {
  stars.forEach((s, j) => {
    s.node.setAttribute("tabindex", j === i ? "0" : "-1");
    s.node.classList.toggle("active", j === i);
  });
  activeIndex = i;
  if (focus) stars[i].node.focus();
}

function onStarKey(e) {
  const dirs = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (dirs[e.key]) {
    e.preventDefault();
    const [dx, dy] = dirs[e.key];
    const from = stars[activeIndex];
    let best = -1, bestScore = Infinity;
    stars.forEach((s, j) => {
      if (j === activeIndex) return;
      const vx = s.x - from.x, vy = s.y - from.y, dist = Math.hypot(vx, vy);
      const along = (vx * dx + vy * dy) / dist;
      if (along < 0.35) return;
      const score = dist * (2 - along);
      if (score < bestScore) { bestScore = score; best = j; }
    });
    if (best > -1) setActive(best);
  } else if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    openDossier(activeIndex);
  } else if (e.key === "Home") {
    e.preventDefault(); setActive(0);
  } else if (e.key === "End") {
    e.preventDefault(); setActive(stars.length - 1);
  }
}

function showTip(i) {
  const s = stars[i], tip = $("#tip"), fig = $(".chart");
  tip.textContent = "";
  tip.append(el("strong", {}, s.item.title));
  if (s.item.tagline) tip.append(el("span", {}, s.item.tagline));
  tip.hidden = false;
  const box = s.node.querySelector(".core").getBoundingClientRect(), frame = fig.getBoundingClientRect();
  let left = box.left - frame.left + 18, top = box.top - frame.top - 8;
  if (left + 280 > frame.width) left = box.left - frame.left - 18 - Math.min(280, tip.offsetWidth);
  tip.style.left = `${Math.max(0, left)}px`;
  tip.style.top = `${Math.max(0, top)}px`;
}
function hideTip() { $("#tip").hidden = true; }

function updateProgress() {
  const explorable = stars.length;
  const seen = stars.filter((s) => visited.has(s.item.id)).length;
  let text = `Explored ${seen} of ${explorable} stars`;
  if (lostFound) text += ", and the lost one";
  text += seen === explorable && lostFound ? ". The whole chart, thank you." : ".";
  $("#progress").textContent = text;
  $("#scan").textContent = lostFound ? "Scan again" : "Run a scan";
}

// ---------- scan ----------
let scanning = false;
function runScan() {
  if (scanning || !stars.length) return;
  scanning = true;
  const sweep = $("#sweep"), lost = $("#lost-star");
  const dLost = Math.hypot(LOST_SLOT[0] - TARGET_SLOT[0], LOST_SLOT[1] - TARGET_SLOT[1]);
  const reveal = () => {
    if (!lostFound) {
      lostFound = true;
      store.set("thuraya.lost", true);
      lost.setAttribute("tabindex", "0");
      updateProgress();
    }
    lost.classList.add("found");
  };
  if (reduceMotion) { reveal(); scanning = false; return; }
  const dur = 1900, maxR = 900, t0 = performance.now();
  function frame(now) {
    const k = Math.min(1, (now - t0) / dur), r = k * maxR;
    sweep.setAttribute("r", r.toFixed(1));
    sweep.setAttribute("opacity", (0.8 * (1 - k)).toFixed(2));
    if (r >= dLost) reveal();
    if (k < 1) requestAnimationFrame(frame); else { sweep.setAttribute("opacity", "0"); scanning = false; }
  }
  requestAnimationFrame(frame);
}

// ---------- dossiers ----------
function fillDialog({ title, arabic, tagline, notes, meta, links }) {
  $("#d-title").textContent = title;
  $("#d-ar").textContent = arabic || "";
  $("#d-tagline").textContent = tagline || "";
  const ul = $("#d-notes"); ul.textContent = "";
  for (const n of notes || []) ul.append(el("li", {}, n));
  const dl = $("#d-meta"); dl.textContent = "";
  for (const [k, v] of meta || []) { if (!v) continue; dl.append(el("dt", {}, k), el("dd", {}, v)); }
  const lp = $("#d-links"); lp.textContent = "";
  for (const [label, href, primary] of links || []) {
    lp.append(el("a", { class: primary ? "btn btn-primary" : "btn", href, rel: "noopener noreferrer" }, label));
  }
  const dlg = $("#dossier");
  if (!dlg.open) dlg.showModal();
}

function projectMeta(p) {
  const langs = p.status === "soon" ? Object.keys(p.languages || {}) : topLanguages(p.languages).map((l) => `${l.name} ${l.pct}%`);
  return [
    ["Status", p.status === "soon" ? "Repository coming soon" : p.status === "target" ? "In progress" : "Public repository"],
    ["Built with", listJoin(langs)],
    ["Topics", (p.topics || []).join(", ")],
    ["Last updated", fmtDate(p.updated)],
    ["Stars", p.stars ? String(p.stars) : ""],
  ];
}

function openDossier(i) {
  const s = stars[i], p = s.item;
  hideTip();
  const links = [];
  if (p.url) links.push(["View the code", p.url, true]);
  if (p.live) links.push([p.liveLabel || "Live site", p.live, false]);
  fillDialog({ title: p.title, arabic: p.arabic, tagline: p.tagline, notes: p.notes, meta: projectMeta(p), links });
  if (!visited.has(p.id)) {
    visited.add(p.id);
    store.set("thuraya.visited", [...visited]);
    s.node.classList.add("visited");
    updateProgress();
  }
}

function openLost() {
  const gh = data.profile.links?.github || `https://github.com/${data.profile.login}`;
  fillDialog({
    title: "Pleione, the lost star",
    tagline: "You found where it sits. The flag isn't on this page.",
    notes: [
      "It's split in two on my GitHub profile: one half in the source of the README, the other in the source of the header image.",
      "Put the halves together before you decode them, then submit it there by opening an issue titled flag: fuwho{...}.",
    ],
    links: [["Go to my GitHub profile", gh, true]],
  });
}

// ---------- lists ----------
function renderProjects() {
  const ol = $("#projects");
  ol.textContent = "";
  data.projects.forEach((p) => {
    const li = el("li", { class: "project" });
    const h3 = el("h3", {}, p.title);
    if (p.arabic) h3.append(el("span", { class: "ar", lang: "ar", dir: "rtl" }, p.arabic));
    const body = el("div");
    body.append(el("p", {}, p.tagline));
    const langs = p.status === "soon" ? Object.keys(p.languages || {}) : topLanguages(p.languages, 3).map((l) => l.name);
    const metaText = [langs.length ? `${listJoin(langs)}.` : "", p.status === "soon" ? "Repository coming soon." : p.updated ? `Updated ${fmtDate(p.updated)}.` : ""].filter(Boolean).join(" ");
    const meta = el("p", { class: "meta" }, metaText + " ");
    if (p.url) meta.append(el("a", { href: p.url, rel: "noopener noreferrer" }, "Code"));
    if (p.live) { meta.append(document.createTextNode(p.url ? ", " : "")); meta.append(el("a", { href: p.live, rel: "noopener noreferrer" }, p.liveLabel || "Live site")); }
    body.append(meta);
    const idx = stars.findIndex((s) => s.item.id === p.id);
    if (idx > -1 && (p.notes || []).length) {
      const btn = el("button", { class: "open", type: "button" }, "More detail");
      btn.addEventListener("click", () => openDossier(idx));
      body.append(btn);
    }
    li.append(h3, body);
    ol.append(li);
  });
}

function renderSkills() {
  const langs = data.languages || [];
  const total = langs.reduce((s, l) => s + l.bytes, 0);
  const bar = $("#spectrum"), key = $("#spectrum-key");
  bar.textContent = ""; key.textContent = "";
  if (!total) { bar.hidden = true; key.hidden = true; }
  const shown = langs.filter((l) => l.bytes / total >= 0.01);
  const rest = total - shown.reduce((s, l) => s + l.bytes, 0);
  const parts = rest > 0 ? [...shown, { name: "Other", bytes: rest }] : shown;
  parts.forEach((l, i) => {
    const pct = (l.bytes / total) * 100;
    const color = i === 0 ? "var(--red)" : `color-mix(in srgb, var(--ink) ${Math.max(18, 88 - i * 17)}%, var(--sky))`;
    const seg = el("i");
    seg.style.setProperty("width", `${pct}%`);
    seg.style.setProperty("background", color);
    bar.append(seg);
    const li = el("li", {}, `${l.name} `);
    li.style.setProperty("--swatch", color);
    li.append(el("span", { class: "pct" }, `${pct < 1 ? "<1" : Math.round(pct)}%`));
    key.append(li);
  });
  bar.setAttribute("aria-label", parts.map((l) => `${l.name} ${Math.round((l.bytes / total) * 100)}%`).join(", "));

  const groups = $("#skill-groups");
  groups.textContent = "";
  for (const g of data.skills || []) {
    const div = el("div");
    div.append(el("h3", {}, g.group));
    const ul = el("ul");
    for (const item of g.items) ul.append(el("li", {}, item));
    div.append(ul);
    groups.append(div);
  }
}

function renderActivity() {
  const a = data.activity || {}, days = a.days || [];
  const svgEl = $("#year");
  svgEl.textContent = "";
  if (!days.length) {
    $("#activity-summary").textContent = "Activity appears here after the first daily refresh.";
    return;
  }
  const last = days.slice(-371);
  const first = new Date(last[0].date + "T00:00:00Z");
  const offset = first.getUTCDay();
  const cell = 13, top = 20, left = 4;
  const weeks = Math.ceil((last.length + offset) / 7);
  svgEl.setAttribute("viewBox", `0 0 ${left + weeks * cell + 4} ${top + 7 * cell + 4}`);
  let lastMonth = -1;
  last.forEach((d, i) => {
    const pos = i + offset, col = Math.floor(pos / 7), row = pos % 7;
    const date = new Date(d.date + "T00:00:00Z");
    if (row === 0 || i === 0) {
      const m = date.getUTCMonth();
      if (m !== lastMonth && date.getUTCDate() <= 7) {
        const t = svg("text", { class: "month", x: left + col * cell, y: 12 });
        t.textContent = date.toLocaleString("en-GB", { month: "short", timeZone: "UTC" });
        svgEl.append(t);
        lastMonth = m;
      }
    }
    const r = [1.4, 2.4, 3.1, 3.8, 4.4][d.level] ?? 1.4;
    const c = svg("circle", { class: `day l${d.level}`, cx: left + col * cell + cell / 2, cy: top + row * cell + cell / 2, r, opacity: d.level ? [0, 0.45, 0.65, 0.85, 1][d.level] : "" });
    const title = svg("title");
    title.textContent = d.count === null || d.count === undefined
      ? `${d.level ? "Active" : "Quiet"} on ${shortFmt.format(date)}`
      : `${d.count} contribution${d.count === 1 ? "" : "s"} on ${shortFmt.format(date)}`;
    c.append(title);
    svgEl.append(c);
  });
  const parts = [];
  if (a.total !== null && a.total !== undefined) parts.push(`${a.total} contributions in the last year, across ${a.activeDays} days.`);
  else parts.push(`Active on ${a.activeDays} days in the last year.`);
  if (a.longest) parts.push(`Longest run: ${a.longest} days in a row.`);
  $("#activity-summary").textContent = `One dot for every day; brighter means busier. ${parts.join(" ")}`;
}

function renderFooter() {
  const p = data.profile, links = $("#links");
  links.textContent = "";
  const names = { github: "GitHub", linkedin: "LinkedIn", email: "Email" };
  for (const [k, label] of Object.entries(names)) {
    let href = p.links?.[k];
    if (!href) continue;
    let text = label;
    if (k === "email") { text = href.replace(/^mailto:/, ""); if (!href.startsWith("mailto:")) href = `mailto:${href}`; }
    links.append(el("a", { href, rel: "noopener noreferrer" }, text));
  }
  if (data.generated) $("#updated").textContent = `Last refreshed ${fmtDate(data.generated)}.`;
}

// ---------- controls ----------
function wireControls() {
  $("#explore").addEventListener("click", () => { setActive(activeIndex); showTip(activeIndex); });
  $("#scan").addEventListener("click", runScan);
  document.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    if ($("#dossier").open) return;
    const tag = (e.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea") return;
    if (e.key === "s" || e.key === "S") runScan();
  });
  $("#dossier").addEventListener("click", (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const outside = e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom;
    if (e.target === e.currentTarget && outside) e.currentTarget.close();
  });
}
