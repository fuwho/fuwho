// Builds docs/data/profile.json for the site and the project cards in README.md.
// Runs in GitHub Actions (see .github/workflows/site-data.yml). No dependencies.
//
//   node scripts/build-site-data.mjs
//
// Everything you might want to change lives in profile.config.json, not here.

import fs from "node:fs/promises";

const ROOT = new URL("..", import.meta.url);
const cfg = JSON.parse(await fs.readFile(new URL("profile.config.json", ROOT), "utf8"));
const login = cfg.login;
const token = process.env.GITHUB_TOKEN || "";

const headers = {
  Accept: "application/vnd.github+json",
  "User-Agent": `${login}-site-builder`,
  ...(token ? { Authorization: `Bearer ${token}` } : {}),
};

async function rest(path) {
  const res = await fetch(`https://api.github.com${path}`, { headers });
  if (!res.ok) throw new Error(`GET ${path} -> ${res.status}`);
  return res.json();
}

function prettify(name) {
  return name.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

// ---------- repositories ----------
const hidden = new Set((cfg.hide || []).map((s) => s.toLowerCase()));
const repos = (await rest(`/users/${login}/repos?per_page=100&type=owner&sort=pushed`))
  .filter((r) => !r.fork && !r.archived && !r.private && !hidden.has(r.name.toLowerCase()));

const projects = [];
const languageTotals = {};
for (const r of repos) {
  const langs = await rest(`/repos/${login}/${r.name}/languages`);
  for (const [lang, bytes] of Object.entries(langs)) {
    languageTotals[lang] = (languageTotals[lang] || 0) + bytes;
  }
  const o = (cfg.projects || {})[r.name] || {};
  projects.push({
    id: r.name,
    title: o.title || prettify(r.name),
    short: o.short || "",
    arabic: o.arabic || "",
    tagline: o.tagline || r.description || "",
    notes: o.notes || [],
    status: "public",
    url: r.html_url,
    live: o.live || r.homepage || "",
    liveLabel: o.liveLabel || "Live site",
    topics: r.topics || [],
    languages: langs,
    stars: r.stargazers_count,
    updated: r.pushed_at,
    order: Number.isFinite(o.order) ? o.order : 1000,
  });
}


projects.sort((a, b) => a.order - b.order || (b.updated || "").localeCompare(a.updated || ""));

// ---------- contributions ----------
const LEVELS = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };

async function contributionsGraphQL() {
  if (!token) throw new Error("no token");
  const query = `query($login:String!){user(login:$login){contributionsCollection{contributionCalendar{
    totalContributions weeks{contributionDays{date contributionCount contributionLevel}}}}}}`;
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables: { login } }),
  });
  const json = await res.json();
  const cal = json?.data?.user?.contributionsCollection?.contributionCalendar;
  if (!cal) throw new Error("graphql: " + JSON.stringify(json.errors || json).slice(0, 200));
  return cal.weeks.flatMap((w) =>
    w.contributionDays.map((d) => ({ date: d.date, count: d.contributionCount, level: LEVELS[d.contributionLevel] ?? 0 })),
  );
}

async function contributionsHTML() {
  const res = await fetch(`https://github.com/users/${login}/contributions`, { headers: { "User-Agent": headers["User-Agent"] } });
  const html = await res.text();
  const days = [];
  const re = /data-date="(\d{4}-\d{2}-\d{2})"[^>]*?data-level="(\d)"/g;
  let m;
  while ((m = re.exec(html))) days.push({ date: m[1], count: null, level: Number(m[2]) });
  days.sort((a, b) => a.date.localeCompare(b.date));
  return days;
}

let days = [];
try {
  days = await contributionsGraphQL();
} catch (e) {
  console.warn("GraphQL contributions failed, falling back to HTML:", e.message);
  try { days = await contributionsHTML(); } catch (e2) { console.warn("HTML fallback failed:", e2.message); }
}

function streaks(list) {
  let longest = 0, run = 0;
  for (const d of list) { run = d.level > 0 ? run + 1 : 0; longest = Math.max(longest, run); }
  let current = 0;
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i].level > 0) current++;
    else if (i === list.length - 1) continue; // today may not have activity yet
    else break;
  }
  return { longest, current };
}

const total = days.reduce((s, d) => s + (d.count ?? 0), 0);
const activity = {
  days,
  total: days.some((d) => d.count !== null) ? total : null,
  activeDays: days.filter((d) => d.level > 0).length,
  ...streaks(days),
};

// ---------- write site data ----------
const user = await rest(`/users/${login}`);
const data = {
  generated: new Date().toISOString(),
  profile: {
    login,
    name: cfg.name,
    nameArabic: cfg.nameArabic,
    tagline: cfg.tagline,
    about: cfg.about || [],
    links: cfg.links || {},
    followers: user.followers,
    publicRepos: user.public_repos,
  },
  target: cfg.target || null,
  skills: cfg.skills || [],
  languages: Object.entries(languageTotals).sort((a, b) => b[1] - a[1]).map(([name, bytes]) => ({ name, bytes })),
  projects,
  activity,
};

await fs.mkdir(new URL("docs/data/", ROOT), { recursive: true });
await fs.writeFile(new URL("docs/data/profile.json", ROOT), JSON.stringify(data, null, 2) + "\n");

// ---------- README project cards ----------
// Each project becomes a card image (drawn by scripts/readme_art.py) that links
// to its repository. Cards go two to a row.
const readmeUrl = new URL("README.md", ROOT);
let readme = await fs.readFile(readmeUrl, "utf8");
const start = "<!-- projects:start -->";
const end = "<!-- projects:end -->";
const attr = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const slug = (id) => id.replace(/[^A-Za-z0-9_.-]/g, "-");
if (readme.includes(start) && readme.includes(end)) {
  const shown = projects.filter((p) => p.url);
  const cards = shown.map((p) =>
    `<a href="${attr(p.url)}"><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/cards/${slug(p.id)}-dark.svg">` +
    `<img src="./assets/cards/${slug(p.id)}-light.svg" width="49%" alt="${attr(`${p.title}: ${p.tagline}`)}"></picture></a>`);
  const rows = [];
  for (let i = 0; i < cards.length; i += 2) rows.push(`<p>\n${cards.slice(i, i + 2).join("\n")}\n</p>`);
  const live = shown.filter((p) => p.live).map((p) => `<a href="${attr(p.live)}">${attr(p.title)}</a>`);
  const liveLine = live.length
    ? `\n<p><sub>Running versions you can try: ${live.length > 1 ? live.slice(0, -1).join(", ") + " and " + live.at(-1) : live[0]}.</sub></p>`
    : "";
  const block = `${start}\n${rows.join("\n")}${liveLine}\n${end}`;
  readme = readme.slice(0, readme.indexOf(start)) + block + readme.slice(readme.indexOf(end) + end.length);
  await fs.writeFile(readmeUrl, readme);
}

console.log(`Wrote ${projects.length} projects, ${data.languages.length} languages, ${days.length} days of activity.`);
