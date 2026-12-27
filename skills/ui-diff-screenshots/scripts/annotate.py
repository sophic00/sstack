#!/usr/bin/env python3
"""Annotate UI screenshots with semantic boxes, pixel-diff clustering, heatmaps, and side-by-side diffs."""

from __future__ import annotations

import argparse
import json
import os
from collections import deque
from pathlib import Path
from typing import Any

from PIL import Image, ImageChops, ImageDraw, ImageFont

KIND_COLORS: dict[str, tuple[tuple[int, int, int], tuple[int, int, int, int]]] = {
    "changed": ((225, 29, 72), (225, 29, 72, 24)),   # Rose #E11D48
    "added": ((22, 163, 74), (22, 163, 74, 24)),     # Green #16A34A
    "removed": ((217, 119, 6), (217, 119, 6, 24)),   # Amber #D97706
}

FONT_CANDIDATES = (
    "/usr/share/fonts/TTF/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/noto/NotoSans-Bold.ttf",
    "/usr/share/fonts/liberation/LiberationSans-Bold.ttf",
)


def load_font(size: int) -> ImageFont.ImageFont | ImageFont.FreeTypeFont:
    for candidate in FONT_CANDIDATES:
        if os.path.isfile(candidate):
            try:
                return ImageFont.truetype(candidate, size=size)
            except OSError:
                pass
    try:
        return ImageFont.load_default(size=size)
    except TypeError:
        return ImageFont.load_default()


def pad_to_same_size(a: Image.Image, b: Image.Image) -> tuple[Image.Image, Image.Image]:
    if a.size == b.size:
        return a, b
    w = max(a.width, b.width)
    h = max(a.height, b.height)
    ca = Image.new("RGBA", (w, h), (248, 250, 252, 255))
    cb = Image.new("RGBA", (w, h), (248, 250, 252, 255))
    ca.paste(a, (0, 0))
    cb.paste(b, (0, 0))
    return ca, cb


def compute_pixel_diff(
    before: Image.Image,
    after: Image.Image,
    threshold: int,
    min_area: int,
    merge_gap: int,
    cell: int = 8,
) -> tuple[float, int, int, list[dict[str, Any]], Image.Image]:
    """Compute diff metrics, auto-clustered regions, and heatmap overlay using Pillow only."""
    b_rgba, a_rgba = pad_to_same_size(before.convert("RGBA"), after.convert("RGBA"))
    w, h = a_rgba.size
    diff_rgb = ImageChops.difference(b_rgba.convert("RGB"), a_rgba.convert("RGB"))
    # Max channel difference per pixel via point lookup + grayscale max approximation
    r, g, b = diff_rgb.split()
    max_diff = ImageChops.lighter(ImageChops.lighter(r, g), b)
    mask = max_diff.point(lambda v: 255 if v >= threshold else 0)

    hist = mask.histogram()
    changed_pixels = hist[255] if len(hist) > 255 else 0
    total_pixels = max(1, w * h)
    diff_pct = round((changed_pixels * 100.0) / total_pixels, 3)

    # Build heatmap overlay (semi-transparent magenta/red tint over changed pixels)
    heat_base = a_rgba.copy()
    tint = Image.new("RGBA", (w, h), (225, 29, 72, 145))
    alpha_mask = mask.point(lambda v: 150 if v > 0 else 0)
    heat_layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    heat_layer.paste(tint, (0, 0), alpha_mask)
    heatmap = Image.alpha_composite(heat_base, heat_layer)

    # Cluster changed pixels via downsampled grid connected components
    gw = max(1, (w + cell - 1) // cell)
    gh = max(1, (h + cell - 1) // cell)
    small = mask.resize((gw, gh), resample=Image.Resampling.BOX)
    s_bytes = small.tobytes()
    active = [s_bytes[i] > 0 for i in range(gw * gh)]

    visited = [False] * (gw * gh)
    raw_boxes: list[list[int]] = []
    for sy in range(gh):
        for sx in range(gw):
            idx = sy * gw + sx
            if not active[idx] or visited[idx]:
                continue
            q = deque([(sx, sy)])
            visited[idx] = True
            min_x = max_x = sx
            min_y = max_y = sy
            while q:
                cx, cy = q.popleft()
                if cx < min_x:
                    min_x = cx
                if cx > max_x:
                    max_x = cx
                if cy < min_y:
                    min_y = cy
                if cy > max_y:
                    max_y = cy
                for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                    if 0 <= nx < gw and 0 <= ny < gh:
                        nidx = ny * gw + nx
                        if active[nidx] and not visited[nidx]:
                            visited[nidx] = True
                            q.append((nx, ny))
            x1 = max(0, min_x * cell)
            y1 = max(0, min_y * cell)
            x2 = min(w, (max_x + 1) * cell)
            y2 = min(h, (max_y + 1) * cell)
            if (x2 - x1) * (y2 - y1) >= min_area:
                raw_boxes.append([x1, y1, x2, y2])

    merged = merge_nearby_boxes(raw_boxes, merge_gap)
    auto_boxes = [
        {
            "x": x1,
            "y": y1,
            "width": x2 - x1,
            "height": y2 - y1,
            "label": f"diff #{i + 1}",
            "kind": "changed",
            "auto": True,
        }
        for i, (x1, y1, x2, y2) in enumerate(merged)
    ]
    return diff_pct, changed_pixels, total_pixels, auto_boxes, heatmap


def merge_nearby_boxes(boxes: list[list[int]], gap: int) -> list[list[int]]:
    if not boxes:
        return []
    rects = [list(b) for b in boxes]
    changed = True
    while changed:
        changed = False
        out: list[list[int]] = []
        while rects:
            cur = rects.pop(0)
            i = 0
            while i < len(rects):
                other = rects[i]
                if (
                    cur[0] - gap <= other[2]
                    and cur[2] + gap >= other[0]
                    and cur[1] - gap <= other[3]
                    and cur[3] + gap >= other[1]
                ):
                    cur = [
                        min(cur[0], other[0]),
                        min(cur[1], other[1]),
                        max(cur[2], other[2]),
                        max(cur[3], other[3]),
                    ]
                    rects.pop(i)
                    changed = True
                else:
                    i += 1
            out.append(cur)
        rects = out
    rects.sort(key=lambda r: (r[1], r[0]))
    return rects


def normalize_boxes(raw: Any) -> list[dict[str, Any]]:
    if isinstance(raw, dict):
        if "data" in raw and isinstance(raw["data"], dict) and "box" in raw["data"]:
            raw = [raw["data"]["box"]]
        elif "box" in raw and isinstance(raw["box"], dict):
            raw = [raw["box"]]
        elif "boxes" in raw and isinstance(raw["boxes"], list):
            raw = raw["boxes"]
        else:
            raw = [raw]
    if not isinstance(raw, list):
        raise ValueError("boxes JSON must be a list or box object")

    norm: list[dict[str, Any]] = []
    for item in raw:
        if not isinstance(item, dict):
            continue
        box = item.get("data", {}).get("box", item) if "data" in item else item
        x = float(box.get("x", 0))
        y = float(box.get("y", 0))
        bw = float(box.get("width", box.get("w", 0)))
        bh = float(box.get("height", box.get("h", 0)))
        if bw <= 0 or bh <= 0:
            continue
        kind = str(item.get("kind", "changed")).lower()
        if kind not in KIND_COLORS:
            kind = "changed"
        norm.append(
            {
                "x": x,
                "y": y,
                "width": bw,
                "height": bh,
                "label": str(item.get("label", "")).strip(),
                "kind": kind,
                "auto": bool(item.get("auto", False)),
            }
        )
    return norm


def rects_overlap(a: tuple[int, int, int, int], b: tuple[int, int, int, int], margin: int = 3) -> bool:
    return not (
        a[2] + margin <= b[0]
        or a[0] - margin >= b[2]
        or a[3] + margin <= b[1]
        or a[1] - margin >= b[3]
    )


def choose_label_rect(
    bx1: int,
    by1: int,
    bx2: int,
    by2: int,
    lw: int,
    lh: int,
    img_w: int,
    img_h: int,
    occupied: list[tuple[int, int, int, int]],
) -> tuple[int, int, int, int]:
    candidates = [
        (bx1, by1 - lh - 4),                 # above left-aligned
        (bx1, by2 + 4),                      # below left-aligned
        (bx2 - lw, by1 - lh - 4),            # above right-aligned
        (bx2 - lw, by2 + 4),                 # below right-aligned
        (bx2 + 6, by1),                      # right side
        (bx1 - lw - 6, by1),                 # left side
        (bx1 + 4, by1 + 4),                  # inside top-left
    ]
    for cx, cy in candidates:
        x1 = max(2, min(img_w - lw - 2, cx))
        y1 = max(2, min(img_h - lh - 2, cy))
        rect = (x1, y1, x1 + lw, y1 + lh)
        if not any(rects_overlap(rect, o) for o in occupied):
            return rect

    # Fallback: stack downward/upward from first valid horizontal slot
    x1 = max(2, min(img_w - lw - 2, bx1))
    y1 = max(2, min(img_h - lh - 2, by1 - lh - 4))
    for step in range(1, 20):
        for dy in (step * (lh + 4), -step * (lh + 4)):
            ty = max(2, min(img_h - lh - 2, y1 + dy))
            rect = (x1, ty, x1 + lw, ty + lh)
            if not any(rects_overlap(rect, o) for o in occupied):
                return rect
    return (x1, y1, x1 + lw, y1 + lh)


def draw_annotations(
    image: Image.Image,
    boxes: list[dict[str, Any]],
    pad: int,
) -> Image.Image:
    base = image.convert("RGBA")
    overlay = Image.new("RGBA", base.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    font = load_font(12)
    img_w, img_h = base.size

    occupied_labels: list[tuple[int, int, int, int]] = []
    # First draw boxes and translucent fills
    padded_boxes: list[tuple[dict[str, Any], int, int, int, int]] = []
    for b in boxes:
        x1 = max(1, int(round(b["x"])) - pad)
        y1 = max(1, int(round(b["y"])) - pad)
        x2 = min(img_w - 2, int(round(b["x"] + b["width"])) + pad)
        y2 = min(img_h - 2, int(round(b["y"] + b["height"])) + pad)
        rgb, fill_rgba = KIND_COLORS[b["kind"]]
        # White outer halo for contrast on dark or busy UIs
        draw.rounded_rectangle((x1 - 1, y1 - 1, x2 + 1, y2 + 1), radius=7, outline=(255, 255, 255, 220), width=5)
        draw.rounded_rectangle((x1, y1, x2, y2), radius=6, fill=fill_rgba, outline=(*rgb, 255), width=3)
        padded_boxes.append((b, x1, y1, x2, y2))

    # Draw collision-avoiding semantic labels on top
    for b, x1, y1, x2, y2 in padded_boxes:
        label = b["label"]
        if not label:
            continue
        rgb, _ = KIND_COLORS[b["kind"]]
        bbox = draw.textbbox((0, 0), label, font=font)
        tw = bbox[2] - bbox[0]
        th = bbox[3] - bbox[1]
        lw = tw + 14
        lh = th + 8
        rx1, ry1, rx2, ry2 = choose_label_rect(x1, y1, x2, y2, lw, lh, img_w, img_h, occupied_labels)
        occupied_labels.append((rx1, ry1, rx2, ry2))
        draw.rounded_rectangle((rx1 - 1, ry1 - 1, rx2 + 1, ry2 + 1), radius=5, fill=(255, 255, 255, 230))
        draw.rounded_rectangle((rx1, ry1, rx2, ry2), radius=4, fill=(*rgb, 255))
        draw.text((rx1 + 7 - bbox[0], ry1 + 4 - bbox[1]), label, font=font, fill=(255, 255, 255, 255))

    return Image.alpha_composite(base, overlay)


def build_side_by_side(before: Image.Image, after_annotated: Image.Image, diff_pct: float | None) -> Image.Image:
    b_rgba, a_rgba = pad_to_same_size(before.convert("RGBA"), after_annotated.convert("RGBA"))
    w, h = b_rgba.size
    header_h = 34
    gap = 16
    canvas = Image.new("RGBA", (w * 2 + gap, h + header_h), (15, 23, 42, 255))
    draw = ImageDraw.Draw(canvas)
    font = load_font(13)

    draw.text((12, 9), "BEFORE (base)", font=font, fill=(226, 232, 240, 255))
    right_title = f"AFTER (annotated · {diff_pct:.2f}% px diff)" if diff_pct is not None else "AFTER (annotated)"
    draw.text((w + gap + 12, 9), right_title, font=font, fill=(248, 250, 252, 255))
    canvas.paste(b_rgba, (0, header_h))
    canvas.paste(a_rgba, (w + gap, header_h))
    return canvas


def main() -> None:
    ap = argparse.ArgumentParser(description="Annotate UI screenshots with boxes and/or auto pixel-diff clusters.")
    ap.add_argument("--image", required=True, help="Target ('after') PNG screenshot.")
    ap.add_argument("--out", required=True, help="Output annotated PNG path.")
    ap.add_argument("--boxes", help="JSON file containing bounding boxes [{x, y, width, height, label, kind}].")
    ap.add_argument("--baseline", help="Optional 'before' PNG for pixel diff calculation & auto-boxing.")
    ap.add_argument("--side-by-side", help="Optional output path for BEFORE | AFTER composite PNG.")
    ap.add_argument("--heatmap", help="Optional output path for pixel-diff heatmap PNG (requires --baseline).")
    ap.add_argument("--threshold", type=int, default=18, help="Per-channel pixel diff threshold (0-255, default 18).")
    ap.add_argument("--min-area", type=int, default=36, help="Minimum auto-clustered box area in px^2 (default 36).")
    ap.add_argument("--merge-gap", type=int, default=16, help="Merge gap in px for auto-clustered boxes (default 16).")
    ap.add_argument("--pad", type=int, default=6, help="Padding around boxes in px (default 6).")
    args = ap.parse_args()

    after_img = Image.open(args.image)
    boxes: list[dict[str, Any]] = []
    if args.boxes:
        boxes = normalize_boxes(json.loads(Path(args.boxes).read_text(encoding="utf-8")))

    diff_pct: float | None = None
    changed_pixels: int | None = None
    total_pixels: int | None = None

    if args.baseline:
        before_img = Image.open(args.baseline)
        diff_pct, changed_pixels, total_pixels, auto_boxes, heatmap = compute_pixel_diff(
            before_img,
            after_img,
            threshold=args.threshold,
            min_area=args.min_area,
            merge_gap=args.merge_gap,
        )
        if not boxes:
            boxes = auto_boxes
        if args.heatmap:
            Path(args.heatmap).parent.mkdir(parents=True, exist_ok=True)
            heatmap.save(args.heatmap)
    else:
        before_img = None

    annotated = draw_annotations(after_img, boxes, pad=args.pad)
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    annotated.save(out_path)

    sbs_path: str | None = None
    if args.side_by_side:
        if before_img is None:
            raise SystemExit("--side-by-side requires --baseline")
        sbs = build_side_by_side(before_img, annotated, diff_pct)
        Path(args.side_by_side).parent.mkdir(parents=True, exist_ok=True)
        sbs.save(args.side_by_side)
        sbs_path = str(args.side_by_side)

    print(
        json.dumps(
            {
                "out": str(out_path),
                "diff_pct": diff_pct,
                "changed_pixels": changed_pixels,
                "total_pixels": total_pixels,
                "boxes": boxes,
                "side_by_side": sbs_path,
                "heatmap": args.heatmap if args.baseline and args.heatmap else None,
            }
        )
    )


if __name__ == "__main__":
    main()
