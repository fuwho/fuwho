"""Draws the images on the GitHub profile README from docs/data/profile.json.

    pip install fonttools brotli uharfbuzz
    python scripts/readme_art.py

Writes, in a light and a dark version each:
    assets/header-*.svg           the star chart with your name and projects
    assets/cards/<repo>-*.svg     one card per project
    assets/skills-*.svg           languages and skills
    assets/activity-*.svg         a year of contributions

All lettering is turned into outlines with the same fonts as the website
(docs/fonts), so the images look identical on every machine. The nightly
workflow runs this after build-site-data.mjs. Nothing to edit here: change
profile.config.json instead.
"""
import io
import json
import random
import re
from datetime import date
from pathlib import Path

import uharfbuzz as hb
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
DATA = json.loads((ROOT / "docs/data/profile.json").read_text(encoding="utf-8"))
ASSETS = ROOT / "assets"
FONTS = {
    "light": ROOT / "docs/fonts/crimson-pro-300.woff2",
    "regular": ROOT / "docs/fonts/crimson-pro-400.woff2",
    "medium": ROOT / "docs/fonts/crimson-pro-500.woff2",
    "italic": ROOT / "docs/fonts/crimson-pro-400-italic.woff2",
    "arabic": ROOT / "docs/fonts/amiri-400.woff2",
}

PALETTES = {
    "dark": dict(sky="#13202B", raised="#192A38", watermark="#1A2C3B", ink="#ECE6DA", muted="#8FA2B1",
                 line="#3B5366", star="#F3ECDF", red="#E0303F", dust="#C9D6E0"),
    "light": dict(sky="#DCE5EB", raised="#E8EEF2", watermark="#CDD9E1", ink="#14202A", muted="#566977",
                  line="#93A8B7", star="#14202A", red="#C21F2F", dust="#4A5F6E"),
}

# The second half of the flag for "The lost star". It is already public in the
# header image; keeping it here means the header can be redrawn every night.
LOST_HALF = "93NHNfMW5fdGgzX3MwdXJjM30="

# ---------------------------------------------------------------- lettering
_fonts = {}


def _font(key):
    if key not in _fonts:
        tt = TTFont(str(FONTS[key]))
        tt.flavor = None
        buf = io.BytesIO()
        tt.save(buf)
        _fonts[key] = (tt, hb.Font(hb.Face(buf.getvalue())), tt["head"].unitsPerEm)
    return _fonts[key]


def _shape(key, text):
    tt, font, upem = _font(key)
    buf = hb.Buffer()
    buf.add_str(text)
    buf.guess_segment_properties()
    hb.shape(font, buf, {"kern": True, "liga": True})
    return tt, buf, upem


def measure(key, text, size):
    _, buf, upem = _shape(key, text)
    return sum(p.x_advance for p in buf.glyph_positions) * size / upem


def text(key, s, size, x, y, fill, anchor="start", opacity=None):
    """Returns an SVG <path> drawing `s` with its baseline at y."""
    if not s:
        return ""
    tt, buf, upem = _shape(key, s)
    k = size / upem
    width = sum(p.x_advance for p in buf.glyph_positions) * k
    x0 = x - width if anchor == "end" else x - width / 2 if anchor == "middle" else x
    glyphs, order = tt.getGlyphSet(), tt.getGlyphOrder()
    pen = SVGPathPen(glyphs, ntos=lambda v: ("%.1f" % v).rstrip("0").rstrip("."))
    cx = 0
    for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
        t = TransformPen(pen, (k, 0, 0, -k, x0 + (cx + pos.x_offset) * k, y - pos.y_offset * k))
        glyphs[order[info.codepoint]].draw(t)
        cx += pos.x_advance
    op = f' opacity="{opacity}"' if opacity is not None else ""
    return f'<path d="{pen.getCommands()}" fill="{fill}"{op}/>'


def wrap(key, s, size, width, max_lines=None):
    words, lines, line = s.split(), [], ""
    for w in words:
        trial = f"{line} {w}".strip()
        if line and measure(key, trial, size) > width:
            lines.append(line)
            line = w
        else:
            line = trial
    if line:
        lines.append(line)
    if max_lines and len(lines) > max_lines:
        lines = lines[:max_lines]
        last = lines[-1]
        while last and measure(key, last + "…", size) > width:
            last = last.rsplit(" ", 1)[0] if " " in last else last[:-1]
        lines[-1] = last.rstrip(",;:") + "…"
    return lines


def esc(s):
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")


def mix(a, b, t):
    """t of colour a, the rest b."""
    pa = [int(a[i:i + 2], 16) for i in (1, 3, 5)]
    pb = [int(b[i:i + 2], 16) for i in (1, 3, 5)]
    return "#" + "".join(f"{round(x * t + y * (1 - t)):02X}" for x, y in zip(pa, pb))


def svg_open(w, h, title, desc, p):
    return [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" role="img" aria-labelledby="t d">',
        f'<title id="t">{esc(title)}</title><desc id="d">{esc(desc)}</desc>',
        f'<rect width="{w}" height="{h}" rx="10" fill="{p["sky"]}"/>',
    ]


def list_join(items):
    items = [i for i in items if i]
    if len(items) < 2:
        return "".join(items)
    return ", ".join(items[:-1]) + " and " + items[-1]


def nice_date(iso):
    if not iso:
        return ""
    d = date.fromisoformat(iso[:10])
    return f"{d.day} {d.strftime('%B')} {d.year}"


def lang_parts(langs, keep=4):
    total = sum(langs.values()) or 1
    items = sorted(langs.items(), key=lambda kv: -kv[1])
    shown = [(n, b) for n, b in items if b / total >= 0.01][:keep]
    rest = total - sum(b for _, b in shown)
    if rest > 0 and rest / total >= 0.005:
        shown.append(("Other", rest))
    return [(n, b / total * 100) for n, b in shown]


def lang_colour(i, p):
    return p["red"] if i == 0 else mix(p["ink"], p["sky"], max(0.18, 0.88 - i * 0.17))


# ---------------------------------------------------------------- header
SLOTS = [  # where each project sits, by order on the chart (Pleiades positions)
    ("Alcyone", 892, 214, 6.0, (14, -12, "start")),
    ("Taygeta", 742, 118, 4.2, (12, -8, "start")),
    ("Merope", 808, 268, 4.2, (12, 20, "start")),
    ("Maia", 796, 166, 4.6, (12, -8, "start")),
    ("Electra", 694, 206, 4.6, (-12, -10, "end")),
]
EDGES = [("Taygeta", "Maia"), ("Maia", "Electra"), ("Maia", "Alcyone"),
         ("Electra", "Merope"), ("Merope", "Alcyone"), ("Alcyone", "Atlas")]
ATLAS = (1010, 252, 5.0)
LOST = (1024, 222)


def header(p):
    prof = DATA["profile"]
    target = (DATA.get("target") or {}).get("title", "")
    projects = DATA["projects"][: len(SLOTS)]
    W, H = 1200, 400
    names = ", ".join(pr["title"] for pr in projects)
    out = svg_open(W, H, prof["name"],
                   f"{prof['tagline']} A small network of stars, one per project: {names}"
                   + (f", leading to {target}." if target else "."), p)
    out[-1] = f'<rect width="{W}" height="{H}" fill="{p["sky"]}"/>'
    out.append("<style>"
               "@keyframes travel{0%{offset-distance:0%;opacity:0}6%{opacity:1}70%{offset-distance:100%;opacity:1}78%,100%{offset-distance:100%;opacity:0}}"
               "@keyframes arrive{0%,66%{r:5;opacity:1}72%{r:9;opacity:.35}80%,100%{r:5;opacity:1}}"
               ".packet{offset-path:path('M694 206 L808 268 L892 214 L1010 252');animation:travel 9s cubic-bezier(.45,0,.3,1) infinite}"
               ".target{animation:arrive 9s ease-out infinite}"
               "@media (prefers-reduced-motion: reduce){.packet{animation:none;opacity:0}.target{animation:none}}"
               "</style>")
    if prof.get("nameArabic"):
        out.append(text("arabic", prof["nameArabic"], 300, 1150, 352, p["watermark"], "end"))
    rnd = random.Random(7)
    dots = []
    for _ in range(70):
        x, y = rnd.uniform(560, 1180), rnd.uniform(20, 380)
        r = rnd.choice([0.6, 0.8, 0.8, 1.0, 1.2])
        dots.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r}" fill="{p["dust"]}" opacity="{rnd.uniform(0.12, 0.45):.2f}"/>')
    out.append("<g>" + "".join(dots) + "</g>")
    pos = {name: (x, y) for name, x, y, *_ in SLOTS}
    pos["Atlas"] = ATLAS[:2]
    for a, b in EDGES:
        (x1, y1), (x2, y2) = pos[a], pos[b]
        out.append(f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{p["line"]}" stroke-width="1.2"/>')
    for i, (name, x, y, r, (dx, dy, anchor)) in enumerate(SLOTS):
        label = projects[i]["title"] if i < len(projects) else ""
        tip = f"{name}: {label}" if label else name
        out.append(f'<circle cx="{x}" cy="{y}" r="{r}" fill="{p["star"]}"><title>{esc(tip)}</title></circle>')
        if label:
            out.append(text("italic", label, 19, x + dx, y + dy + 5, p["muted"], anchor))
    if target:
        out.append(f'<circle class="target" cx="{ATLAS[0]}" cy="{ATLAS[1]}" r="{ATLAS[2]}" fill="{p["red"]}"><title>Atlas: {esc(target)}</title></circle>')
        out.append(text("italic", target, 19, ATLAS[0], ATLAS[1] + 35, p["red"], "middle"))
    out.append(f'<g id="pleione"><desc>The lost one. Second half: {LOST_HALF}</desc>'
               f'<circle cx="{LOST[0]}" cy="{LOST[1]}" r="3.6" fill="{p["star"]}" opacity="0"/></g>')
    out.append(f'<circle class="packet" r="2.8" fill="{p["red"]}" cx="0" cy="0"/>')
    out.append(text("light", prof["name"], 92, 64, 168, p["ink"]))
    for i, line in enumerate(wrap("italic", prof["tagline"], 24, 440, 3)):
        out.append(text("italic", line, 24, 66, 228 + i * 34, p["muted"]))
    out.append("</svg>")
    return "\n".join(out)


# ---------------------------------------------------------------- cards
def card(pr, p):
    W, H, pad = 600, 330, 40
    out = svg_open(W, H, pr["title"], pr.get("tagline", ""), p)
    out[-1] = f'<rect x=".75" y=".75" width="{W - 1.5}" height="{H - 1.5}" rx="10" fill="{p["sky"]}" stroke="{p["line"]}" stroke-width="1.5"/>'
    out.append(f'<circle cx="{pad + 5}" cy="57" r="5.5" fill="{p["star"]}"/>')
    out.append(text("light", pr["title"], 40, pad + 22, 70, p["ink"]))
    if pr.get("arabic"):
        out.append(text("arabic", pr["arabic"], 27, W - pad, 68, p["muted"], "end"))
    lines = wrap("regular", pr.get("tagline", ""), 21, W - 2 * pad, 4)
    for i, line in enumerate(lines):
        out.append(text("regular", line, 21, pad, 122 + i * 30, p["ink"]))
    room = 4 - len(lines)  # fill the space under a short tagline with the first note
    notes = pr.get("notes") or []
    if room >= 2 and notes:
        y = 122 + len(lines) * 30 + 14
        for line in wrap("italic", notes[0], 19, W - 2 * pad, room):
            out.append(text("italic", line, 19, pad, y, p["muted"]))
            y += 27
    parts = lang_parts(pr.get("languages") or {})
    bx, bw, by = pad, W - 2 * pad, 256
    if parts:
        out.append(f'<clipPath id="bar"><rect x="{bx}" y="{by}" width="{bw}" height="6" rx="3"/></clipPath><g clip-path="url(#bar)">')
        x = bx
        for i, (_, pct) in enumerate(parts):
            w = max(2, bw * pct / 100)
            out.append(f'<rect x="{x:.1f}" y="{by}" width="{w + 0.5:.1f}" height="6" fill="{lang_colour(i, p)}"/>')
            x += w
        out.append("</g>")
        names = list_join([n for n, _ in parts if n != "Other"][:3])
        out.append(text("italic", names, 18, pad, 296, p["muted"]))
    updated = nice_date(pr.get("updated"))
    if updated:
        out.append(text("italic", f"Updated {updated}", 18, W - pad, 296, p["muted"], "end"))
    out.append("</svg>")
    return "\n".join(out)


# ---------------------------------------------------------------- skills
def skills(p):
    W, pad = 1200, 48
    langs = DATA.get("languages") or []
    total = sum(l["bytes"] for l in langs) or 1
    body, y = [], 64
    if langs:
        body.append(text("italic", "Languages across my public repositories", 21, pad, y, p["muted"]))
        parts = lang_parts({l["name"]: l["bytes"] for l in langs}, keep=6)
        y += 22
        bw = W - 2 * pad
        body.append(f'<clipPath id="bar"><rect x="{pad}" y="{y}" width="{bw}" height="22" rx="3"/></clipPath><g clip-path="url(#bar)">')
        x = pad
        for i, (_, pct) in enumerate(parts):
            w = max(2, bw * pct / 100)
            body.append(f'<rect x="{x:.1f}" y="{y}" width="{w + 0.5:.1f}" height="22" fill="{lang_colour(i, p)}"/>')
            x += w
        body.append("</g>")
        y += 58
        x = pad
        for i, (name, pct) in enumerate(parts):
            label = f"{name} "
            num = f"{'<1' if pct < 1 else round(pct)}%"
            w = measure("regular", label, 20) + measure("regular", num, 20) + 18 + 34
            if x + w > W - pad:
                x, y = pad, y + 32
            body.append(f'<rect x="{x}" y="{y - 13}" width="12" height="12" rx="1" fill="{lang_colour(i, p)}"/>')
            body.append(text("regular", label, 20, x + 20, y, p["ink"]))
            body.append(text("regular", num, 20, x + 20 + measure("regular", label, 20), y, p["muted"]))
            x += w
        y += 70
    groups = DATA.get("skills") or []
    if groups:
        gap = 40
        cw = (W - 2 * pad - gap * (len(groups) - 1)) / len(groups)
        bottom = y
        for gi, g in enumerate(groups):
            gx = pad + gi * (cw + gap)
            gy = y
            body.append(text("medium", g["group"], 27, gx, gy, p["ink"]))
            gy += 40
            for item in g["items"]:
                lines = wrap("regular", item, 20, cw - 22)
                body.append(f'<circle cx="{gx + 4}" cy="{gy - 6}" r="2.6" fill="{p["red"]}"/>')
                for line in lines:
                    body.append(text("regular", line, 20, gx + 20, gy, p["muted"]))
                    gy += 27
                gy += 9
            bottom = max(bottom, gy)
        y = bottom + 14
    H = int(y + 10)
    summary = ", ".join(f"{n} {round(b)}%" for n, b in lang_parts({l['name']: l['bytes'] for l in langs}, 6)) if langs else ""
    skills_text = "; ".join(f"{g['group']}: {', '.join(g['items'])}" for g in groups)
    out = svg_open(W, H, "What I work with", f"Languages: {summary}. {skills_text}", p)
    out += body
    out.append("</svg>")
    return "\n".join(out)


# ---------------------------------------------------------------- activity
def activity(p):
    a = DATA.get("activity") or {}
    days = (a.get("days") or [])[-371:]
    W, pad = 1200, 48
    if not days:
        out = svg_open(W, 120, "A year of nights", "Activity appears after the first daily refresh.", p)
        out.append(text("italic", "Activity appears here after the first daily refresh.", 21, pad, 68, p["muted"]))
        out.append("</svg>")
        return "\n".join(out)
    first = date.fromisoformat(days[0]["date"])
    offset = (first.weekday() + 1) % 7  # Sunday first, like GitHub
    weeks = -(-(len(days) + offset) // 7)
    cell = (W - 2 * pad) / weeks
    top = 70
    body = []
    last_month = None
    for i, d in enumerate(days):
        pos = i + offset
        col, row = divmod(pos, 7)
        day = date.fromisoformat(d["date"])
        if (row == 0 or i == 0) and day.month != last_month and day.day <= 7:
            body.append(text("italic", day.strftime("%b"), 18, pad + col * cell, top - 22, p["muted"]))
            last_month = day.month
        lvl = d.get("level", 0)
        cx, cy = pad + col * cell + cell / 2, top + row * cell + cell / 2
        r = [1.9, 3.3, 4.3, 5.2, 6.1][lvl] if lvl in range(5) else 1.9
        if lvl == 0:
            body.append(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r}" fill="{p["muted"]}" opacity=".22"/>')
        else:
            fill = p["red"] if lvl == 4 else p["star"]
            op = [0, 0.5, 0.7, 0.88, 1][lvl]
            body.append(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r}" fill="{fill}" opacity="{op}"/>')
    y = top + 7 * cell + 46
    parts = []
    if a.get("total") is not None:
        parts.append(f"{a['total']} contributions in the last year, across {a.get('activeDays', 0)} days.")
    else:
        parts.append(f"Active on {a.get('activeDays', 0)} days in the last year.")
    if a.get("longest"):
        parts.append(f"Longest run: {a['longest']} day{'s' if a['longest'] != 1 else ''} in a row.")
    line = " ".join(parts)
    body.append(text("regular", line, 21, pad, y, p["ink"]))
    body.append(text("italic", "One dot for every day; brighter means busier.", 19, W - pad, y, p["muted"], "end"))
    H = int(y + 34)
    out = svg_open(W, H, "A year of nights", f"One dot for every day of the last year. {line}", p)
    out += body
    out.append("</svg>")
    return "\n".join(out)


# ---------------------------------------------------------------- write
def main():
    cards_dir = ASSETS / "cards"
    cards_dir.mkdir(parents=True, exist_ok=True)
    keep = set()
    for mode, p in PALETTES.items():
        (ASSETS / f"header-{mode}.svg").write_text(header(p), encoding="utf-8")
        (ASSETS / f"skills-{mode}.svg").write_text(skills(p), encoding="utf-8")
        (ASSETS / f"activity-{mode}.svg").write_text(activity(p), encoding="utf-8")
        for pr in DATA["projects"]:
            slug = re.sub(r"[^A-Za-z0-9_.-]", "-", pr["id"])
            f = cards_dir / f"{slug}-{mode}.svg"
            f.write_text(card(pr, p), encoding="utf-8")
            keep.add(f.name)
    for old in cards_dir.glob("*.svg"):  # projects you removed or hid
        if old.name not in keep:
            old.unlink()
    print(f"Drew the header, {len(DATA['projects'])} cards, skills and activity.")


if __name__ == "__main__":
    main()
