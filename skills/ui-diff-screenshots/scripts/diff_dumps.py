#!/usr/bin/env python3
"""Diff two state dump JSON files ({state: text} or {state: {text, attrs, snapshot}}).

Reports SAME, STEP FAILED, or exact diffs per state so no visible UI or attribute
change goes uncaptured.
"""

from __future__ import annotations

import argparse
import difflib
import json
from pathlib import Path
from typing import Any


def to_lines(text: str | None) -> list[str]:
    return [line.strip() for line in (text or "").splitlines() if line.strip()]


def normalize_entry(val: Any) -> dict[str, Any]:
    if isinstance(val, dict):
        return {
            "text": str(val.get("text", "")),
            "attrs": val.get("attrs") if isinstance(val.get("attrs"), dict) else {},
            "snapshot": str(val.get("snapshot", "")),
        }
    return {"text": "" if val is None else str(val), "attrs": {}, "snapshot": ""}


def unified(before_txt: str, after_txt: str) -> list[str]:
    return [
        line
        for line in difflib.unified_diff(to_lines(before_txt), to_lines(after_txt), lineterm="", n=0)
        if not line.startswith(("---", "+++", "@@"))
    ]


def diff_attrs(b_attrs: dict[str, Any], a_attrs: dict[str, Any]) -> list[str]:
    diffs: list[str] = []
    for key in sorted(set(b_attrs) | set(a_attrs)):
        bv = b_attrs.get(key, "<unset>")
        av = a_attrs.get(key, "<unset>")
        if bv != av:
            diffs.append(f"attr[{key}]: {bv!r} -> {av!r}")
    return diffs


def main() -> None:
    ap = argparse.ArgumentParser(description="Diff before/after UI state dumps.")
    ap.add_argument("before")
    ap.add_argument("after")
    ap.add_argument("--width", type=int, default=230)
    ap.add_argument("--json", action="store_true", dest="as_json")
    args = ap.parse_args()

    before = json.loads(Path(args.before).read_text(encoding="utf-8"))
    after = json.loads(Path(args.after).read_text(encoding="utf-8"))

    after_order = {k: i for i, k in enumerate(after)}
    keys = sorted(set(before) | set(after), key=lambda k: after_order.get(k, 10**9))

    results: list[dict[str, Any]] = []
    for k in keys:
        if k not in before or k not in after:
            side = "after" if k in after else "before"
            results.append({"state": k, "status": f"ONLY_IN_{side.upper()}", "diffs": []})
            continue

        b_entry = normalize_entry(before[k])
        a_entry = normalize_entry(after[k])
        if b_entry["text"].startswith("<<") or a_entry["text"].startswith("<<"):
            results.append(
                {
                    "state": k,
                    "status": "STEP_FAILED",
                    "before": b_entry["text"][:200],
                    "after": a_entry["text"][:200],
                    "diffs": [],
                }
            )
            continue

        changes: list[str] = []
        changes.extend(unified(b_entry["text"], a_entry["text"]))
        changes.extend(diff_attrs(b_entry["attrs"], a_entry["attrs"]))
        if b_entry["snapshot"] or a_entry["snapshot"]:
            for line in unified(b_entry["snapshot"], a_entry["snapshot"]):
                changes.append(f"snap: {line}")

        status = "SAME" if not changes else "CHANGED"
        results.append({"state": k, "status": status, "diffs": changes})

    if args.as_json:
        print(json.dumps(results, indent=2))
        return

    for item in results:
        k = item["state"]
        st = item["status"]
        if st == "ONLY_IN_AFTER":
            print(f"\n===== {k}: only in after")
        elif st == "ONLY_IN_BEFORE":
            print(f"\n===== {k}: only in before")
        elif st == "STEP_FAILED":
            print(f"\n===== {k}: STEP FAILED\n  before: {item['before']}\n  after:  {item['after']}")
        elif st == "SAME":
            print(f"\n===== {k}: SAME")
        else:
            diffs = item["diffs"]
            print(f"\n===== {k}: {len(diffs)} changed lines")
            for line in diffs:
                print("  " + (line[: args.width] + "..." if len(line) > args.width else line))


if __name__ == "__main__":
    main()
