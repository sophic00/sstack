#!/usr/bin/env python3
"""Build PR-ready INDEX.md and self-contained interactive REVIEW.html from manifest.json."""

from __future__ import annotations

import argparse
import html
import json
import os
from collections import defaultdict
from datetime import date
from pathlib import Path
from typing import Any


def rel_from(out_dir: Path, p: str | None) -> str:
    if not p:
        return ""
    path = Path(p)
    if not path.is_absolute():
        return p
    try:
        return os.path.relpath(path, out_dir)
    except ValueError:
        return p


def build_index_md(manifest: dict[str, Any], out_dir: Path) -> str:
    title = manifest.get("title") or "UI Diff Screenshots"
    base_ref = manifest.get("base_ref", "base")
    head_ref = manifest.get("head_ref", "@")
    gen_at = manifest.get("generated_at") or date.today().isoformat()
    shots = manifest.get("shots", [])
    unshown = manifest.get("unshown_changes", [])

    lines = [
        f"# {title}",
        "",
        f"- **Base:** `{base_ref}` | **Head:** `{head_ref}` | **Generated:** {gen_at}",
        f"- **Shots:** {len(shots)} | **Unshown changes:** {len(unshown)}",
        "",
    ]

    by_area: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for shot in shots:
        by_area[str(shot.get("area") or "General")].append(shot)

    for area, items in by_area.items():
        lines.append(f"## {area}")
        lines.append("")
        lines.append("| ID | Viewport | Route / State | Pixel Diff | Summary | Annotated |")
        lines.append("|---|---|---|---|---|---|")
        for s in items:
            sid = s.get("id", "shot")
            vp = s.get("viewport", "desktop")
            route = s.get("route") or s.get("title") or ""
            dp = s.get("diff_pct")
            dp_str = f"{dp:.2f}%" if isinstance(dp, (int, float)) else "-"
            summary = str(s.get("summary") or "").replace("|", "\\|").replace("\n", " ")
            ann = rel_from(out_dir, s.get("annotated_img") or s.get("after_img"))
            ann_link = f"[{Path(ann).name}]({ann})" if ann else "-"
            lines.append(f"| `{sid}` | {vp} | `{route}` | {dp_str} | {summary} | {ann_link} |")
        lines.append("")

    lines.append("## Changes with no screenshot")
    lines.append("")
    if not unshown:
        lines.append("None. Every diff item is represented in the screenshots above.")
    else:
        lines.append("| File | Category | Reason |")
        lines.append("|---|---|---|")
        for u in unshown:
            f = str(u.get("file", "")).replace("|", "\\|")
            cat = str(u.get("category", "invisible"))
            reason = str(u.get("reason", "")).replace("|", "\\|").replace("\n", " ")
            lines.append(f"| `{f}` | {cat} | {reason} |")
    lines.append("")
    return "\n".join(lines)


HTML_TEMPLATE = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>__TITLE__</title>
<style>
  :root {
    --bg: #f8fafc;
    --surface: #ffffff;
    --surface-2: #f1f5f9;
    --border: #e2e8f0;
    --text: #0f172a;
    --muted: #475569;
    --accent: #e11d48;
    --accent-soft: rgba(225, 29, 72, 0.1);
    --ok: #16a34a;
    --warn: #d97706;
    --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    --sans: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
  }
  [data-theme="dark"] {
    --bg: #0b1120;
    --surface: #111827;
    --surface-2: #1e293b;
    --border: #334155;
    --text: #f1f5f9;
    --muted: #94a3b8;
    --accent: #fb7185;
    --accent-soft: rgba(251, 113, 133, 0.14);
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: var(--sans);
    background: var(--bg);
    color: var(--text);
    line-height: 1.5;
  }
  @media (prefers-reduced-motion: reduce) {
    * { transition: none !important; animation: none !important; }
  }
  header {
    position: sticky;
    top: 0;
    z-index: 20;
    background: var(--surface);
    border-bottom: 1px solid var(--border);
    padding: 14px 24px;
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
  }
  .title-wrap h1 { margin: 0; font-size: 1.15rem; }
  .meta { font-size: 0.85rem; color: var(--muted); font-family: var(--mono); }
  .controls { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  button, .pill {
    border: 1px solid var(--border);
    background: var(--surface-2);
    color: var(--text);
    border-radius: 6px;
    padding: 5px 10px;
    font-size: 0.82rem;
    cursor: pointer;
  }
  button.active, .pill.active {
    background: var(--accent);
    color: #fff;
    border-color: var(--accent);
  }
  main { max-width: 1380px; margin: 0 auto; padding: 20px 24px 48px; }
  .stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
    gap: 10px;
    margin-bottom: 18px;
  }
  .stat {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 10px 14px;
  }
  .stat .label { font-size: 0.75rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; }
  .stat .val { font-size: 1.25rem; font-weight: 700; }
  .filters { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 20px; align-items: center; }
  .grid { display: grid; grid-template-columns: 1fr; gap: 18px; }
  .card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 10px;
    overflow: hidden;
  }
  .card-head {
    padding: 12px 16px;
    border-bottom: 1px solid var(--border);
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    justify-content: space-between;
  }
  .card-title { font-weight: 650; font-size: 0.98rem; }
  .badges { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .badge {
    font-size: 0.75rem;
    font-family: var(--mono);
    padding: 2px 7px;
    border-radius: 999px;
    background: var(--surface-2);
    border: 1px solid var(--border);
  }
  .badge.diff { background: var(--accent-soft); color: var(--accent); border-color: transparent; }
  .tabs { display: flex; flex-wrap: wrap; gap: 6px; padding: 10px 16px; background: var(--surface-2); border-bottom: 1px solid var(--border); }
  .stage {
    padding: 14px;
    background: var(--bg);
    display: flex;
    justify-content: center;
    align-items: center;
  }
  .stage img {
    max-width: 100%;
    max-height: 75vh;
    border-radius: 6px;
    border: 1px solid var(--border);
    cursor: zoom-in;
    display: block;
  }
  .slider-wrap {
    position: relative;
    display: inline-block;
    max-width: 100%;
    user-select: none;
  }
  .slider-wrap img.after-layer {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
    pointer-events: none;
  }
  .slider-line {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 2px;
    background: var(--accent);
    pointer-events: none;
  }
  .slider-input {
    width: 100%;
    margin-top: 8px;
    accent-color: var(--accent);
  }
  .card-body { padding: 12px 16px; font-size: 0.9rem; }
  .card-body p { margin: 0 0 8px; }
  details { margin-top: 8px; }
  summary { cursor: pointer; font-size: 0.84rem; color: var(--muted); }
  pre {
    background: var(--surface-2);
    padding: 10px;
    border-radius: 6px;
    overflow-x: auto;
    font-family: var(--mono);
    font-size: 0.78rem;
  }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 0.86rem; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--border); }
  th { color: var(--muted); font-weight: 600; }
  .lightbox {
    position: fixed;
    inset: 0;
    background: rgba(2, 6, 23, 0.86);
    display: none;
    align-items: center;
    justify-content: center;
    z-index: 50;
    padding: 24px;
  }
  .lightbox.open { display: flex; }
  .lightbox img { max-width: 96vw; max-height: 92vh; border-radius: 8px; }
</style>
</head>
<body>
<header>
  <div class="title-wrap">
    <h1 id="page-title">UI Diff Review</h1>
    <div class="meta" id="page-meta"></div>
  </div>
  <div class="controls">
    <button type="button" id="theme-toggle">Toggle theme</button>
  </div>
</header>
<main>
  <section class="stats" id="stats"></section>
  <section class="filters" id="filters"></section>
  <section class="grid" id="shots"></section>
  <section class="card" style="margin-top:24px;">
    <div class="card-head"><span class="card-title">Changes with no screenshot</span></div>
    <div class="card-body" id="unshown"></div>
  </section>
</main>
<div class="lightbox" id="lightbox"><img alt="Zoomed screenshot" /></div>
<script>
const DATA = __DATA_JSON__;
const root = document.documentElement;
if (window.matchMedia('(prefers-color-scheme: dark)').matches) root.setAttribute('data-theme', 'dark');
document.getElementById('theme-toggle').onclick = () => {
  root.setAttribute('data-theme', root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
};

document.getElementById('page-title').textContent = DATA.title || 'UI Diff Review';
document.getElementById('page-meta').textContent = `${DATA.base_ref || 'base'} -> ${DATA.head_ref || '@'} | ${DATA.generated_at || ''}`;

const shots = DATA.shots || [];
const unshown = DATA.unshown_changes || [];
const changedCount = shots.filter(s => typeof s.diff_pct === 'number' ? s.diff_pct > 0 : true).length;
const desktopCount = shots.filter(s => (s.viewport || 'desktop') === 'desktop').length;
const mobileCount = shots.filter(s => s.viewport === 'mobile').length;

document.getElementById('stats').innerHTML = [
  ['Total Shots', shots.length],
  ['Changed Shots', changedCount],
  ['Desktop / Mobile', `${desktopCount} / ${mobileCount}`],
  ['Unshown Diffs', unshown.length],
].map(([l, v]) => `<div class="stat"><div class="label">${l}</div><div class="val">${v}</div></div>`).join('');

let activeArea = 'ALL';
let activeVp = 'ALL';
let changedOnly = false;

const areas = ['ALL', ...new Set(shots.map(s => s.area || 'General'))];
const vps = ['ALL', ...new Set(shots.map(s => s.viewport || 'desktop'))];

function renderFilters() {
  const el = document.getElementById('filters');
  el.innerHTML = '';
  areas.forEach(a => {
    const b = document.createElement('button');
    b.className = 'pill' + (activeArea === a ? ' active' : '');
    b.textContent = a;
    b.onclick = () => { activeArea = a; renderFilters(); renderShots(); };
    el.appendChild(b);
  });
  vps.forEach(v => {
    const b = document.createElement('button');
    b.className = 'pill' + (activeVp === v ? ' active' : '');
    b.textContent = `vp:${v}`;
    b.onclick = () => { activeVp = v; renderFilters(); renderShots(); };
    el.appendChild(b);
  });
  const cb = document.createElement('button');
  cb.className = 'pill' + (changedOnly ? ' active' : '');
  cb.textContent = 'Changed only';
  cb.onclick = () => { changedOnly = !changedOnly; renderFilters(); renderShots(); };
  el.appendChild(cb);
}

const lb = document.getElementById('lightbox');
const lbImg = lb.querySelector('img');
lb.onclick = () => lb.classList.remove('open');

function esc(s) {
  return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
}

function makeStage(s, mode) {
  const box = document.createElement('div');
  box.className = 'stage';
  if (mode === 'slider' && s.before_img && (s.annotated_img || s.after_img)) {
    const wrap = document.createElement('div');
    wrap.style.width = '100%';
    wrap.style.maxWidth = '1100px';
    const holder = document.createElement('div');
    holder.className = 'slider-wrap';
    const bImg = document.createElement('img');
    bImg.src = s.before_img;
    bImg.alt = `${s.id} before`;
    const aImg = document.createElement('img');
    aImg.className = 'after-layer';
    aImg.src = s.after_img || s.annotated_img;
    aImg.alt = `${s.id} after`;
    aImg.style.clipPath = 'inset(0 0 0 50%)';
    const line = document.createElement('div');
    line.className = 'slider-line';
    line.style.left = '50%';
    holder.append(bImg, aImg, line);
    const range = document.createElement('input');
    range.type = 'range';
    range.min = '0';
    range.max = '100';
    range.value = '50';
    range.className = 'slider-input';
    range.oninput = () => {
      const pct = range.value;
      aImg.style.clipPath = `inset(0 0 0 ${pct}%)`;
      line.style.left = `${pct}%`;
    };
    wrap.append(holder, range);
    box.appendChild(wrap);
    return box;
  }
  const srcMap = {
    annotated: s.annotated_img || s.after_img,
    sbs: s.sbs_img,
    heatmap: s.heatmap_img,
    before: s.before_img,
    after: s.after_img,
  };
  const img = document.createElement('img');
  img.src = srcMap[mode] || s.annotated_img || s.after_img || s.before_img || '';
  img.alt = `${s.id} ${mode}`;
  img.onclick = () => { lbImg.src = img.src; lb.classList.add('open'); };
  box.appendChild(img);
  return box;
}

function renderShots() {
  const host = document.getElementById('shots');
  host.innerHTML = '';
  const visible = shots.filter(s => {
    if (activeArea !== 'ALL' && (s.area || 'General') !== activeArea) return false;
    if (activeVp !== 'ALL' && (s.viewport || 'desktop') !== activeVp) return false;
    if (changedOnly && typeof s.diff_pct === 'number' && s.diff_pct <= 0) return false;
    return true;
  });

  visible.forEach(s => {
    const card = document.createElement('article');
    card.className = 'card';
    const diffLabel = typeof s.diff_pct === 'number' ? `${s.diff_pct.toFixed(2)}% px diff` : 'annotated';
    card.innerHTML = `
      <div class="card-head">
        <div>
          <div class="card-title">${esc(s.title || s.id)}</div>
          <div class="meta">${esc(s.route || '')}</div>
        </div>
        <div class="badges">
          <span class="badge">${esc(s.area || 'General')}</span>
          <span class="badge">${esc(s.viewport || 'desktop')}</span>
          <span class="badge diff">${esc(diffLabel)}</span>
        </div>
      </div>
    `;
    const modes = [];
    if (s.annotated_img || s.after_img) modes.push(['annotated', 'Annotated']);
    if (s.before_img && (s.after_img || s.annotated_img)) modes.push(['slider', 'Before / After Slider']);
    if (s.sbs_img) modes.push(['sbs', 'Side-by-Side']);
    if (s.heatmap_img) modes.push(['heatmap', 'Heatmap']);

    let currentMode = modes[0] ? modes[0][0] : 'annotated';
    const tabs = document.createElement('div');
    tabs.className = 'tabs';
    let stage = makeStage(s, currentMode);

    function syncTabs() {
      tabs.querySelectorAll('button').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.mode === currentMode);
      });
    }

    modes.forEach(([m, label]) => {
      const btn = document.createElement('button');
      btn.textContent = label;
      btn.dataset.mode = m;
      btn.onclick = () => {
        currentMode = m;
        syncTabs();
        const nextStage = makeStage(s, currentMode);
        stage.replaceWith(nextStage);
        stage = nextStage;
      };
      tabs.appendChild(btn);
    });
    syncTabs();

    const body = document.createElement('div');
    body.className = 'card-body';
    const files = (s.changed_files || []).map(f => `<code>${esc(f)}</code>`).join(', ');
    body.innerHTML = `<p>${esc(s.summary || '')}</p>` + (files ? `<div class="meta">${files}</div>` : '');
    if (s.snapshot_diff) {
      const det = document.createElement('details');
      det.innerHTML = `<summary>Snapshot / DOM diff</summary><pre>${esc(s.snapshot_diff)}</pre>`;
      body.appendChild(det);
    }

    card.append(tabs, stage, body);
    host.appendChild(card);
  });
}

const unshownEl = document.getElementById('unshown');
if (!unshown.length) {
  unshownEl.innerHTML = '<p>None. Every diff item is represented above.</p>';
} else {
  unshownEl.innerHTML = `<table><thead><tr><th>File</th><th>Category</th><th>Reason</th></tr></thead><tbody>` +
    unshown.map(u => `<tr><td><code>${esc(u.file)}</code></td><td>${esc(u.category)}</td><td>${esc(u.reason)}</td></tr>`).join('') +
    `</tbody></table>`;
}

renderFilters();
renderShots();
</script>
</body>
</html>
"""


def main() -> None:
    ap = argparse.ArgumentParser(description="Build INDEX.md and REVIEW.html from manifest.json.")
    ap.add_argument("manifest", help="Path to manifest.json")
    ap.add_argument("--out-dir", help="Output directory (default: manifest directory)")
    args = ap.parse_args()

    manifest_path = Path(args.manifest).resolve()
    out_dir = Path(args.out_dir).resolve() if args.out_dir else manifest_path.parent
    out_dir.mkdir(parents=True, exist_ok=True)
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))

    # Normalize image paths relative to out_dir for portable HTML
    norm_shots: list[dict[str, Any]] = []
    for s in manifest.get("shots", []):
        ns = dict(s)
        for key in ("before_img", "after_img", "annotated_img", "sbs_img", "heatmap_img"):
            if ns.get(key):
                ns[key] = rel_from(out_dir, str(ns[key]))
        norm_shots.append(ns)
    norm_manifest = dict(manifest)
    norm_manifest["shots"] = norm_shots

    index_path = out_dir / "INDEX.md"
    index_path.write_text(build_index_md(manifest, out_dir), encoding="utf-8")

    title_safe = html.escape(str(manifest.get("title") or "UI Diff Review"))
    data_json = json.dumps(norm_manifest, ensure_ascii=False).replace("</", "<\\/")
    html_out = HTML_TEMPLATE.replace("__TITLE__", title_safe).replace("__DATA_JSON__", data_json)
    review_path = out_dir / "REVIEW.html"
    review_path.write_text(html_out, encoding="utf-8")

    print(json.dumps({"index_md": str(index_path), "review_html": str(review_path)}))


if __name__ == "__main__":
    main()
